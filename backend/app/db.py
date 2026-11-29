"""ClickHouse access. All writes are inserts; reads take the newest row."""

import json
import uuid
from datetime import UTC, datetime
from functools import lru_cache
from pathlib import Path

import clickhouse_connect
from clickhouse_connect import common
from clickhouse_connect.driver.client import Client

from . import checklist
from .config import Settings, get_settings
from .models import (
    Correction,
    EvidenceRef,
    FactRecord,
    FieldResult,
    FieldSuggestion,
    FieldVersion,
    Flag,
    Media,
    MediaCreate,
    Visit,
)

SCHEMA = Path(__file__).with_name("schema.sql")

# FastAPI runs sync handlers in a thread pool; one shared session would lock.
common.set_setting("autogenerate_session_id", False)

FIELD_COLS = ["value", "status", "source", "confidence", "evidence", "note", "author", "version_at"]
OPEN_STATUSES = {"missing", "conflict", "needs_human"}


def now() -> datetime:
    return datetime.now(UTC)


def normalize_phone(raw: str) -> str:
    """E.164 digits without '+'; a leading 0 means a German number. '' if invalid."""
    digits = "".join(ch for ch in raw if ch.isdigit() or ch == "+")
    if digits.startswith("00"):
        digits = digits[2:]
    elif digits.startswith("+"):
        digits = digits[1:]
    elif digits.startswith("0"):
        digits = "49" + digits[1:]
    return digits if digits.isdigit() and 8 <= len(digits) <= 15 else ""


def mask_phone(phone: str) -> str:
    return f"+{phone[:2]} ••• ••{phone[-3:]}"


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


def connect(settings: Settings | None = None, database: str | None = None) -> Client:
    s = settings or get_settings()
    return clickhouse_connect.get_client(
        host=s.clickhouse_host,
        port=s.clickhouse_port,
        username=s.clickhouse_user,
        password=s.clickhouse_password,
        secure=s.clickhouse_port in (443, 8443),
        database=database or s.clickhouse_database,
        query_retries=3,
        # ClickHouse Cloud runs several replicas; read your own writes.
        settings={"select_sequential_consistency": 1},
    )


def migrate(database: str | None = None) -> None:
    s = get_settings()
    db = database or s.clickhouse_database
    connect(s, database="default").command(f"CREATE DATABASE IF NOT EXISTS {db}")
    client = connect(s, database=db)
    text = "\n".join(line.split("--", 1)[0] for line in SCHEMA.read_text().splitlines())
    for sql in text.split(";"):
        if sql.strip():
            client.command(sql)


