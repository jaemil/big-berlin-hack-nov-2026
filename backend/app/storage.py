"""Local file storage, media path resolution, and transcript parsing."""

import json
import math
import mimetypes
from pathlib import Path
import re
from typing import BinaryIO

from .config import REPO_ROOT, get_settings
from .models import Media, MediaKind

SAFE_NAME_RE = re.compile(r"[^A-Za-z0-9._-]+")
VTT_TIME_RE = re.compile(
    r"(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{3})\s*-->\s*(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{3})"
)

# Explicitly allowlisted demo assets that may be served via /api/media.
DEMO_ASSET_RELPATHS: tuple[str, ...] = (
    "public/media/site-visit.mp4",
    "public/media/basement.mp4",
    "public/media/garden.mp4",
    "data/demo/kitchen-talk.reonic.json",
    "public/rooms/utility/meter-cabinet.webp",
    "public/rooms/utility/meter.webp",
    "public/rooms/utility/left-wall.webp",
    "public/rooms/utility/connection-box.webp",
    "public/rooms/garden/location.webp",
    "public/rooms/garden/wall-outside.webp",
)
ALLOWED_DEMO_PATHS: frozenset[Path] = frozenset((REPO_ROOT / rel).resolve() for rel in DEMO_ASSET_RELPATHS)
INTERNAL_DATASET_ROOTS: tuple[Path, ...] = (
    (REPO_ROOT / "data" / "reonic").resolve(),
    (REPO_ROOT / "data" / "hackathon-images").resolve(),
)


def safe_filename(name: str) -> str:
    base = Path(name or "upload").name
    cleaned = SAFE_NAME_RE.sub("_", base).strip("._")
    return cleaned or "file"


def classify_upload(filename: str, content_type: str | None = None) -> tuple[MediaKind, str]:
    ext = Path(filename or "").suffix.lower()
    mime = (content_type or "").split(";", 1)[0].strip().lower()
    if not mime or mime == "application/octet-stream":
        mime = mimetypes.guess_type(filename or "")[0] or ""

    if mime.startswith("video/") or ext in {".mp4", ".mov", ".webm", ".mkv", ".m4v", ".avi"}:
        return "clip", mime or "video/mp4"
    if mime.startswith("audio/") or ext in {".mp3", ".m4a", ".wav", ".ogg", ".flac", ".aac", ".opus"}:
        return "clip", mime or "audio/mpeg"
    if mime.startswith("image/") or ext in {".jpg", ".jpeg", ".png", ".webp", ".heic", ".gif", ".bmp"}:
        return "photo", mime or "image/jpeg"
    if ext in {".json", ".txt", ".md", ".vtt", ".srt"} or mime in {"application/json", "text/plain", "text/markdown", "text/vtt"}:
        return "transcript", mime or "application/json"
    if ext == ".pdf" or mime == "application/pdf":
        return "photo", "application/pdf"
    return "photo", mime or "application/octet-stream"


def visit_upload_dir(visit_id: str) -> Path:
    root = get_settings().upload_dir
    safe_vid = safe_filename(visit_id)
    target = (root / safe_vid).resolve()
    if root.resolve() not in target.parents and target != root.resolve():
        raise ValueError("invalid visit_id")
    target.mkdir(parents=True, exist_ok=True)
    return target


def save_upload(visit_id: str, media_id: str, filename: str, data: bytes) -> Path:
    dest = visit_upload_dir(visit_id) / f"{safe_filename(media_id)}_{safe_filename(filename)}"
    dest.write_bytes(data)
    return dest


def save_upload_stream(
    visit_id: str,
    media_id: str,
    filename: str,
    src: BinaryIO,
    max_bytes: int,
    chunk_size: int = 1024 * 1024,
) -> tuple[Path, int]:
    """Stream an upload to disk in chunks, enforcing max_bytes without buffering the whole file in RAM."""
    dest = visit_upload_dir(visit_id) / f"{safe_filename(media_id)}_{safe_filename(filename)}"
    total = 0
    try:
        with dest.open("wb") as out:
            while True:
                chunk = src.read(chunk_size)
                if not chunk:
                    break
                total += len(chunk)
                if total > max_bytes:
                    raise OverflowError(f"file {filename} exceeds upload limit")
                out.write(chunk)
    except BaseException:
        dest.unlink(missing_ok=True)
        raise
    if total == 0:
        dest.unlink(missing_ok=True)
    return dest, total


def resolve_media_path(media: Media, *, for_http: bool = False) -> Path | None:
    """Resolve a Media row to a safe local filesystem Path belonging to its visit.

    Only files inside this visit's upload directory or explicitly allowlisted demo
    assets are permitted. Internal CLI/pipeline runs (`for_http=False`) may also
    read the bundled Reonic dataset under data/reonic and data/hackathon-images.
    """
    candidates: list[Path] = []
    local = (media.meta or {}).get("local_path")
    if isinstance(local, str) and local:
        p = Path(local)
        candidates.append(p if p.is_absolute() else (REPO_ROOT / p))
    uri = media.uri or ""
    if not for_http and uri and not uri.startswith(("http://", "https://", "s3://", "gs://", "/api/")):
        if uri.startswith("/"):
            candidates.append(REPO_ROOT / "public" / uri.lstrip("/"))
        else:
            candidates.append(REPO_ROOT / uri)

    visit_root = (get_settings().upload_dir / safe_filename(media.visit_id)).resolve()
    upload_root = get_settings().upload_dir.resolve()
    if upload_root not in visit_root.parents:
        return None

    for cand in candidates:
        try:
            resolved = cand.resolve()
        except OSError:
            continue
        if not resolved.is_file():
            continue
        if visit_root in resolved.parents:
            return resolved
        if resolved in ALLOWED_DEMO_PATHS:
            return resolved
        if not for_http and any(root in resolved.parents for root in INTERNAL_DATASET_ROOTS):
            return resolved
    return None


