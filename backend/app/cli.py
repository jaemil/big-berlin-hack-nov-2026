"""uv run python -m app.cli migrate | seed [--reset]

seed writes the scripted demo visit from data/demo/lindenstrasse-24.json (exported from
lib/demo.ts with `npm run demo:export`). --reset first deletes everything stored for that
visit, including planner corrections, e.g. after a demo rehearsal.
"""

import json
import sys

from . import checklist
from .config import REPO_ROOT
from .db import Store, connect, migrate
from .models import EvidenceRef, FieldSuggestion, MediaCreate

DEMO_VISIT = "demo-lindenstrasse-24"
FIXTURE = REPO_ROOT / "data" / "demo" / "lindenstrasse-24.json"
VISIT_TABLES = ["visits", "media", "transcript_segments", "facts", "field_values", "flags", "processing_events"]
SEVERITY = {"critical": "critical", "warning": "review", "info": "info"}


def value(field: dict) -> dict | None:
    """Same shape as `toValue` in lib/backend.ts."""
    if field.get("options"):
        return {"options": field["options"]}
    if field.get("option"):
        return {"option": field["option"]}
    if field.get("photo"):
        return {"still": field["photo"]}
    if field.get("answer"):
        return {"text": field["answer"]}
    return None


def reset(s: Store, visit_id: str = DEMO_VISIT) -> None:
    for table in VISIT_TABLES:
        s.ch.command(f"DELETE FROM {table} WHERE visit_id = {{v:String}}", parameters={"v": visit_id})
    print(f"deleted {visit_id}")


def seed(s: Store, visit_id: str = DEMO_VISIT) -> None:
    """The scripted Lindenstraße 24 heat pump visit. Fictional demo data."""
    if s.get_visit(visit_id):
        print(f"{visit_id} already exists; run `seed --reset` to replace it")
        return
    demo = json.loads(FIXTURE.read_text())
    s.create_visit(demo["project"]["address"], "scripted", visit_id=visit_id)

    clips = {}
    for c in demo["clips"]:
        clips[c["id"]] = s.add_media(visit_id, MediaCreate(
            kind="clip", uri=c["uri"], mime="video/mp4", duration_s=c["duration"], space=c["room"],
            meta={"title": c["title"], "device": c["device"]}), media_id=f"{visit_id}-{c['id']}").media_id
        s.add_transcript_segments(visit_id, clips[c["id"]], [
            {"segment_id": f"{c['id']}-{i}", "start_s": line["t"], "end_s": line["end"],
             "speaker": line["speaker"], "text": line["text"]}
            for i, line in enumerate(c["lines"])
        ])
    segments = {(c["id"], line["t"]): f"{c['id']}-{i}" for c in demo["clips"] for i, line in enumerate(c["lines"])}
    clip_room = {c["id"]: c["room"] for c in demo["clips"]}

    stills = {}
    for p in demo["photos"]:
        src = p["uri"].removeprefix("public")
        if src not in stills:
            stills[src] = s.add_media(visit_id, MediaCreate(
                kind="still", uri=p["uri"], mime="image/webp", space=p["room"], meta={"caption": p["caption"]}),
                media_id=f"{visit_id}-still-{len(stills)}").media_id

    def evidence(e: dict) -> EvidenceRef:
        if e["kind"] == "quote":
            return EvidenceRef(source="transcript", media_id=clips[e["clip"]], segment_id=segments.get((e["clip"], e["t"])),
                               ts_s=e["t"], speaker=e["speaker"], quote=e["text"], space=clip_room[e["clip"]])
        if e["kind"] == "seen":
            return EvidenceRef(source="media", media_id=clips[e["clip"]], ts_s=e["t"], quote=e["text"], space=clip_room[e["clip"]])
        return EvidenceRef(source="media", media_id=stills[e["src"]], space=e["room"], viewpoint=e.get("marker"))

    # Curated flags first, so the suggestions don't raise generic ones for the same fields.
    for f in demo["flags"]:
        item_id, part_id = f["fields"][0].split(":")
        s.add_flag(visit_id, item_id, part_id, SEVERITY[f["severity"]], f["kind"], f["title"], flag_id=f"flag_{f['id']}")

    s.add_suggestions(visit_id, [
        FieldSuggestion(item_id=f["item_id"], part_id=f["part_id"], value=value(f), status=f["status"],
                        confidence=f.get("confidence"), note=f.get("note", ""),
                        evidence=[evidence(e) for e in f.get("evidence", [])])
        for f in demo["fields"]
        if checklist.items()[f["item_id"]]["type"] not in checklist.DISPLAY_ONLY
    ])
    s.set_visit_status(visit_id, "ready")
    print(f"seeded {visit_id}: {len(demo['fields'])} fields, {len(demo['flags'])} flags")


def main() -> None:
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "migrate":
        migrate()
        print("schema up to date")
    elif cmd == "seed":
        migrate()
        store = Store(connect())
        if "--reset" in sys.argv[2:]:
            reset(store)
        seed(store)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
