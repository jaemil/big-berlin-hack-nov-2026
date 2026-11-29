"""Generate a short video (with audio) from a prompt and optional start images.

Usage:
  python tools/gemini_video.py OUT.mp4 "prompt" [INPUT_IMAGE ...] [--model gemini-omni-1.2-flash]

Uses Gemini Omni via the Interactions API (Omni does not support generateContent;
Veo is not enabled for our key). Input images are sent before the prompt, e.g. the
photo the video should start from. Output is about 6 s, 720x1280, 24 fps, with AAC
audio. Needs GEMINI_API_KEY (from .env).
"""

import argparse
import base64
import json
import mimetypes
import os
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
API = "https://generativelanguage.googleapis.com/v1beta/interactions"


def load_env() -> None:
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text().splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                key, value = line.split("=", 1)
                os.environ.setdefault(key.strip(), value.strip())


def find_videos(obj):
    if isinstance(obj, dict):
        if obj.get("type") == "video" and isinstance(obj.get("data"), str):
            yield obj
        for value in obj.values():
            yield from find_videos(value)
    elif isinstance(obj, list):
        for value in obj:
            yield from find_videos(value)


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("out")
    p.add_argument("prompt")
    p.add_argument("images", nargs="*")
    p.add_argument("--model", default="gemini-omni-1.2-flash")
    args = p.parse_args()
    load_env()

    inputs = []
    for img in args.images:
        mime = mimetypes.guess_type(img)[0] or "image/png"
        inputs.append({"type": "image", "mime_type": mime, "data": base64.b64encode(Path(img).read_bytes()).decode()})
    inputs.append({"type": "text", "text": args.prompt})

    body = json.dumps({"model": args.model, "input": inputs, "response_modalities": ["video"]}).encode()
    req = urllib.request.Request(
        API,
        data=body,
        headers={"x-goog-api-key": os.environ["GEMINI_API_KEY"], "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=600) as resp:
        data = json.load(resp)

    video = next(find_videos(data), None)
    if video is None:
        raise SystemExit(f"no video returned: status={data.get('status')} usage={data.get('usage')}")
    Path(args.out).write_bytes(base64.b64decode(video["data"]))
    print(f"wrote {args.out} ({data.get('usage', {}).get('total_output_tokens')} output tokens)")


if __name__ == "__main__":
    main()
