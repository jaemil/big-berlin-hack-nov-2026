"""Gemini (google-genai) multimodal structured-output client and Gradium STT client."""

import asyncio
import json
import logging
from pathlib import Path
import subprocess
import time
from typing import Any, TypeVar

from google import genai
from google.genai import types
import gradium
from pydantic import BaseModel

from .config import get_settings

logger = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)

SUPPORTED_VISION_MIMES: frozenset[str] = frozenset(
    {
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif",
        "image/heic",
        "image/heif",
        "application/pdf",
    }
)
MAX_INLINE_IMAGE_BYTES = 1_200_000
MAX_INLINE_AUDIO_BYTES = 12 * 1024 * 1024

# Domain vocabulary for site visits (used to guide transcription fallback)
DOMAIN_KEYWORDS = (
    "heat pump, photovoltaic, PV, kWp, meter cabinet, screw fuses, Diazed, Neozed, "
    "OBIS 1.8.0, 2.8.0, R290, Frankfurt pan tile, beaver tail, pantile, asbestos, "
    "fibre cement, solar thermal, hot water storage tank, instantaneous water heater, "
    "service connection box, §14a EnWG, EEBUS, Ferraris meter, smart meter, wallbox, Vaillant, Viessmann"
)


def _gemini_client() -> genai.Client:
    key = get_settings().gemini_api_key
    if not key:
        raise RuntimeError("GEMINI_API_KEY is not set in .env")
    return genai.Client(api_key=key)


def generate_structured(
    *,
    system_instruction: str,
    contents: list[Any] | str,
    response_model: type[T],
    model: str | None = None,
    temperature: float = 0.1,
    thinking_budget: int | None = 1024,
    retries: int = 2,
) -> T:
    """Call Gemini with strict JSON schema output validated into a Pydantic model."""
    client = _gemini_client()
    chosen_model = model or get_settings().gemini_model
    config = types.GenerateContentConfig(
        system_instruction=system_instruction,
        temperature=temperature,
        response_mime_type="application/json",
        response_schema=response_model,
        thinking_config=types.ThinkingConfig(thinking_budget=thinking_budget) if thinking_budget is not None else None,
    )

    last_err: Exception | None = None
    for attempt in range(retries + 1):
        try:
            resp = client.models.generate_content(
                model=chosen_model,
                contents=contents,
                config=config,
            )
            if getattr(resp, "parsed", None) is not None and isinstance(resp.parsed, response_model):
                return resp.parsed
            raw_text = (resp.text or "").strip()
            if not raw_text:
                raise RuntimeError("Gemini returned empty response text")
            return response_model.model_validate_json(raw_text)
        except Exception as exc:  # noqa: BLE001
            last_err = exc
            if attempt < retries:
                time.sleep(1.2 * (attempt + 1))
                continue
            raise
    raise RuntimeError(f"Gemini call failed: {last_err}")


def is_vision_supported(path: Path, mime_type: str | None = None) -> bool:
    mime = (mime_type or _guess_image_mime(path) or "").split(";", 1)[0].strip().lower()
    if mime in SUPPORTED_VISION_MIMES:
        return True
    if mime == "image/bmp":
        return True
    return False


def _downscale_image_bytes(path: Path, max_dim: int = 1600) -> bytes | None:
    """Downscale an image to a <=max_dim JPEG via ffmpeg so inline requests stay under Gemini's limit."""
    res = subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            str(path),
            "-frames:v",
            "1",
            "-vf",
            f"scale='min({max_dim},iw)':-2",
            "-q:v",
            "4",
            "-f",
            "image2pipe",
            "-vcodec",
            "mjpeg",
            "pipe:1",
        ],
        capture_output=True,
        check=False,
    )
    if res.returncode == 0 and len(res.stdout) > 100:
        return res.stdout
    return None


