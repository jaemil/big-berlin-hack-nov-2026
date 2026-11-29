"""Multi-stage post-visit agent pipeline. Each stage reads and writes through Store.

Stages (matching docs/concept.md §6):
1. prepare    — ffmpeg audio extraction & adaptive frame sampling; parse uploaded transcripts
2. transcribe — Gradium STT (with Gemini fallback) + Gemini speaker/role attribution
3. spaces     — Gemini Vision scene segmentation, photo slot matching, OCR & quality check
4. checklist  — Gemini structured fact extraction -> deterministic resolution & conflict
                detection -> Gemini critic/flag verification -> ClickHouse persistence
5. scenes     — Optional 3D space linking (non-blocking if unavailable)
"""

from collections.abc import Callable
from dataclasses import dataclass, field
import hashlib
import logging
from pathlib import Path
import subprocess
import threading
from typing import Any, Literal

from pydantic import BaseModel, Field

from . import checklist, llm, prompts, resolver, storage
from .config import REPO_ROOT
from .db import Store, new_id
from .models import FactRecord, Media, MediaCreate

logger = logging.getLogger(__name__)


class NotImplementedStage(Exception):
    pass


class SkippedStage(Exception):
    """Raised when a stage has no applicable inputs (e.g. transcript-only visit)."""


# --- Structured output schemas for Gemini stages ---


class _SpeakerRoleEntry(BaseModel):
    speaker: str
    role: Literal["Consultant", "Homeowner", "Homeowner (Partner)", "Other (Reference Video)"]


class _SegmentSpeakerEntry(BaseModel):
    segment_idx: int
    speaker: Literal["Consultant", "Homeowner", "Homeowner (Partner)", "Other (Reference Video)"]


class _SpeakerAttributionOut(BaseModel):
    speaker_roles: list[_SpeakerRoleEntry] = Field(default_factory=list)
    segment_speakers: list[_SegmentSpeakerEntry] = Field(default_factory=list)


class _SlotMatchOut(BaseModel):
    slot_key: str  # "item8/part8"
    score: float
    reason: str = ""


class _PhotoQualityOut(BaseModel):
    usable: bool = True
    no_reflections: bool = True
    correct_brightness: bool = True
    no_fingers_or_obstructions: bool = True
    good_angle: bool = True
    camera_angle: Literal["front", "left_side", "right_side", "angled", "top_down", "low_angle", "other"] = "other"
    issues: list[str] = Field(default_factory=list)


class _VisualFactOut(BaseModel):
    item_id: str  # 8-char or full item UUID
    option_id: str = ""  # 8-char or full part UUID for Radio
    option_ids: list[str] = Field(default_factory=list)  # for Checkbox
    value_text: str = ""
    confidence: float = 0.8
    observation: str = ""


class _VisualRiskOut(BaseModel):
    code: str
    severity: Literal["critical", "review", "info"] = "review"
    message: str
    item_id: str = ""


class _ImageMarkerOut(BaseModel):
    x_pct: float
    y_pct: float
    label: str
    item_id: str = ""
    part_id: str = ""


class _ImageAnalysisOut(BaseModel):
    media_id: str
    space: Literal[
        "exterior", "roof", "garden", "boiler_room", "meter_cabinet", "technical_room", "hallway", "document", "other"
    ] = "other"
    classes: list[str] = Field(default_factory=list)
    scene_description: str = ""
    quality: _PhotoQualityOut = Field(default_factory=_PhotoQualityOut)
    slot_matches: list[_SlotMatchOut] = Field(default_factory=list)
    visual_facts: list[_VisualFactOut] = Field(default_factory=list)
    visual_risks: list[_VisualRiskOut] = Field(default_factory=list)
    markers: list[_ImageMarkerOut] = Field(default_factory=list)


class _VisionBatchOut(BaseModel):
    images: list[_ImageAnalysisOut] = Field(default_factory=list)


class _TranscriptFactOut(BaseModel):
    item_id: str
    option_id: str = ""
    option_ids: list[str] = Field(default_factory=list)
    value_text: str = ""
    segment_idx: int
    ts_s: float = 0.0
    speaker: str = ""
    source_kind: Literal[
        "measurement", "document", "consultant_statement", "homeowner_statement", "estimate"
    ] = "homeowner_statement"
    target_entity: Literal["this_house", "other_entity"] = "this_house"
    utterance_kind: Literal["fact", "wish", "consultant_proposal", "self_correction"] = "fact"
    option_fit: Literal["exact", "approximate", "poor"] = "exact"
    confidence: float = 0.8
    quote: str = ""
    note: str = ""


class _ExpectedPhotoOut(BaseModel):
    slot: str  # "item8/part8"
    segment_idx: int
    quote: str = ""


class _DomainRiskOut(BaseModel):
    severity: Literal["critical", "review", "info"] = "review"
    item_id: str = ""
    message: str
    segment_idx: int | None = None


class _ScopeOut(BaseModel):
    wants_pv: bool | None = None
    wants_heat_pump: bool | None = None
    wants_battery: bool | None = None


class _FactExtractionOut(BaseModel):
    scope: _ScopeOut = Field(default_factory=_ScopeOut)
    facts: list[_TranscriptFactOut] = Field(default_factory=list)
    expected_photos: list[_ExpectedPhotoOut] = Field(default_factory=list)
    photo_quality_notes: list[str] = Field(default_factory=list)
    domain_risks: list[_DomainRiskOut] = Field(default_factory=list)


