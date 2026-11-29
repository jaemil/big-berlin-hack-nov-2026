from typing import Annotated

import hmac
import os

from fastapi import BackgroundTasks, Body, Depends, FastAPI, File, Header, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from . import checklist, pipeline, storage
from .config import REPO_ROOT, get_settings
from .db import Store, new_id, store
from .models import (
    Checklist,
    Correction,
    FactRecord,
    FieldResult,
    FieldSuggestion,
    FieldVersion,
    Media,
    MediaCreate,
    ProcessRequest,
    Progress,
    StageProgress,
    TranscriptSegment,
    Visit,
    VisitCreate,
)

app = FastAPI(title="Site Visit Copilot API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

StoreDep = Annotated[Store, Depends(store)]

MAX_UPLOAD_BYTES = 250 * 1024 * 1024  # 250 MB per file


def visit_or_404(s: Store, visit_id: str) -> Visit:
    visit = s.get_visit(visit_id)
    if visit is None:
        raise HTTPException(404, f"visit {visit_id} not found")
    return visit


@app.get("/api/health")
def health(s: StoreDep) -> dict:
    return {"ok": True, "clickhouse": s.ch.command("SELECT version()")}


@app.get("/api/checklist/template")
def checklist_template() -> dict:
    return checklist.template()


@app.post("/api/visits", status_code=201)
def create_visit(body: VisitCreate, s: StoreDep) -> Visit:
    return s.create_visit(body.address, body.source)


@app.get("/api/visits")
def list_visits(s: StoreDep) -> list[Visit]:
    return s.list_visits()


@app.get("/api/visits/{visit_id}")
def get_visit(visit_id: str, s: StoreDep) -> Visit:
    return visit_or_404(s, visit_id)


# Not under /api, so the Next.js rewrite never exposes it to browsers. With INTERNAL_API_TOKEN
# set, callers must also send it; use that whenever the backend is reachable beyond localhost.
@app.get("/internal/visits/{visit_id}/contact")
def get_contact_internal(
    visit_id: str, s: StoreDep, x_internal_token: Annotated[str, Header()] = ""
) -> dict:
    token = os.environ.get("INTERNAL_API_TOKEN", "")
    if token and not hmac.compare_digest(x_internal_token, token):
        raise HTTPException(403, "forbidden")
    phone = s.get_customer_phone(visit_id)
    if phone is None:
        raise HTTPException(404, f"no phone number for {visit_id}")
    return {"phone": phone}


@app.post("/api/visits/{visit_id}/media", status_code=201)
def add_media(visit_id: str, body: MediaCreate, s: StoreDep) -> Media:
    visit_or_404(s, visit_id)
    # Public callers must not register arbitrary server filesystem paths.
    safe_meta = {k: v for k, v in (body.meta or {}).items() if k != "local_path"}
    return s.add_media(visit_id, body.model_copy(update={"meta": safe_meta}))


@app.post("/api/visits/{visit_id}/upload", status_code=201)
def upload_media(
    visit_id: str,
    s: StoreDep,
    files: list[UploadFile] = File(...),
) -> list[Media]:
    """Upload one or more visit files (video, audio, photos, or transcript JSON/TXT/VTT)."""
    visit_or_404(s, visit_id)
    # Stream and validate the entire batch before writing any ClickHouse row; roll back staged files on error.
    staged: list[tuple[str, str, str, str, object, int, list[dict] | None]] = []
    try:
        for up in files:
            filename = up.filename or "upload"
            kind, mime = storage.classify_upload(filename, up.content_type)
            media_id = new_id("media")
            try:
                path, size_bytes = storage.save_upload_stream(
                    visit_id, media_id, filename, up.file, MAX_UPLOAD_BYTES
                )
            except OverflowError as exc:
                raise HTTPException(413, f"file {filename} exceeds upload limit") from exc
            finally:
                up.file.close()
            if size_bytes == 0:
                continue
            segs: list[dict] | None = None
            if kind == "transcript":
                try:
                    segs = storage.parse_transcript_bytes(path.read_bytes(), filename, strict=True)
                except ValueError as exc:
                    path.unlink(missing_ok=True)
                    raise HTTPException(422, f"{filename}: {exc}") from exc
            staged.append((media_id, filename, kind, mime, path, size_bytes, segs))
    except BaseException:
        for _, _, _, _, p, _, _ in staged:
            p.unlink(missing_ok=True)  # type: ignore[union-attr]
        raise

    created: list[Media] = []
    for media_id, filename, kind, mime, path, size_bytes, segs in staged:
        media = s.add_media(
            visit_id,
            MediaCreate(
                kind=kind,  # type: ignore[arg-type]
                uri=f"/api/media/{visit_id}/{media_id}",
                mime=mime,
                meta={"local_path": str(path), "filename": filename, "size_bytes": size_bytes},
            ),
            media_id=media_id,
        )
        if segs:
            s.add_transcript_segments(visit_id, media.media_id, segs)
        created.append(media)
    return created


@app.post("/api/visits/{visit_id}/attach-demo", status_code=201)
def attach_demo_media(visit_id: str, s: StoreDep) -> list[Media]:
    """Attach the repository's sample heat-pump recordings, the kitchen table transcript and utility photos so the real pipeline runs on them."""
    visit_or_404(s, visit_id)
    demo_assets: list[tuple[str, str, str, str]] = [
        ("clip", "public/media/site-visit.mp4", "video/mp4", "technical_room"),
        ("clip", "public/media/basement.mp4", "video/mp4", "boiler_room"),
        ("clip", "public/media/garden.mp4", "video/mp4", "garden"),
        ("transcript", "data/demo/kitchen-talk.reonic.json", "application/json", "kitchen"),
        ("photo", "public/rooms/utility/meter-cabinet.webp", "image/webp", "meter_cabinet"),
        ("photo", "public/rooms/utility/meter.webp", "image/webp", "meter_cabinet"),
        ("photo", "public/rooms/utility/left-wall.webp", "image/webp", "boiler_room"),
        ("photo", "public/rooms/utility/connection-box.webp", "image/webp", "meter_cabinet"),
        ("photo", "public/rooms/garden/location.webp", "image/webp", "garden"),
        ("photo", "public/rooms/garden/wall-outside.webp", "image/webp", "garden"),
    ]
    created: list[Media] = []
    for kind, rel, mime, space in demo_assets:
        full = REPO_ROOT / rel
        if not full.is_file():
            continue
        media_id = new_id("media")
        created.append(
            s.add_media(
                visit_id,
                MediaCreate(
                    kind=kind,  # type: ignore[arg-type]
                    uri=f"/api/media/{visit_id}/{media_id}",
                    mime=mime,
                    space=space,
                    meta={"local_path": str(full), "filename": full.name, "sample": True},
                ),
                media_id=media_id,
            )
        )
    return created


@app.get("/api/media/{visit_id}/{media_id}")
def serve_media(visit_id: str, media_id: str, s: StoreDep) -> FileResponse:
    visit_or_404(s, visit_id)
    media = s.get_media(visit_id, media_id)
    if media is None:
        raise HTTPException(404, f"media {media_id} not found")
    path = storage.resolve_media_path(media, for_http=True)
    if path is None:
        raise HTTPException(404, f"media file for {media_id} is not available locally")
    return FileResponse(path, media_type=media.mime or None, filename=path.name)


@app.get("/api/visits/{visit_id}/media")
def list_media(visit_id: str, s: StoreDep, kind: str | None = None) -> list[Media]:
    visit_or_404(s, visit_id)
    return s.list_media(visit_id, kind)


@app.get("/api/visits/{visit_id}/scenes")
def list_scenes(visit_id: str, s: StoreDep) -> list[Media]:
    visit_or_404(s, visit_id)
    return s.list_media(visit_id, "splat")


@app.get("/api/visits/{visit_id}/facts")
def list_facts(visit_id: str, s: StoreDep) -> list[FactRecord]:
    visit_or_404(s, visit_id)
    return s.list_facts(visit_id)


@app.post("/api/visits/{visit_id}/media/{media_id}/segments", status_code=201)
def add_segments(visit_id: str, media_id: str, body: list[TranscriptSegment], s: StoreDep) -> list[dict]:
    visit_or_404(s, visit_id)
    if not any(m.media_id == media_id for m in s.list_media(visit_id)):
        raise HTTPException(404, f"media {media_id} not found in visit {visit_id}")
    s.add_transcript_segments(visit_id, media_id, [seg.model_dump() for seg in body])
    return s.transcript(visit_id)


@app.get("/api/visits/{visit_id}/transcript")
def transcript(visit_id: str, s: StoreDep) -> list[dict]:
    visit_or_404(s, visit_id)
    return s.transcript(visit_id)


@app.post("/api/visits/{visit_id}/process", status_code=202)
def process(
    visit_id: str,
    s: StoreDep,
    tasks: BackgroundTasks,
    body: ProcessRequest | None = Body(default=None),
) -> Progress:
    visit_or_404(s, visit_id)
    run_id = pipeline.start_run(s, visit_id)
    if run_id is None:
        raise HTTPException(409, "visit is already processing")
    try:
        result = progress(visit_id, s)
    except BaseException:
        # The background task never starts on an error response; free the visit.
        pipeline.ACTIVE.discard(visit_id)
        raise
    tasks.add_task(
        pipeline.run,
        s,
        visit_id,
        run_id,
        body.products if body else None,
        body.customer if body else "",
    )
    return result


@app.get("/api/visits/{visit_id}/progress")
def progress(visit_id: str, s: StoreDep) -> Progress:
    visit = visit_or_404(s, visit_id)
    run_id, rows = s.latest_run(visit_id)
    by_stage = {r["stage"]: r for r in rows}
    stages = [
        StageProgress(
            stage=key,
            label=label,
            status=by_stage[key]["last_status"] if key in by_stage else "pending",
            message=by_stage[key]["last_message"] if key in by_stage else "",
            at=by_stage[key]["last_at"] if key in by_stage else None,
        )
        for key, label, _, _ in pipeline.STAGES
    ]
    return Progress(visit_id=visit_id, run_id=run_id, status=visit.status, stages=stages)


@app.get("/api/visits/{visit_id}/checklist")
def get_checklist(visit_id: str, s: StoreDep, open_flags_only: bool = False) -> Checklist:
    visit_or_404(s, visit_id)
    return Checklist(visit_id=visit_id, fields=s.fields(visit_id), flags=s.flags(visit_id, open_flags_only))


@app.post("/api/visits/{visit_id}/fields", status_code=201)
def add_suggestions(visit_id: str, body: list[FieldSuggestion], s: StoreDep) -> Checklist:
    """Pipeline output. Appends AI suggestions; never overrides a human value."""
    visit_or_404(s, visit_id)
    try:
        s.add_suggestions(visit_id, body)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    return get_checklist(visit_id, s)


@app.post("/api/visits/{visit_id}/fields/{item_id}/corrections", status_code=201)
def correct_field(visit_id: str, item_id: str, body: Correction, s: StoreDep) -> FieldResult:
    visit_or_404(s, visit_id)
    try:
        return s.add_correction(visit_id, item_id, body)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e


@app.get("/api/visits/{visit_id}/fields/{item_id}/history")
def field_history(
    visit_id: str, item_id: str, s: StoreDep, part_id: Annotated[str, Query()] = ""
) -> list[FieldVersion]:
    visit_or_404(s, visit_id)
    return s.field_history(visit_id, item_id, part_id)