def prepare_vision_part(path: Path, mime_type: str | None = None) -> tuple[types.Part, int]:
    """Build a Gemini Part for an image/PDF, downscaling large photos to keep batches well under 20 MB."""
    mime = (mime_type or _guess_image_mime(path)).split(";", 1)[0].strip().lower()
    if mime != "application/pdf":
        size = path.stat().st_size
        if size > MAX_INLINE_IMAGE_BYTES or mime in {"image/bmp", "image/heic", "image/heif"}:
            scaled = _downscale_image_bytes(path)
            if scaled is not None:
                return types.Part.from_bytes(data=scaled, mime_type="image/jpeg"), len(scaled)
    data = path.read_bytes()
    return types.Part.from_bytes(data=data, mime_type=mime), len(data)


def image_part(path: Path, mime_type: str | None = None) -> types.Part:
    part, _ = prepare_vision_part(path, mime_type)
    return part


def _guess_image_mime(path: Path) -> str:
    ext = path.suffix.lower()
    return {
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
        ".gif": "image/gif",
        ".heic": "image/heic",
        ".heif": "image/heif",
        ".bmp": "image/bmp",
        ".pdf": "application/pdf",
    }.get(ext, "")


def group_gradium_timestamps(tokens: list[Any], full_text: str = "") -> list[dict]:
    """Group Gradium word-level TextWithTimestamps into sentence/utterance segments."""
    if not tokens:
        text = full_text.strip()
        return [{"segment_id": "seg_0000", "start_s": 0.0, "end_s": 4.0, "speaker": "", "text": text}] if text else []

    segments: list[dict] = []
    buf_words: list[str] = []
    seg_start: float | None = None
    last_t: float = 0.0

    def flush(end_hint: float | None = None) -> None:
        nonlocal buf_words, seg_start
        body = " ".join(w for w in buf_words if w).strip()
        if not body:
            buf_words = []
            seg_start = None
            return
        start = seg_start if seg_start is not None else 0.0
        end = max(start + 0.6, last_t + 0.4)
        if end_hint is not None and end_hint > start:
            end = min(end, end_hint)
            if end <= start:
                end = start + 0.4
        segments.append(
            {
                "segment_id": f"seg_{len(segments):04d}",
                "start_s": round(start, 2),
                "end_s": round(end, 2),
                "speaker": "",
                "text": body,
            }
        )
        buf_words = []
        seg_start = None

    for tok in tokens:
        word = str(getattr(tok, "text", "") or "").strip()
        if not word:
            continue
        t_start = float(getattr(tok, "start_s", 0.0) or 0.0)
        t_stop = float(getattr(tok, "stop_s", t_start) or t_start)

        # Avoid splitting an immediate 0.0s lead-in interjection like "Ah," before "Mr. Hopf..."
        if buf_words and t_start > 0.0 and last_t > 0.0 and (t_start - last_t) > 1.4 and len(buf_words) >= 3:
            flush(end_hint=t_start)

        if seg_start is None:
            seg_start = t_start
        elif seg_start == 0.0 and len(buf_words) == 1 and t_start > 1.0:
            # Gradium occasionally stamps the very first token at 0.0s before speech actually begins
            seg_start = max(0.0, t_start - 0.3)

        buf_words.append(word)
        last_t = max(t_stop, t_start)

        is_abbrev = word.lower() in {"mr.", "mrs.", "ms.", "dr.", "st.", "ca.", "nr.", "bzw.", "etc.", "z.b."}
        if (word[-1] in ".?!" and not is_abbrev) or (len(buf_words) >= 24 and (last_t - seg_start) >= 10.0):
            flush()

    flush()
    return segments


class _GeminiTranscriptLine(BaseModel):
    start_s: float
    end_s: float
    speaker: str = ""
    text: str


class _GeminiTranscriptOut(BaseModel):
    segments: list[_GeminiTranscriptLine]