class Store:
    def __init__(self, client: Client):
        self.ch = client

    # Visits

    def create_visit(self, address: str, source: str, visit_id: str | None = None) -> Visit:
        t = now()
        visit = Visit(
            visit_id=visit_id or new_id("visit"),
            address=address,
            source=source,
            status="created",
            created_at=t,
            updated_at=t,
        )
        self._insert_visit(visit)
        return visit

    def set_visit_status(self, visit_id: str, status: str) -> None:
        visit = self.get_visit(visit_id)
        if visit:
            self._insert_visit(visit.model_copy(update={"status": status, "updated_at": now()}))

    def _insert_visit(self, v: Visit) -> None:
        self.ch.insert(
            "visits",
            [[v.visit_id, v.address, v.source, v.status, v.created_at, v.updated_at]],
            column_names=["visit_id", "address", "source", "status", "created_at", "updated_at"],
        )

    def get_visit(self, visit_id: str) -> Visit | None:
        rows = self.ch.query(
            "SELECT * FROM visits FINAL WHERE visit_id = {v:String}",
            parameters={"v": visit_id},
        ).named_results()
        row = next(iter(rows), None)
        return Visit(**row) if row else None

    def list_visits(self) -> list[Visit]:
        rows = self.ch.query("SELECT * FROM visits FINAL ORDER BY created_at DESC").named_results()
        return [Visit(**r) for r in rows]

    # Customer contact (share link SMS code)

    def set_customer_phone(self, visit_id: str, phone: str) -> None:
        self.ch.insert(
            "customer_contacts",
            [[visit_id, phone, now()]],
            column_names=["visit_id", "phone", "updated_at"],
        )

    def get_customer_phone(self, visit_id: str) -> str | None:
        rows = self.ch.query(
            "SELECT phone FROM customer_contacts FINAL WHERE visit_id = {v:String}",
            parameters={"v": visit_id},
        ).result_rows
        return rows[0][0] if rows and rows[0][0] else None

    # Media and transcript

    def add_media(self, visit_id: str, m: MediaCreate, media_id: str | None = None) -> Media:
        media = Media(**m.model_dump(), media_id=media_id or new_id("media"), visit_id=visit_id, created_at=now())
        self.ch.insert(
            "media",
            [[media.visit_id, media.media_id, media.kind, media.uri, media.mime,
              media.duration_s, media.space, json.dumps(media.meta), media.created_at]],
            column_names=["visit_id", "media_id", "kind", "uri", "mime", "duration_s", "space", "meta", "created_at"],
        )
        return media

    def list_media(self, visit_id: str, kind: str | None = None) -> list[Media]:
        rows = self.ch.query(
            "SELECT * FROM media WHERE visit_id = {v:String} AND ({k:String} = '' OR kind = {k:String}) "
            "ORDER BY created_at",
            parameters={"v": visit_id, "k": kind or ""},
        ).named_results()
        return [Media(**{**r, "meta": json.loads(r["meta"] or "{}")}) for r in rows]

    def get_media(self, visit_id: str, media_id: str) -> Media | None:
        rows = self.ch.query(
            "SELECT * FROM media WHERE visit_id = {v:String} AND media_id = {m:String} LIMIT 1",
            parameters={"v": visit_id, "m": media_id},
        ).named_results()
        row = next(iter(rows), None)
        return Media(**{**row, "meta": json.loads(row["meta"] or "{}")}) if row else None

    def add_facts(self, visit_id: str, facts: list[FactRecord]) -> None:
        if not facts:
            return
        t = now()
        rows = [
            [
                visit_id,
                f.fact_id or new_id("fact"),
                f.item_id,
                f.part_id,
                json.dumps(f.value),
                f.quote,
                f.speaker,
                f.media_id,
                f.ts_s,
                float(f.confidence),
                t,
            ]
            for f in facts
        ]
        self.ch.insert(
            "facts",
            rows,
            column_names=[
                "visit_id",
                "fact_id",
                "item_id",
                "part_id",
                "value",
                "quote",
                "speaker",
                "media_id",
                "ts_s",
                "confidence",
                "created_at",
            ],
        )

    def list_facts(self, visit_id: str, latest_only: bool = True) -> list[FactRecord]:
        sql = (
            "SELECT fact_id, item_id, part_id, value, quote, speaker, media_id, ts_s, confidence "
            "FROM facts WHERE visit_id = {v:String}"
        )
        if latest_only:
            sql += " AND created_at = (SELECT max(created_at) FROM facts WHERE visit_id = {v:String})"
        sql += " ORDER BY created_at, fact_id"
        rows = self.ch.query(sql, parameters={"v": visit_id}).named_results()
        return [
            FactRecord(
                fact_id=r["fact_id"],
                item_id=r["item_id"],
                part_id=r["part_id"],
                value=json.loads(r["value"]) if r["value"] else None,
                quote=r["quote"],
                speaker=r["speaker"],
                media_id=r["media_id"],
                ts_s=r["ts_s"],
                confidence=float(r["confidence"]),
            )
            for r in rows
        ]

    def add_transcript_segments(self, visit_id: str, media_id: str, segments: list[dict]) -> None:
        t = now()
        self.ch.insert(
            "transcript_segments",
            [[visit_id, media_id, s.get("segment_id") or new_id("seg"), s["start_s"], s["end_s"],
              s.get("speaker", ""), s["text"], t] for s in segments],
            column_names=["visit_id", "media_id", "segment_id", "start_s", "end_s", "speaker", "text", "created_at"],
        )

    def transcript(self, visit_id: str) -> list[dict]:
        return list(self.ch.query(
            "SELECT media_id, segment_id, any(start_s) AS start_s, any(end_s) AS end_s, "
            "argMax(speaker, created_at) AS speaker, argMax(text, created_at) AS text "
            "FROM transcript_segments WHERE visit_id = {v:String} "
            "GROUP BY media_id, segment_id ORDER BY media_id, start_s, segment_id",
            parameters={"v": visit_id},
        ).named_results())

    # Field values

    def add_suggestions(self, visit_id: str, suggestions: list[FieldSuggestion]) -> None:
        rows = []
        for s in suggestions:
            item = checklist.validate_field(s.item_id, s.part_id)
            if item["type"] == "Signature" and s.status == "filled":
                raise ValueError(f"signature {s.item_id} can only be completed by a person")
            rows.append(self._field_row(visit_id, s.item_id, s.part_id, s.value, s.status, "ai",
                                        s.confidence, s.evidence, s.note, "pipeline"))
        if rows:
            self._insert_fields(rows)
            # Flags follow the effective value, so a human correction keeps its flags closed.
            current = {(f.item_id, f.part_id): f.current.status for f in self.fields(visit_id)}
            keys = list(dict.fromkeys((s.item_id, s.part_id) for s in suggestions))
            self._recheck_flags_bulk(visit_id, [(k[0], k[1], current[k]) for k in keys], from_human=False)

    def add_correction(self, visit_id: str, item_id: str, c: Correction) -> FieldResult:
        checklist.validate_field(item_id, c.part_id)
        self._insert_fields([self._field_row(visit_id, item_id, c.part_id, c.value, c.status, "human",
                                             None, [], c.note, c.author)])
        # Partial recompute: only the corrected field's flags, not the whole visit.
        self._recheck_flags_bulk(visit_id, [(item_id, c.part_id, c.status)], from_human=True)
        return next(f for f in self.fields(visit_id) if f.item_id == item_id and f.part_id == c.part_id)

    def _field_row(self, visit_id, item_id, part_id, value, status, source, confidence, evidence, note, author):
        ev = json.dumps([e.model_dump(exclude_none=True) for e in evidence])
        return [visit_id, item_id, part_id, json.dumps(value), status, source, confidence, ev, note, author, now()]

    def _insert_fields(self, rows: list[list]) -> None:
        self.ch.insert("field_values", rows, column_names=["visit_id", "item_id", "part_id", *FIELD_COLS])

    def fields(self, visit_id: str) -> list[FieldResult]:
        cols = ", ".join(FIELD_COLS)
        # A human row always outranks an AI row, regardless of time.
        rows = self.ch.query(
            f"""
            SELECT item_id, part_id,
                   argMax(tuple({cols}), tuple(source = 'human', version_at)) AS cur,
                   argMaxIf(tuple({cols}), version_at, source = 'ai') AS ai,
                   countIf(source = 'ai') AS ai_versions,
                   count() AS versions
            FROM field_values WHERE visit_id = {{v:String}}
            GROUP BY item_id, part_id ORDER BY item_id, part_id
            """,
            parameters={"v": visit_id},
        ).named_results()
        out = []
        for r in rows:
            out.append(FieldResult(
                item_id=r["item_id"],
                part_id=r["part_id"],
                current=_version(r["cur"]),
                ai_suggestion=_version(r["ai"]) if r["ai_versions"] else None,
                versions=r["versions"],
            ))
        return out

    def field_history(self, visit_id: str, item_id: str, part_id: str = "") -> list[FieldVersion]:
        rows = self.ch.query(
            f"SELECT {', '.join(FIELD_COLS)} FROM field_values "
            "WHERE visit_id = {v:String} AND item_id = {i:String} AND part_id = {p:String} ORDER BY version_at",
            parameters={"v": visit_id, "i": item_id, "p": part_id},
        ).result_rows
        return [_version(r) for r in rows]

    # Flags

    def add_flag(self, visit_id: str, item_id: str, part_id: str, severity: str, kind: str,
                 message: str, flag_id: str | None = None) -> str:
        flag_id = flag_id or new_id("flag")
        self._insert_flags([[visit_id, flag_id, item_id, part_id, severity, kind, message, 0, now()]])
        return flag_id

    def add_flags(self, visit_id: str, flags: list[tuple[str, str, str, str, str, str]]) -> None:
        """Batch-insert (flag_id, item_id, part_id, severity, kind, message) rows."""
        if not flags:
            return
        t = now()
        self._insert_flags([
            [visit_id, fid or new_id("flag"), iid, pid, sev, kind, msg, 0, t]
            for fid, iid, pid, sev, kind, msg in flags
        ])

    def resolve_flags(self, visit_id: str, flags: list[Flag]) -> None:
        """Append resolved=1 rows for stale flags from previous runs."""
        if not flags:
            return
        t = now()
        self._insert_flags([
            [visit_id, f.flag_id, f.item_id, f.part_id, f.severity, f.kind, f.message, 1, t]
            for f in flags
        ])

    def _insert_flags(self, rows: list[list]) -> None:
        if not rows:
            return
        self.ch.insert(
            "flags",
            rows,
            column_names=["visit_id", "flag_id", "item_id", "part_id", "severity", "kind", "message",
                          "resolved", "version_at"],
        )

    def flags(self, visit_id: str, open_only: bool = False) -> list[Flag]:
        rows = self.ch.query(
            "SELECT * FROM flags FINAL WHERE visit_id = {v:String} AND (NOT {o:Bool} OR resolved = 0) "
            "ORDER BY indexOf(['critical', 'review', 'info'], severity), version_at",
            parameters={"v": visit_id, "o": open_only},
        ).named_results()
        return [Flag(**{**r, "resolved": bool(r["resolved"])}) for r in rows]

    def _recheck_flags_bulk(
        self,
        visit_id: str,
        updates: list[tuple[str, str, str]],
        *,
        from_human: bool,
    ) -> None:
        if not updates:
            return
        open_flags = self.flags(visit_id, open_only=True)
        by_field: dict[tuple[str, str], list[Flag]] = {}
        for f in open_flags:
            by_field.setdefault((f.item_id, f.part_id), []).append(f)

        t = now()
        out_rows: list[list] = []
        items_map = checklist.items()

        for item_id, part_id, status in updates:
            auto_id = f"auto_{item_id}_{part_id}"
            mine = by_field.get((item_id, part_id), [])
            curated = [f for f in mine if f.flag_id != auto_id]
            if status not in OPEN_STATUSES:
                for f in mine:
                    # Curated domain risk flags (kind="overlooked", e.g. asbestos / old cabinet / <5m)
                    # stay open when AI fills the field, and only close on human review/correction.
                    if not from_human and f.flag_id != auto_id and f.kind == "overlooked":
                        continue
                    out_rows.append([visit_id, f.flag_id, f.item_id, f.part_id, f.severity, f.kind, f.message, 1, t])
            elif curated:
                for f in mine:
                    if f.flag_id == auto_id:
                        out_rows.append([visit_id, f.flag_id, f.item_id, f.part_id, f.severity, f.kind, f.message, 1, t])
            else:
                kind = {"missing": "missing", "conflict": "conflict"}.get(status, "overlooked")
                title = items_map[item_id]["title"]
                out_rows.append([visit_id, auto_id, item_id, part_id, "review", kind,
                                 f"{title}: {status.replace('_', ' ')}", 0, t])

        self._insert_flags(out_rows)

    # Processing

    def add_event(self, visit_id: str, run_id: str, stage: str, status: str, message: str = "") -> None:
        self.ch.insert(
            "processing_events",
            [[visit_id, run_id, stage, status, message, now()]],
            column_names=["visit_id", "run_id", "stage", "status", "message", "at"],
        )

    def latest_run(self, visit_id: str) -> tuple[str | None, list[dict]]:
        rows = list(self.ch.query(
            """
            SELECT run_id, stage, argMax(status, at) AS last_status, argMax(message, at) AS last_message,
                   max(at) AS last_at
            FROM processing_events
            WHERE visit_id = {v:String} AND run_id = (
                SELECT argMax(run_id, at) FROM processing_events WHERE visit_id = {v:String})
            GROUP BY run_id, stage
            """,
            parameters={"v": visit_id},
        ).named_results())
        return (rows[0]["run_id"] if rows else None), rows

    # Evaluation runs

    def add_eval_rows(self, rows: list[dict]) -> None:
        if not rows:
            return
        t = now()
        self.ch.insert(
            "eval_runs",
            [
                [
                    r["run_id"],
                    r["case_id"],
                    r["item_id"],
                    r.get("part_id", ""),
                    r["expected_status"],
                    r["actual_status"],
                    r.get("expected_value", ""),
                    r.get("actual_value", ""),
                    1 if r.get("correct") else 0,
                    t,
                ]
                for r in rows
            ],
            column_names=[
                "run_id",
                "case_id",
                "item_id",
                "part_id",
                "expected_status",
                "actual_status",
                "expected_value",
                "actual_value",
                "correct",
                "created_at",
            ],
        )

    def eval_run_rows(self, run_id: str) -> list[dict]:
        return list(
            self.ch.query(
                "SELECT * FROM eval_runs WHERE run_id = {r:String} ORDER BY case_id, item_id, part_id",
                parameters={"r": run_id},
            ).named_results()
        )


def _version(t) -> FieldVersion:
    value, status, source, confidence, evidence, note, author, version_at = t
    return FieldVersion(
        value=json.loads(value) if value else None,
        status=status,
        source=source,
        confidence=confidence,
        evidence=[EvidenceRef(**e) for e in json.loads(evidence or "[]")],
        note=note,
        author=author,
        version_at=version_at,
    )


@lru_cache
def store() -> Store:
    return Store(connect())