class _CriticFlagOut(BaseModel):
    item_id: str
    part_id: str = ""
    severity: Literal["critical", "review", "info"] = "review"
    kind: Literal["missing", "conflict", "overlooked"] = "overlooked"
    message: str


class _FlagVerificationOut(BaseModel):
    additional_flags: list[_CriticFlagOut] = Field(default_factory=list)


# --- Per-run shared in-memory state ---


@dataclass
class RunContext:
    visit_id: str
    products: list[str] | None = None
    customer: str = ""
    extracted_audio: dict[str, Path] = field(default_factory=dict)  # clip_media_id -> wav path
    speaker_roles: dict[str, str] = field(default_factory=dict)
    vision_analyses: list[_ImageAnalysisOut] = field(default_factory=list)
    visual_facts: list[resolver.ExtractedFact] = field(default_factory=list)
    visual_risks: list[dict[str, Any]] = field(default_factory=list)
    slot_assignments: dict[tuple[str, str], resolver.SlotAssignment] = field(default_factory=dict)
    photo_quality_pv: resolver.PhotoQualitySummary = field(default_factory=resolver.PhotoQualitySummary)
    photo_quality_hp: resolver.PhotoQualitySummary = field(default_factory=resolver.PhotoQualitySummary)
    has_local_inputs: bool = False


# --- Helper utilities ---


def _probe_video(path: Path) -> tuple[float, bool]:
    """Return (duration_s, has_audio) using ffprobe/ffmpeg."""
    duration = 0.0
    has_audio = False
    probe = subprocess.run(
        ["ffmpeg", "-hide_banner", "-i", str(path)],
        capture_output=True,
        text=True,
        check=False,
    )
    for line in probe.stderr.splitlines():
        if "Duration:" in line:
            try:
                raw = line.split("Duration:", 1)[1].split(",", 1)[0].strip()
                h, m, s = raw.split(":")
                duration = int(h) * 3600 + int(m) * 60 + float(s)
            except (ValueError, IndexError):
                pass
        if "Audio:" in line:
            has_audio = True
    return duration, has_audio


def _extract_audio_wav(src: Path, out_wav: Path) -> bool:
    res = subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", str(src), "-vn", "-ac", "1", "-ar", "24000", str(out_wav)],
        capture_output=True,
        text=True,
        check=False,
    )
    return res.returncode == 0 and out_wav.is_file() and out_wav.stat().st_size > 200


def _sample_video_frames(src: Path, out_dir: Path, duration_s: float, target_frames: int = 12) -> list[tuple[Path, float]]:
    """Extract representative JPEG frames across a video clip.

    Divides the active span (trimming brief intro/outro dead air on longer clips)
    into `target_frames` buckets and uses FFmpeg's `thumbnail` filter within each
    bucket to pick a representative frame rather than blindly grabbing t=0 or
    mid-pan blur. Falls back to uniform sampling for very short clips.
    """
    out_dir.mkdir(parents=True, exist_ok=True)
    dur = max(duration_s, 2.0)
    pattern = str(out_dir / "frame_%03d.jpg")

    # Trim dead intro/outro margins (e.g. closed lift doors / camera pocket) on clips > 8s.
    trim_start = round(min(2.0, dur * 0.06), 2) if dur > 8.0 else 0.0
    active_dur = max(dur - trim_start * 1.5, 1.5)
    sample_fps = 2.0
    bucket_n = max(2, int(round((active_dur * sample_fps) / max(1, target_frames))))

    cmd = ["ffmpeg", "-v", "error", "-y"]
    if trim_start > 0:
        cmd += ["-ss", f"{trim_start:.2f}"]
    cmd += [
        "-i",
        str(src),
        "-vf",
        f"fps={sample_fps:.2f},thumbnail={bucket_n},scale='min(1024,iw)':-2",
        "-fps_mode",
        "vfr",
        "-q:v",
        "3",
        "-frames:v",
        str(target_frames),
        pattern,
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=False)
    frames = sorted(out_dir.glob("frame_*.jpg")) if res.returncode == 0 else []

    if not frames:
        fps = max(0.2, min(1.0, target_frames / dur))
        res = subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-y",
                "-i",
                str(src),
                "-vf",
                f"fps={fps:.4f},scale='min(1024,iw)':-2",
                "-q:v",
                "3",
                "-frames:v",
                str(target_frames),
                pattern,
            ],
            capture_output=True,
            text=True,
            check=False,
        )
        if res.returncode != 0:
            return []
        frames = sorted(out_dir.glob("frame_*.jpg"))
        return [(f, round(i / fps, 2)) for i, f in enumerate(frames)]

    step = active_dur / max(1, len(frames))
    return [(f, round(trim_start + (i + 0.5) * step, 2)) for i, f in enumerate(frames)]


# --- Stage implementations ---


