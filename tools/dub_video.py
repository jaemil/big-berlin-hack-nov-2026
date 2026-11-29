"""Replace a video's speech with a scripted, multi-voice Gradium TTS dialogue.

Usage: python tools/dub_video.py data/demo/roof-dialogue.json

The dialogue JSON lists lines with a start time, a speaker and text. Each line is
synthesized with the speaker's Gradium voice and placed at its start time (pushed
back if the previous line is still running). The original audio stays underneath
at `background_db` as room ambience. Also writes `<output>.transcript.json` with
the real start/end of every line, which doubles as ground truth for tests.

Needs GRADIUM_API_KEY (from .env) and ffmpeg on PATH.
"""

import json
import os
import subprocess
import sys
import tempfile
import urllib.request
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TTS_URL = "https://api.gradium.ai/api/speech/tts"
GAP_S = 0.25


def load_env() -> None:
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text().splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                key, value = line.split("=", 1)
                os.environ.setdefault(key.strip(), value.strip())


def tts(text: str, voice_id: str, out: Path) -> float:
    body = json.dumps(
        {"text": text, "voice_id": voice_id, "output_format": "wav", "only_audio": True}
    ).encode()
    req = urllib.request.Request(
        TTS_URL,
        data=body,
        headers={"x-api-key": os.environ["GRADIUM_API_KEY"], "Content-Type": "application/json"},
    )
    raw = out.with_suffix(".raw.wav")
    with urllib.request.urlopen(req, timeout=120) as resp:
        raw.write_bytes(resp.read())
    # Trim leading and trailing silence so lines can sit close together.
    trim = "silenceremove=start_periods=1:start_threshold=-45dB"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", str(raw), "-af", f"{trim},areverse,{trim},areverse", str(out)],
        check=True,
    )
    with wave.open(str(out)) as w:
        frames = len(w.readframes(1 << 30)) // (w.getsampwidth() * w.getnchannels())
        return frames / w.getframerate()


def video_duration(path: Path) -> float:
    probe = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(path)], capture_output=True, text=True)
    for line in probe.stderr.splitlines():
        if "Duration:" in line:
            h, m, s = line.split("Duration:")[1].split(",")[0].strip().split(":")
            return int(h) * 3600 + int(m) * 60 + float(s)
    raise RuntimeError(f"no duration for {path}")


def main(script_path: str) -> None:
    load_env()
    script = json.loads(Path(script_path).read_text())
    video = ROOT / script["video"]
    output = ROOT / script["output"]
    duration = video_duration(video)

    with tempfile.TemporaryDirectory() as tmp:
        placed, cursor = [], 0.0
        for i, line in enumerate(script["lines"]):
            wav = Path(tmp) / f"line{i:02d}.wav"
            length = tts(line["text"], script["voices"][line["speaker"]], wav)
            start = max(line["t"], cursor)
            cursor = start + length + GAP_S
            placed.append({**line, "start_s": round(start, 2), "end_s": round(start + length, 2), "wav": wav})
            shift = f" (wanted {line['t']:.1f})" if start > line["t"] + 0.05 else ""
            print(f"{start:5.1f}-{start + length:5.1f}s{shift}  {line['speaker']:<10} {line['text']}")

        if cursor - GAP_S > duration:
            print(f"warning: dialogue ends at {cursor - GAP_S:.1f}s, video is {duration:.1f}s")

        inputs = ["-i", str(video)]
        filters = [f"[0:a]volume={script.get('background_db', -20)}dB[bg]"]
        for i, p in enumerate(placed, start=1):
            inputs += ["-i", str(p["wav"])]
            ms = int(p["start_s"] * 1000)
            filters.append(f"[{i}:a]aresample=48000,adelay={ms}|{ms}[l{i}]")
        mix = "".join(f"[l{i}]" for i in range(1, len(placed) + 1))
        filters.append(f"[bg]{mix}amix=inputs={len(placed) + 1}:duration=first:normalize=0[a]")

        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", *inputs, "-filter_complex", ";".join(filters),
             "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", str(output)],
            check=True,
        )

    transcript = [{k: v for k, v in p.items() if k != "wav" and k != "t"} for p in placed]
    output.with_suffix(".transcript.json").write_text(json.dumps(transcript, indent=2) + "\n")
    print(f"wrote {output.relative_to(ROOT)}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "data/demo/roof-dialogue.json")