def transcribe_audio_gradium(wav_path: Path, language: str = "en,de") -> list[dict]:
    """Transcribe a 24 kHz mono WAV file using Gradium STT."""
    api_key = get_settings().gradium_api_key
    if not api_key:
        raise RuntimeError("GRADIUM_API_KEY is not set")
    audio_bytes = wav_path.read_bytes()
    if len(audio_bytes) < 100:
        return []

    async def _run() -> Any:
        client = gradium.GradiumClient(api_key=api_key)
        setup = gradium.STTSetup(
            model_name="default",
            input_format="wav",
            json_config={"language": language},
        )
        return await client.stt(setup, audio_bytes)

    res = asyncio.run(_run())
    return group_gradium_timestamps(res.text_with_timestamps, res.text)


def _compress_audio_mp3(audio_path: Path) -> bytes | None:
    """Compress long WAV audio to 16 kHz mono 32 kbps MP3 (~240 KB/min) for Gemini fallback."""
    res = subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            str(audio_path),
            "-vn",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "32k",
            "-f",
            "mp3",
            "pipe:1",
        ],
        capture_output=True,
        check=False,
    )
    if res.returncode == 0 and len(res.stdout) > 200:
        return res.stdout
    return None


def transcribe_audio_gemini(audio_path: Path, mime_type: str = "audio/wav") -> list[dict]:
    """Fallback multimodal audio transcription using Gemini when Gradium is unavailable."""
    audio_bytes: bytes
    send_mime = mime_type
    if audio_path.stat().st_size > MAX_INLINE_AUDIO_BYTES:
        compressed = _compress_audio_mp3(audio_path)
        if compressed is not None:
            audio_bytes = compressed
            send_mime = "audio/mp3"
        else:
            audio_bytes = audio_path.read_bytes()
    else:
        audio_bytes = audio_path.read_bytes()

    uploaded_file: Any = None
    client = _gemini_client()
    if len(audio_bytes) > 18 * 1024 * 1024:
        uploaded_file = client.files.upload(file=str(audio_path))
        part: Any = uploaded_file
    else:
        part = types.Part.from_bytes(data=audio_bytes, mime_type=send_mime)

    prompt = (
        "Transcribe this residential solar/heat-pump site-visit audio verbatim with accurate start_s and end_s "
        "timestamps in seconds. Keep the original spoken language (English or German). "
        "Label speakers as 'Consultant' or 'Homeowner' if distinguishable, otherwise leave speaker empty. "
        f"Domain terms to spell accurately: {DOMAIN_KEYWORDS}. "
        "If there is no speech (only ambient noise/silence), return an empty segments list."
    )
    try:
        out = generate_structured(
            system_instruction="You are an accurate verbatim speech-to-text transcriber.",
            contents=[part, prompt],
            response_model=_GeminiTranscriptOut,
            temperature=0.0,
        )
    finally:
        if uploaded_file is not None and getattr(uploaded_file, "name", None):
            try:
                client.files.delete(name=uploaded_file.name)
            except Exception:  # noqa: BLE001
                pass
    return [
        {
            "segment_id": f"seg_{i:04d}",
            "start_s": round(max(0.0, s.start_s), 2),
            "end_s": round(max(s.start_s + 0.5, s.end_s), 2),
            "speaker": s.speaker.strip(),
            "text": s.text.strip(),
        }
        for i, s in enumerate(out.segments)
        if s.text.strip()
    ]


def transcribe_audio(wav_path: Path) -> tuple[list[dict], str]:
    """Try Gradium STT first (hackathon partner), falling back to Gemini if needed.

    Returns (segments, engine_name).
    """
    if get_settings().gradium_api_key:
        try:
            segs = transcribe_audio_gradium(wav_path)
            return segs, "Gradium STT"
        except Exception as exc:  # noqa: BLE001
            logger.warning("Gradium STT failed (%s); falling back to Gemini audio transcription", exc)
    segs = transcribe_audio_gemini(wav_path, mime_type="audio/wav")
    return segs, "Gemini audio fallback"


def dump_json_compact(obj: Any) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