def stage_prepare(store: Store, ctx: RunContext) -> str:
    media_list = store.list_media(ctx.visit_id)
    existing_transcript = store.transcript(ctx.visit_id)
    existing_frames = [m for m in media_list if m.kind == "frame"]
    existing_frame_sources = {(m.meta or {}).get("source_media_id") for m in existing_frames}

    parsed_segments = 0
    sampled_frames = 0
    audio_tracks = 0
    local_photos = 0

    for m in media_list:
        local = storage.resolve_media_path(m)
        if local is None:
            continue
        ctx.has_local_inputs = True

        if m.kind == "photo":
            local_photos += 1
        elif m.kind == "transcript":
            if not any(s["media_id"] == m.media_id for s in existing_transcript):
                segs = storage.parse_transcript_bytes(local.read_bytes(), local.name)
                if segs:
                    store.add_transcript_segments(ctx.visit_id, m.media_id, segs)
                    parsed_segments += len(segs)
        elif m.kind == "clip":
            work_dir = storage.visit_upload_dir(ctx.visit_id) / f"work_{m.media_id}"
            work_dir.mkdir(parents=True, exist_ok=True)
            is_audio = (m.mime or "").startswith("audio/") or local.suffix.lower() in {".mp3", ".m4a", ".wav", ".ogg"}
            duration, has_audio = _probe_video(local)

            if is_audio or has_audio:
                wav = work_dir / "audio.wav"
                if _extract_audio_wav(local, wav):
                    ctx.extracted_audio[m.media_id] = wav
                    audio_tracks += 1

            if not is_audio and m.media_id not in existing_frame_sources:
                frames = _sample_video_frames(local, work_dir / "frames", duration, target_frames=8)
                for fpath, ts_s in frames:
                    fid = new_id("media")
                    store.add_media(
                        ctx.visit_id,
                        MediaCreate(
                            kind="frame",
                            uri=f"/api/media/{ctx.visit_id}/{fid}",
                            mime="image/jpeg",
                            space=m.space or "",
                            meta={
                                "local_path": str(fpath),
                                "source_media_id": m.media_id,
                                "ts_s": ts_s,
                                "filename": fpath.name,
                            },
                        ),
                        media_id=fid,
                    )
                    sampled_frames += 1

    if existing_transcript:
        ctx.has_local_inputs = True

    if not ctx.has_local_inputs:
        raise SkippedStage("No local media files or transcript segments available to ingest")

    parts = []
    if audio_tracks:
        parts.append(f"{audio_tracks} audio track(s) extracted")
    if sampled_frames:
        parts.append(f"{sampled_frames} video frames sampled")
    if local_photos:
        parts.append(f"{local_photos} photo(s) ready")
    if parsed_segments:
        parts.append(f"{parsed_segments} transcript segments loaded")
    return " · ".join(parts) or "Media verified"


def stage_transcribe(store: Store, ctx: RunContext) -> str:
    if not ctx.has_local_inputs:
        raise SkippedStage("No local audio or transcript available")

    existing = store.transcript(ctx.visit_id)
    existing_by_media = {s["media_id"] for s in existing}
    engines_used: list[str] = []
    newly_transcribed = 0

    for media_id, wav_path in ctx.extracted_audio.items():
        if media_id in existing_by_media:
            continue
        segs, engine = llm.transcribe_audio(wav_path)
        engines_used.append(engine)
        if not segs:
            continue
        # Step 2b: Attribute speakers BEFORE inserting so ClickHouse has clean speaker labels
        if any(not s.get("speaker") for s in segs):
            segs = _attribute_speakers(segs, ctx)
        store.add_transcript_segments(ctx.visit_id, media_id, segs)
        newly_transcribed += len(segs)

    all_segs = store.transcript(ctx.visit_id)
    if not all_segs:
        raise SkippedStage("No speech detected in uploaded clips")

    # Attribute speakers for any unlabeled uploaded segments (TXT/VTT/unlabeled JSON)
    # and persist the updated speaker labels append-only while preserving supplied labels.
    unlabeled_exists = any(not s.get("speaker") for s in all_segs)
    if unlabeled_exists:
        updated_by_media: dict[str, list[dict]] = {}
        attributed = _attribute_speakers([dict(s) for s in all_segs], ctx)
        for orig, attr in zip(all_segs, attributed):
            if not orig.get("speaker") and attr.get("speaker"):
                updated_by_media.setdefault(orig["media_id"], []).append(attr)
        for mid, rows in updated_by_media.items():
            store.add_transcript_segments(ctx.visit_id, mid, rows)
    elif not ctx.speaker_roles:
        _infer_roles_only(all_segs, ctx)

    role_summary = ", ".join(f"{k}→{v}" for k, v in list(ctx.speaker_roles.items())[:4])
    if newly_transcribed:
        eng = "/".join(dict.fromkeys(engines_used))
        return f"{newly_transcribed} segments via {eng}" + (f" · {role_summary}" if role_summary else "")
    return f"{len(all_segs)} transcript segments · speakers mapped ({role_summary})"


def _attribute_speakers(segs: list[dict], ctx: RunContext) -> list[dict]:
    try:
        out = llm.generate_structured(
            system_instruction=prompts.SPEAKER_ATTRIBUTION_SYSTEM,
            contents=prompts.speaker_attribution_prompt(segs, has_labels=False),
            response_model=_SpeakerAttributionOut,
            temperature=0.0,
            thinking_budget=256,
        )
        for r in out.speaker_roles:
            ctx.speaker_roles[r.speaker] = r.role
        by_idx = {s.segment_idx: s.speaker for s in out.segment_speakers}
        for i, seg in enumerate(segs):
            if not seg.get("speaker"):
                seg["speaker"] = by_idx.get(i, "Homeowner")
    except Exception as exc:  # noqa: BLE001
        logger.warning("Speaker attribution failed: %s", exc)
    return segs


