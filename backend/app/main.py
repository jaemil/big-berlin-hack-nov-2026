from typing import Annotated

from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from . import checklist, pipeline
from .config import get_settings
from .db import Store, store
from .models import (
    Checklist,
    Correction,
    FieldResult,
    FieldSuggestion,
    FieldVersion,
    Media,
    MediaCreate,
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


@app.post("/api/visits/{visit_id}/media", status_code=201)
def add_media(visit_id: str, body: MediaCreate, s: StoreDep) -> Media:
    visit_or_404(s, visit_id)
    return s.add_media(visit_id, body)


@app.get("/api/visits/{visit_id}/media")
def list_media(visit_id: str, s: StoreDep, kind: str | None = None) -> list[Media]:
    visit_or_404(s, visit_id)
    return s.list_media(visit_id, kind)


@app.get("/api/visits/{visit_id}/scenes")
def list_scenes(visit_id: str, s: StoreDep) -> list[Media]:
    visit_or_404(s, visit_id)
    return s.list_media(visit_id, "splat")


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
def process(visit_id: str, s: StoreDep, tasks: BackgroundTasks) -> Progress:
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
    tasks.add_task(pipeline.run, s, visit_id, run_id)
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
