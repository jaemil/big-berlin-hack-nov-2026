"""Voice a scripted conversation with Gradium TTS: one audio file plus its transcript.

Usage: python tools/tts_dialogue.py data/demo/kitchen-dialogue.json

The dialogue JSON lists lines with a speaker and text (optional `pause` in seconds before
the line). Each line is synthesized with the speaker's Gradium voice; lines follow each
other with `gap_s` silence, over a faint room tone. Writes the audio to `output` and the
transcripts to `transcript_dir` (default: next to the audio):
- `<name>.transcript.json`: start/end of every line (ground truth, used by lib/demo.ts),
- `<name>.reonic.json`: the same conversation in Reonic's meeting transcript format
  (`meetingName` + `segments` with `timeSeconds`, `speaker`, `text`), for uploading,
- `ts_module` if set: the lines as a TypeScript module for lib/demo.ts.

Synthesized lines are cached by voice and text in `.cache/tts/`, so editing one line only
re-synthesizes that line. Needs GRADIUM_API_KEY (from .env) and ffmpeg on PATH.
"""

import hashlib
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
import wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TTS_URL = "https://api.gradium.ai/api/speech/tts"
CACHE = ROOT / ".cache" / "tts"
RATE = 48000


def load_env() -> None:
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text().splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                key, value = line.split("=", 1)
                os.environ.setdefault(key.strip(), value.strip())


def tts(text: str, voice_id: str) -> Path:
    out = CACHE / (hashlib.sha1(f"{voice_id}\n{text}".encode()).hexdigest()[:16] + ".wav")
    if out.exists():
        return out
    body = json.dumps({"text": text, "voice_id": voice_id, "output_format": "wav", "only_audio": True}).encode()
    req = urllib.request.Request(
        TTS_URL, data=body,
        headers={"x-api-key": os.environ["GRADIUM_API_KEY"], "Content-Type": "application/json"},
    )
    raw = out.with_suffix(".raw.wav")
    for attempt in range(6):
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                raw.write_bytes(resp.read())
            break
        except urllib.error.HTTPError as e:
            detail = e.read().decode(errors="replace")[:200]
            if attempt == 5:
                raise RuntimeError(f"Gradium {e.code} for {text!r}: {detail}") from e
            time.sleep(2 + attempt * 3)
    # Trim leading and trailing silence, and normalise to 48 kHz mono 16-bit.
    trim = "silenceremove=start_periods=1:start_threshold=-45dB"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", str(raw), "-af", f"{trim},areverse,{trim},areverse",
         "-ar", str(RATE), "-ac", "1", "-sample_fmt", "s16", str(out)],
        check=True,
    )
    raw.unlink()
    return out


def frames(path: Path) -> bytes:
    with wave.open(str(path)) as w:
        return w.readframes(w.getnframes())


def main(script_path: str) -> None:
    load_env()
    script = json.loads(Path(script_path).read_text())
    output = ROOT / script["output"]
    gap = script.get("gap_s", 0.4)
    lines = script["lines"]
    CACHE.mkdir(parents=True, exist_ok=True)

    with ThreadPoolExecutor(2) as pool:  # Gradium allows 2 concurrent sessions
        wavs = list(pool.map(lambda l: tts(l["text"], script["voices"][l["speaker"]]), lines))

    pcm, placed, cursor = bytearray(), [], 0.6
    silence = lambda s: b"\0\0" * int(s * RATE)
    pcm += silence(cursor)
    for line, wav in zip(lines, wavs):
        pause = line.get("pause", 0)
        pcm += silence(pause)
        cursor += pause
        audio = frames(wav)
        length = len(audio) / 2 / RATE
        placed.append({"speaker": line["speaker"], "text": line["text"], "start_s": round(cursor, 2), "end_s": round(cursor + length, 2)})
        pcm += audio + silence(gap)
        cursor += length + gap
    pcm += silence(1.0)

    tmp = output.with_suffix(".tmp.wav")
    with wave.open(str(tmp), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(bytes(pcm))
    # Faint room tone under the voices, so the pauses don't sound like dead air.
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", str(tmp),
         "-f", "lavfi", "-i", f"anoisesrc=color=brown:amplitude=0.004:sample_rate={RATE}",
         "-filter_complex", "[1:a]lowpass=f=900[n];[0:a][n]amix=inputs=2:duration=first:normalize=0[a]",
         "-map", "[a]", "-ac", "1", "-c:a", "aac", "-b:a", "64k", str(output)],
        check=True,
    )
    tmp.unlink()

    stem = ROOT / script.get("transcript_dir", output.parent.relative_to(ROOT)) / output.stem
    Path(f"{stem}.transcript.json").write_text(json.dumps(placed, indent=2, ensure_ascii=False) + "\n")
    names = script.get("reonicSpeakers", {})
    reonic = {
        "meetingName": script.get("meetingName", output.stem),
        "segments": [{"timeSeconds": p["start_s"], "speaker": names.get(p["speaker"], p["speaker"]), "text": p["text"]} for p in placed],
    }
    Path(f"{stem}.reonic.json").write_text(json.dumps(reonic, indent=2, ensure_ascii=False) + "\n")
    if script.get("ts_module"):
        rows = ",\n".join(
            "  " + json.dumps({"t": p["start_s"], "end": p["end_s"], "speaker": p["speaker"].capitalize(), "text": p["text"]}, ensure_ascii=False)
            for p in placed
        )
        (ROOT / script["ts_module"]).write_text(
            f"// Generated by tools/tts_dialogue.py from {script_path}. Do not edit by hand.\n"
            'import type { Line } from "./demo";\n\n'
            f"export const lines: Line[] = [\n{rows},\n];\n\n"
            f"/** Length of the audio file in seconds. */\nexport const duration = {cursor + 1.0:.2f};\n"
        )
    print(f"wrote {output} · {len(placed)} lines · {cursor / 60:.1f} min")


if __name__ == "__main__":
    main(sys.argv[1])