def _infer_roles_only(segs: list[dict], ctx: RunContext) -> None:
    # Sample up to 160 segments (start, middle, end) if very long, or all if <= 360
    sample = segs if len(segs) <= 360 else (segs[:140] + segs[len(segs) // 2 - 40 : len(segs) // 2 + 40] + segs[-100:])
    has_labels = all(bool(s.get("speaker")) for s in sample)
    try:
        out = llm.generate_structured(
            system_instruction=prompts.SPEAKER_ATTRIBUTION_SYSTEM,
            contents=prompts.speaker_attribution_prompt(sample, has_labels=has_labels),
            response_model=_SpeakerAttributionOut,
            temperature=0.0,
            thinking_budget=256,
        )
        for r in out.speaker_roles:
            ctx.speaker_roles[r.speaker] = r.role
    except Exception as exc:  # noqa: BLE001
        logger.warning("Speaker role inference failed: %s", exc)


def stage_spaces(store: Store, ctx: RunContext) -> str:
    if not ctx.has_local_inputs:
        raise SkippedStage("No local images or video frames to analyze")

    media_list = store.list_media(ctx.visit_id)
    visual_media: list[tuple[Media, Path]] = []
    for m in media_list:
        if m.kind not in ("photo", "frame"):
            continue
        path = storage.resolve_media_path(m)
        if path is not None and llm.is_vision_supported(path, m.mime or None):
            visual_media.append((m, path))

    if not visual_media:
        raise SkippedStage("No supported photos or video frames uploaded (transcript-only visit)")

    # Cap total frames sent to Gemini to keep latency predictable (keep all uploaded photos + up to 16 frames)
    photos = [(m, p) for m, p in visual_media if m.kind == "photo"]
    frames = [(m, p) for m, p in visual_media if m.kind == "frame"]
    if len(frames) > 16:
        step = len(frames) / 16
        frames = [frames[int(i * step)] for i in range(16)]
    selected = photos + frames
    media_by_id = {m.media_id: m for m, _ in selected}

    # Brief transcript summary for grounding timestamps
    transcript = store.transcript(ctx.visit_id)
    tx_ctx = "\n".join(
        f"({s['start_s']:.1f}s) {s.get('speaker') or '?'}: {s['text']}"
        for s in transcript[:40]
    )

    slot_catalog = checklist.serialize_image_slots_for_prompt()
    text_schema = checklist.serialize_text_fields_for_prompt()

    # Downscale large photos and batch by BOTH count (<=12) and inline payload size (<=14 MB).
    max_batch_items = 12
    max_batch_bytes = 14 * 1024 * 1024
    max_single_bytes = 18 * 1024 * 1024
    batches: list[list[tuple[Media, Path, Any]]] = []
    cur_batch: list[tuple[Media, Path, Any]] = []
    cur_bytes = 0
    for m, p in selected:
        try:
            part, nbytes = llm.prepare_vision_part(p, m.mime or None)
        except Exception as exc:  # noqa: BLE001
            logger.warning("Skipping unreadable visual media %s: %s", m.media_id, exc)
            continue
        if nbytes > max_single_bytes:
            logger.warning("Skipping oversized visual media %s (%d bytes)", m.media_id, nbytes)
            continue
        if cur_batch and (len(cur_batch) >= max_batch_items or cur_bytes + nbytes > max_batch_bytes):
            batches.append(cur_batch)
            cur_batch = []
            cur_bytes = 0
        cur_batch.append((m, p, part))
        cur_bytes += nbytes
    if cur_batch:
        batches.append(cur_batch)

    if not batches:
        raise SkippedStage("No readable photos or video frames within inline size limit")

    all_analyses: list[_ImageAnalysisOut] = []
    for batch in batches:
        manifest = [
            {
                "media_id": m.media_id,
                "label": (m.meta or {}).get("filename") or Path(p).name,
                "kind": m.kind,
                "ts_s": (m.meta or {}).get("ts_s"),
            }
            for m, p, _ in batch
        ]
        prompt_text = prompts.vision_analysis_prompt(manifest, slot_catalog, text_schema, tx_ctx)
        contents: list[Any] = [prompt_text, *(part for _, _, part in batch)]
        out = llm.generate_structured(
            system_instruction=prompts.VISION_ANALYSIS_SYSTEM,
            contents=contents,
            response_model=_VisionBatchOut,
            temperature=0.1,
        )
        all_analyses.extend(out.images)

    ctx.vision_analyses = all_analyses

    # Build slot candidates, visual facts, visual risks, and quality summaries
    slot_candidates: dict[tuple[str, str], list[tuple[float, _ImageAnalysisOut, Media]]] = {}
    spaces_found: set[str] = set()
    existing_stills = store.list_media(ctx.visit_id, "still")
    existing_still_sources = {(s.meta or {}).get("source_media_id") for s in existing_stills}

    for img in all_analyses:
        m = media_by_id.get(img.media_id)
        if not m:
            continue
        if img.space and img.space != "other":
            spaces_found.add(img.space)
        ts_s = (m.meta or {}).get("ts_s")

        # Visual risks
        for r in img.visual_risks:
            ctx.visual_risks.append(
                {
                    "code": r.code,
                    "severity": r.severity,
                    "message": r.message,
                    "item_id": checklist.resolve_item_id(r.item_id) or "",
                    "media_id": img.media_id,
                }
            )

        # Visual facts (only from usable images)
        if img.quality.usable and "unusable" not in img.classes:
            for vf in img.visual_facts:
                fid = checklist.resolve_item_id(vf.item_id)
                if not fid:
                    continue
                ctx.visual_facts.append(
                    resolver.ExtractedFact(
                        item_id=fid,
                        option_id=vf.option_id,
                        option_ids=vf.option_ids,
                        value_text=vf.value_text,
                        source_kind="visual",
                        target_entity="this_house",
                        utterance_kind="fact",
                        confidence=max(0.1, min(1.0, vf.confidence)),
                        note=vf.observation or img.scene_description,
                        ts_s=float(ts_s) if ts_s is not None else None,
                        quote=vf.observation or img.scene_description,
                        media_id=img.media_id,
                        space=img.space,
                    )
                )

            # Slot candidates
            for sm in img.slot_matches:
                if sm.score < 0.45 or "/" not in sm.slot_key:
                    continue
                si, sp = sm.slot_key.split("/", 1)
                fi = checklist.resolve_item_id(si)
                fp = checklist.resolve_part_id(fi or "", sp) if fi else None
                if fi and fp:
                    slot_candidates.setdefault((fi, fp), []).append((sm.score, img, m))

        # Persist promoted still with room/space metadata and clickable image annotation pins
        if img.quality.usable and m.media_id not in existing_still_sources:
            local_p = storage.resolve_media_path(m)
            if local_p is not None and (img.slot_matches or img.markers or m.kind == "photo"):
                resolved_markers: list[dict[str, Any]] = []
                for mi, mk in enumerate(img.markers[:6]):
                    fid = checklist.resolve_item_id(mk.item_id) if mk.item_id else None
                    pid = ""
                    if fid and checklist.items()[fid]["type"] == "Image":
                        pid = (
                            checklist.resolve_part_id(fid, mk.part_id)
                            if mk.part_id
                            else (checklist.items()[fid]["parts"][0]["id"] if checklist.items()[fid].get("parts") else "")
                        ) or ""
                    resolved_markers.append(
                        {
                            "id": f"m{mi + 1}",
                            "x": round(max(4.0, min(96.0, float(mk.x_pct))), 1),
                            "y": round(max(4.0, min(96.0, float(mk.y_pct))), 1),
                            "label": mk.label[:60],
                            "field": f"{fid}:{pid}" if fid else "",
                        }
                    )
                sid = new_id("media")
                store.add_media(
                    ctx.visit_id,
                    MediaCreate(
                        kind="still",
                        uri=f"/api/media/{ctx.visit_id}/{sid}",
                        mime=m.mime or "image/jpeg",
                        space=img.space,
                        meta={
                            "local_path": str(local_p),
                            "source_media_id": m.media_id,
                            "ts_s": ts_s,
                            "caption": img.scene_description[:140],
                            "classes": img.classes,
                            "quality": img.quality.model_dump(),
                            "markers": resolved_markers,
                        },
                    ),
                    media_id=sid,
                )
                existing_still_sources.add(m.media_id)

    # Pick best still(s) per slot and compute PV / HP segment photo quality summaries.
    # Evaluate strictly on photos assigned to each product's relevant slots (never falling
    # back to unrelated images), and require at least 2 distinct photos with good angles
    # to pass the "Different angles" check.
    pv_slots = {
        s.key
        for s in checklist.image_slots()
        if s.block_name == "PV" or (s.block_name.startswith("Step 1") and s.segment_name == "PV system")
    }
    hp_slots = {
        s.key
        for s in checklist.image_slots()
        if s.block_name == "Heat pump" or (s.block_name.startswith("Step 1") and s.segment_name == "Heat pump")
    }

    def _agg_quality(analyses: list[_ImageAnalysisOut]) -> resolver.PhotoQualitySummary:
        unique = list({a.media_id: a for a in analyses}.values())
        if not unique:
            return resolver.PhotoQualitySummary()
        distinct_angles = {
            a.quality.camera_angle
            for a in unique
            if a.quality.good_angle and a.quality.camera_angle != "other"
        }
        has_diff_angles = len(distinct_angles) >= 2
        issues = [iss for a in unique for iss in a.quality.issues]
        if not has_diff_angles:
            issues.append("Multiple distinct camera angles not verified.")
        return resolver.PhotoQualitySummary(
            no_reflections=all(a.quality.no_reflections for a in unique),
            correct_brightness=all(a.quality.correct_brightness for a in unique),
            no_fingers_or_obstructions=all(a.quality.no_fingers_or_obstructions for a in unique),
            different_angles=has_diff_angles,
            total_photos=len(unique),
            issues=list(dict.fromkeys(issues)),
        )

    pv_used: list[_ImageAnalysisOut] = []
    hp_used: list[_ImageAnalysisOut] = []
    for key, cands in slot_candidates.items():
        cands.sort(key=lambda x: (x[1].quality.usable, x[0]), reverse=True)
        best_score, best_img, best_m = cands[0]
        ts_s = (best_m.meta or {}).get("ts_s")
        ctx.slot_assignments[key] = resolver.SlotAssignment(
            item_id=key[0],
            part_id=key[1],
            media_ids=[m.media_id for _, _, m in cands[:5]],
            best_media_id=best_m.media_id,
            best_uri=best_m.uri,
            confidence=best_score,
            space=best_img.space,
            caption=best_img.scene_description[:120],
            ts_s=float(ts_s) if ts_s is not None else None,
            quality_issues=best_img.quality.issues,
        )
        if key in pv_slots:
            pv_used.extend(img for _, img, _ in cands[:5])
        if key in hp_slots:
            hp_used.extend(img for _, img, _ in cands[:5])

    # Include rejected unusable photos in photo-quality aggregation so reflections,
    # glare, or fingers in rejected shots are surfaced on the Photo Quality Check item
    # (while keeping them excluded from Image slot assignments above).
    pv_spaces = {"roof", "exterior", "meter_cabinet"}
    hp_spaces = {"boiler_room", "garden", "technical_room", "hallway"}
    for img in all_analyses:
        if img.quality.usable and "unusable" not in img.classes:
            continue
        matched_pv = False
        matched_hp = False
        for sm in img.slot_matches:
            if "/" not in sm.slot_key:
                continue
            si, sp = sm.slot_key.split("/", 1)
            fi = checklist.resolve_item_id(si)
            fp = checklist.resolve_part_id(fi or "", sp) if fi else None
            if fi and fp:
                if (fi, fp) in pv_slots:
                    matched_pv = True
                if (fi, fp) in hp_slots:
                    matched_hp = True
        if not matched_pv and not matched_hp:
            if img.space in pv_spaces:
                matched_pv = True
            if img.space in hp_spaces:
                matched_hp = True
            if not matched_pv and not matched_hp:
                matched_pv = bool(pv_used)
                matched_hp = bool(hp_used)
        if matched_pv:
            pv_used.append(img)
        if matched_hp:
            hp_used.append(img)

    ctx.photo_quality_pv = _agg_quality(pv_used)
    ctx.photo_quality_hp = _agg_quality(hp_used)

    return (
        f"{len(all_analyses)} image(s) analyzed · {len(spaces_found)} space(s) "
        f"· {len(ctx.slot_assignments)} photo slot(s) filled · {len(ctx.visual_facts)} visual fact(s)"
    )


def stage_checklist(store: Store, ctx: RunContext) -> str:
    if not ctx.has_local_inputs:
        raise SkippedStage("No local transcript or images to extract checklist from")

    segments = store.transcript(ctx.visit_id)
    text_schema = checklist.serialize_text_fields_for_prompt()
    slot_catalog = checklist.serialize_image_slots_for_prompt()

    all_facts: list[resolver.ExtractedFact] = list(ctx.visual_facts)
    scope = resolver.ScopeHint()
    expected_photos: list[dict] = []
    quality_notes: list[str] = []
    domain_risks: list[dict] = []

    if segments:
        # Step 4a: Structured transcript fact extraction (Gemini)
        prompt_text = prompts.fact_extraction_prompt(
            segments=segments,
            speaker_roles=ctx.speaker_roles,
            text_fields_schema=text_schema,
            slot_catalog=slot_catalog,
            products_hint=ctx.products,
            customer_hint=ctx.customer,
        )
        extracted = llm.generate_structured(
            system_instruction=prompts.FACT_EXTRACTION_SYSTEM,
            contents=prompt_text,
            response_model=_FactExtractionOut,
            temperature=0.1,
        )
        scope = resolver.ScopeHint(
            wants_pv=extracted.scope.wants_pv,
            wants_heat_pump=extracted.scope.wants_heat_pump,
            wants_battery=extracted.scope.wants_battery,
        )
        for tf in extracted.facts:
            fid = checklist.resolve_item_id(tf.item_id)
            if not fid:
                continue
            seg = segments[tf.segment_idx] if 0 <= tf.segment_idx < len(segments) else None
            all_facts.append(
                resolver.ExtractedFact(
                    item_id=fid,
                    option_id=tf.option_id,
                    option_ids=tf.option_ids,
                    value_text=tf.value_text,
                    source_kind=tf.source_kind,
                    target_entity=tf.target_entity,
                    utterance_kind=tf.utterance_kind,
                    option_fit=tf.option_fit,
                    confidence=max(0.1, min(1.0, tf.confidence)),
                    note=tf.note,
                    segment_idx=tf.segment_idx,
                    ts_s=float(seg["start_s"]) if seg else tf.ts_s,
                    speaker=ctx.speaker_roles.get(seg["speaker"], seg["speaker"]) if seg else tf.speaker,
                    quote=tf.quote or (seg["text"][:160] if seg else ""),
                    media_id=seg["media_id"] if seg else "transcript",
                )
            )
        expected_photos = [ep.model_dump() for ep in extracted.expected_photos]
        quality_notes = list(extracted.photo_quality_notes)
        domain_risks = [dr.model_dump() for dr in extracted.domain_risks]

    # Persist extracted facts to ClickHouse `facts` table
    fact_records = [
        FactRecord(
            item_id=f.item_id,
            part_id=f.part_id,
            value={
                "option_id": f.option_id,
                "option_ids": f.option_ids,
                "text": f.value_text,
                "source_kind": f.source_kind,
                "target_entity": f.target_entity,
                "utterance_kind": f.utterance_kind,
            },
            quote=f.quote[:200],
            speaker=f.speaker,
            media_id=f.media_id,
            ts_s=f.ts_s,
            confidence=f.confidence,
        )
        for f in all_facts
    ]
    store.add_facts(ctx.visit_id, fact_records)

    # Step 4b: Deterministic cross-source resolution & conflict detection
    res = resolver.resolve_checklist(
        facts=all_facts,
        slot_assignments=ctx.slot_assignments,
        scope=scope,
        products_hint=ctx.products,
        photo_quality_pv=ctx.photo_quality_pv,
        photo_quality_hp=ctx.photo_quality_hp,
        expected_photos=expected_photos,
        quality_notes_from_transcript=quality_notes,
        visual_risks=ctx.visual_risks,
    )

    # Step 4c: Verification / Critic pass to synthesize additional domain flags (F1–F21)
    extra_flags: list[resolver.ProposedFlag] = []
    if domain_risks or ctx.visual_risks:
        try:
            summary_lines = []
            for s in res.suggestions:
                title = checklist.items()[s.item_id]["title"]
                summary_lines.append(f"[{s.item_id[:8]}] {title}: status={s.status}, value={s.value}, note={s.note}")
            existing_fl = [
                {"item_id": fl.item_id[:8], "severity": fl.severity, "kind": fl.kind, "message": fl.message}
                for fl in res.flags
            ]
            verified = llm.generate_structured(
                system_instruction=prompts.FLAG_VERIFICATION_SYSTEM,
                contents=prompts.flag_verification_prompt(
                    "\n".join(summary_lines[:60]),
                    domain_risks,
                    ctx.visual_risks,
                    existing_fl,
                ),
                response_model=_FlagVerificationOut,
                temperature=0.1,
                thinking_budget=512,
            )
            for cf in verified.additional_flags[:8]:
                fid = checklist.resolve_item_id(cf.item_id)
                if not fid:
                    continue
                item = checklist.items()[fid]
                pid = ""
                if item["type"] == "Image":
                    pid = checklist.resolve_part_id(fid, cf.part_id) or (item["parts"][0]["id"] if item.get("parts") else "")
                msg = cf.message[:260]
                sig = hashlib.sha1(f"{fid}:{pid}:{cf.kind}:{msg.strip().lower()}".encode()).hexdigest()[:10]
                extra_flags.append(
                    resolver.ProposedFlag(
                        flag_id=f"flag_ai_{fid[:8]}_{sig}",
                        item_id=fid,
                        part_id=pid,
                        severity=cf.severity,
                        kind=cf.kind,
                        message=msg,
                    )
                )
        except Exception as exc:  # noqa: BLE001
            logger.warning("Flag verification pass failed (keeping deterministic flags): %s", exc)

    # Step 4d: Reconcile curated flags on re-runs: close stale open curated flags from prior runs,
    # never reopen a flag a human already resolved on a human-corrected field, then persist field suggestions.
    all_flags = res.flags + extra_flags
    existing_flags = store.flags(ctx.visit_id, open_only=False)
    existing_by_id = {f.flag_id: f for f in existing_flags}
    human_fields = {(f.item_id, f.part_id) for f in store.fields(ctx.visit_id) if f.current.source == "human"}
    new_flag_ids = {fl.flag_id for fl in all_flags}

    stale_flags = [
        f
        for f in existing_flags
        if not f.resolved and not f.flag_id.startswith("auto_") and f.flag_id not in new_flag_ids
    ]
    if stale_flags:
        store.resolve_flags(ctx.visit_id, stale_flags)

    flags_to_insert = [
        fl
        for fl in all_flags
        if not (
            (prev := existing_by_id.get(fl.flag_id)) is not None
            and prev.resolved
            and (fl.item_id, fl.part_id) in human_fields
        )
    ]
    store.add_flags(
        ctx.visit_id,
        [(fl.flag_id, fl.item_id, fl.part_id, fl.severity, fl.kind, fl.message) for fl in flags_to_insert],
    )

    store.add_suggestions(ctx.visit_id, res.suggestions)

    filled_n = sum(1 for s in res.suggestions if s.status == "filled")
    conflict_n = sum(1 for s in res.suggestions if s.status == "conflict")
    missing_n = sum(1 for s in res.suggestions if s.status == "missing")
    return (
        f"{len(fact_records)} facts · {filled_n} filled · {conflict_n} conflict(s) "
        f"· {missing_n} missing · {len(all_flags)} curated flag(s)"
    )


def stage_scenes(store: Store, ctx: RunContext) -> str:
    # Check if visit already has a splat or uses the prepared demo room scan
    existing_splats = store.list_media(ctx.visit_id, "splat")
    if existing_splats:
        return f"{len(existing_splats)} 3D scene(s) linked"

    clips = store.list_media(ctx.visit_id, "clip")
    video_clips = [c for c in clips if (c.mime or "").startswith("video/")]
    is_demo_clip = any(
        "site-visit.mp4" in (c.uri or "") or "site-visit.mp4" in str((c.meta or {}).get("local_path", ""))
        for c in video_clips
    )
    active_world = REPO_ROOT / "public" / "worlds" / "active.json"
    if is_demo_clip and active_world.is_file():
        store.add_media(
            ctx.visit_id,
            MediaCreate(
                kind="splat",
                uri="/worlds/active.json",
                mime="application/json",
                space="technical_room",
                meta={"source": "prepared_scan"},
            ),
        )
        return "Prepared 3D scan linked for technical room"

    # For newly uploaded videos, hand the primary walkthrough clip off to the 3D Echo 3
    # capture pipeline (/api/captures on the Next.js server) when available.
    if video_clips:
        primary = video_clips[0]
        video_path = storage.resolve_media_path(primary)
        if video_path is not None:
            capture_id = _trigger_3d_capture(store, ctx.visit_id, video_path)
            if capture_id:
                store.add_media(
                    ctx.visit_id,
                    MediaCreate(
                        kind="splat",
                        uri=f"/api/captures/{capture_id}",
                        mime="application/json",
                        space=primary.space or "technical_room",
                        meta={
                            "source": "spaitial_capture",
                            "capture_job_id": capture_id,
                            "source_media_id": primary.media_id,
                        },
                    ),
                )
                return f"3D capture bundle queued (job {capture_id[:8]})"

    raise SkippedStage("3D reconstruction optional — upload a walkthrough video or open /upload for Echo 3")


def _trigger_3d_capture(store: Store, visit_id: str, video_path: Path) -> str | None:
    """Send an uploaded walkthrough video to the Next.js /api/captures endpoint for 3D Echo 3 bundling."""
    from contextlib import closing
    import http.client
    import json
    import os
    import urllib.parse

    visit = store.get_visit(visit_id)
    title = (visit.address if visit else "") or video_path.stem
    try:
        base = urllib.parse.urlsplit(os.environ.get("FRONTEND_URL", "http://127.0.0.1:3000"))
        if base.scheme not in {"http", "https"} or not base.hostname or base.username is not None or base.query or base.fragment:
            raise ValueError("Invalid FRONTEND_URL")
        connection = http.client.HTTPSConnection if base.scheme == "https" else http.client.HTTPConnection
        query = urllib.parse.urlencode({"title": title[:200], "focal": "27"})
        target = f"{base.path.rstrip('/')}/api/captures?{query}"
        with closing(connection(base.hostname, base.port, timeout=15)) as conn, video_path.open("rb") as video:
            conn.request("POST", target, body=video, headers={
                "Content-Type": "application/octet-stream",
                "Content-Length": str(os.fstat(video.fileno()).st_size),
            })
            with conn.getresponse() as resp:
                if not 200 <= resp.status < 300:
                    raise ValueError(f"Capture endpoint returned HTTP {resp.status}")
                payload = json.load(resp)
            cid = payload.get("id")
            return str(cid) if cid else None
    except Exception as exc:  # noqa: BLE001
        logger.info("3D capture handoff skipped (%s)", exc)
        return None


# (key, label shown in the frontend, implementation, required)
STAGES: list[tuple[str, str, Callable[[Store, RunContext], str], bool]] = [
    ("prepare", "Preparing recording", stage_prepare, True),
    ("transcribe", "Transcribing conversation", stage_transcribe, True),
    ("spaces", "Finding spaces and selecting evidence", stage_spaces, True),
    ("checklist", "Completing checklist and checking gaps", stage_checklist, True),
    ("scenes", "Preparing 3D spaces", stage_scenes, False),
]
LABELS = {key: label for key, label, _, _ in STAGES}


ACTIVE: set[str] = set()
_LOCK = threading.Lock()


def start_run(store: Store, visit_id: str) -> str | None:
    """Reserve the visit and record a new run. None if a run is already active."""
    with _LOCK:
        if visit_id in ACTIVE:
            return None
        ACTIVE.add(visit_id)
    try:
        run_id = new_id("run")
        for key, _, _, _ in STAGES:
            store.add_event(visit_id, run_id, key, "pending")
        store.set_visit_status(visit_id, "processing")
        return run_id
    except BaseException:
        ACTIVE.discard(visit_id)
        raise


def run(
    store: Store,
    visit_id: str,
    run_id: str,
    products: list[str] | None = None,
    customer: str = "",
) -> None:
    try:
        _run(store, visit_id, run_id, products=products, customer=customer)
    finally:
        ACTIVE.discard(visit_id)


def _run(
    store: Store,
    visit_id: str,
    run_id: str,
    products: list[str] | None = None,
    customer: str = "",
) -> None:
    ctx = RunContext(visit_id=visit_id, products=products, customer=customer)
    failed = False
    for key, _, fn, required in STAGES:
        store.add_event(visit_id, run_id, key, "running")
        try:
            summary = fn(store, ctx)
        except (NotImplementedStage, SkippedStage) as e:
            store.add_event(visit_id, run_id, key, "skipped", str(e))
        except Exception as e:  # noqa: BLE001 - surface any stage failure to the UI
            logger.exception("Stage %s failed for visit %s", key, visit_id)
            store.add_event(visit_id, run_id, key, "failed", f"{type(e).__name__}: {e}")
            if required:
                failed = True
                break
        else:
            store.add_event(visit_id, run_id, key, "done", summary or "")
    store.set_visit_status(visit_id, "failed" if failed else "ready")
