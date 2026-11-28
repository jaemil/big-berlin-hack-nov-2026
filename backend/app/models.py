from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

Status = Literal["filled", "missing", "conflict", "needs_human", "not_applicable"]
MediaKind = Literal["clip", "photo", "frame", "still", "splat", "transcript"]
Severity = Literal["critical", "review", "info"]
FlagKind = Literal["missing", "conflict", "overlooked"]


class EvidenceRef(BaseModel):
    source: Literal["transcript", "media"]
    media_id: str
    segment_id: str | None = None
    ts_s: float | None = None
    space: str | None = None
    viewpoint: str | None = None
    quote: str | None = None
    speaker: str | None = None


class VisitCreate(BaseModel):
    address: str
    source: Literal["scripted", "recorded", "imported"] = "recorded"


class ProcessRequest(BaseModel):
    products: list[str] | None = None
    customer: str = ""


class Visit(BaseModel):
    visit_id: str
    address: str
    source: str
    status: str
    created_at: datetime
    updated_at: datetime


class MediaCreate(BaseModel):
    kind: MediaKind
    uri: str
    mime: str = ""
    duration_s: float | None = None
    space: str = ""
    meta: dict[str, Any] = Field(default_factory=dict)


class Media(MediaCreate):
    media_id: str
    visit_id: str
    created_at: datetime


class TranscriptSegment(BaseModel):
    segment_id: str | None = None
    start_s: float
    end_s: float
    speaker: str = ""
    text: str


class FactRecord(BaseModel):
    fact_id: str = ""
    item_id: str
    part_id: str = ""
    value: Any = None
    quote: str = ""
    speaker: str = ""
    media_id: str = ""
    ts_s: float | None = None
    confidence: float = 0.5


class FieldSuggestion(BaseModel):
    """A value proposed by the pipeline."""

    item_id: str
    part_id: str = ""
    value: Any = None
    status: Status
    confidence: float | None = None
    evidence: list[EvidenceRef] = Field(default_factory=list)
    note: str = ""


class Correction(BaseModel):
    """A value set by a planner or consultant. Always authoritative."""

    part_id: str = ""
    value: Any = None
    status: Status
    note: str = ""
    author: str = "planner"


class FieldVersion(BaseModel):
    value: Any
    status: Status
    source: Literal["ai", "human"]
    confidence: float | None
    evidence: list[EvidenceRef]
    note: str
    author: str
    version_at: datetime


class FieldResult(BaseModel):
    item_id: str
    part_id: str
    current: FieldVersion
    ai_suggestion: FieldVersion | None
    versions: int


class Flag(BaseModel):
    flag_id: str
    item_id: str
    part_id: str
    severity: Severity
    kind: FlagKind
    message: str
    resolved: bool
    version_at: datetime


class Checklist(BaseModel):
    visit_id: str
    fields: list[FieldResult]
    flags: list[Flag]


class StageProgress(BaseModel):
    stage: str
    label: str
    status: Literal["pending", "running", "done", "skipped", "failed"]
    message: str
    at: datetime | None


class Progress(BaseModel):
    visit_id: str
    run_id: str | None
    status: str
    stages: list[StageProgress]