def _hms_to_seconds(h: str | None, m: str, s: str, ms: str) -> float:
    return int(h or 0) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000.0


def _parse_float(raw: object, field: str, idx: int) -> float:
    try:
        val = float(raw)  # type: ignore[arg-type]
    except (TypeError, ValueError, OverflowError) as exc:
        raise ValueError(f"segment {idx} has invalid {field}: {raw!r}") from exc
    if not math.isfinite(val) or val < 0:
        raise ValueError(f"segment {idx} has invalid {field}: {raw!r}")
    return val


def parse_transcript_bytes(data: bytes, filename: str = "", *, strict: bool = False) -> list[dict]:
    """Parse Reonic JSON, generic JSON arrays, VTT/SRT, or plain text into TranscriptSegment dicts."""
    text = data.decode("utf-8", errors="replace").strip()
    if not text:
        if strict:
            raise ValueError("transcript file is empty")
        return []

    ext = Path(filename).suffix.lower()
    if ext == ".json" or text.startswith(("{", "[")):
        try:
            raw = json.loads(text)
            parsed_json = True
        except json.JSONDecodeError as exc:
            if strict or ext == ".json":
                raise ValueError(f"invalid JSON: {exc.msg}") from exc
            raw = None
            parsed_json = False
        if parsed_json:
            if isinstance(raw, dict):
                raw_segs = raw.get("segments")
                if not isinstance(raw_segs, list):
                    raise ValueError("JSON transcript object must contain a 'segments' list")
            elif isinstance(raw, list):
                raw_segs = raw
            else:
                raise ValueError("JSON transcript must be a list or an object with 'segments'")
            out: list[dict] = []
            for idx, seg in enumerate(raw_segs):
                if not isinstance(seg, dict):
                    if strict:
                        raise ValueError(f"segment {idx} must be an object")
                    continue
                body = str(seg.get("text") or "").strip()
                if not body:
                    continue
                start_raw = seg.get("start_s", seg.get("timeSeconds", seg.get("t", idx * 4.0)))
                start = _parse_float(start_raw, "start_s", idx)
                next_start = None
                if idx + 1 < len(raw_segs) and isinstance(raw_segs[idx + 1], dict):
                    nxt = raw_segs[idx + 1]
                    if "start_s" in nxt or "timeSeconds" in nxt or "t" in nxt:
                        try:
                            next_start = float(nxt.get("start_s", nxt.get("timeSeconds", nxt.get("t", start + 3.0))))
                            if not math.isfinite(next_start):
                                next_start = None
                        except (TypeError, ValueError, OverflowError):
                            next_start = None
                default_end = max(start + 1.5, next_start if (next_start and next_start > start) else start + 4.0)
                end_raw = seg.get("end_s", seg.get("end", default_end))
                end = _parse_float(end_raw, "end_s", idx)
                if end < start:
                    end = start + 1.0
                out.append(
                    {
                        "segment_id": str(seg.get("segment_id") or f"seg_{idx:04d}"),
                        "start_s": round(start, 2),
                        "end_s": round(end, 2),
                        "speaker": str(seg.get("speaker") or "").strip(),
                        "text": body,
                    }
                )
            return out

    # VTT / SRT
    if "-->" in text:
        out = []
        lines = text.splitlines()
        i = 0
        idx = 0
        while i < len(lines):
            m = VTT_TIME_RE.search(lines[i])
            if m:
                start = _hms_to_seconds(*m.groups()[:4])
                end = _hms_to_seconds(*m.groups()[4:])
                i += 1
                chunk: list[str] = []
                while i < len(lines) and lines[i].strip():
                    chunk.append(lines[i].strip())
                    i += 1
                body = " ".join(chunk).strip()
                if body:
                    speaker = ""
                    if ":" in body and len(body.split(":", 1)[0]) <= 24:
                        sp, rest = body.split(":", 1)
                        if not sp.startswith("http"):
                            speaker, body = sp.strip(), rest.strip()
                    out.append(
                        {
                            "segment_id": f"seg_{idx:04d}",
                            "start_s": round(start, 2),
                            "end_s": round(max(end, start + 0.5), 2),
                            "speaker": speaker,
                            "text": body,
                        }
                    )
                    idx += 1
            else:
                i += 1
        if out:
            return out

    # Plain text: one utterance per non-empty line, optional "Speaker: text"
    out = []
    for idx, raw_line in enumerate(ln.strip() for ln in text.splitlines() if ln.strip()):
        speaker = ""
        body = raw_line
        if ":" in raw_line and len(raw_line.split(":", 1)[0]) <= 24:
            sp, rest = raw_line.split(":", 1)
            if rest.strip():
                speaker, body = sp.strip(), rest.strip()
        out.append(
            {
                "segment_id": f"seg_{idx:04d}",
                "start_s": float(idx * 5),
                "end_s": float(idx * 5 + 4),
                "speaker": speaker,
                "text": body,
            }
        )
    return out
