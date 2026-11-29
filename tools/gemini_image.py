"""Generate or edit an image with a Gemini image model.

Usage:
  python tools/gemini_image.py OUT.png "prompt" [INPUT_IMAGE ...] [--model MODEL] [--aspect 9:16]

Input images are sent in order before the prompt (e.g. a reference object, then
the photo to edit). Needs GEMINI_API_KEY (from .env).
"""

import argparse
import base64
import json
import mimetypes
import os
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
API = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"


def load_env() -> None:
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text().splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                key, value = line.split("=", 1)
                os.environ.setdefault(key.strip(), value.strip())


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("out")
    p.add_argument("prompt")
    p.add_argument("images", nargs="*")
    p.add_argument("--model", default="gemini-3-pro-image")
    p.add_argument("--aspect", default=None, help="e.g. 9:16, 1:1")
    args = p.parse_args()
    load_env()

    parts = []
    for img in args.images:
        mime = mimetypes.guess_type(img)[0] or "image/png"
        parts.append({"inline_data": {"mime_type": mime, "data": base64.b64encode(Path(img).read_bytes()).decode()}})
    parts.append({"text": args.prompt})

    config = {"responseModalities": ["IMAGE"]}
    if args.aspect:
        config["imageConfig"] = {"aspectRatio": args.aspect}
    body = json.dumps({"contents": [{"parts": parts}], "generationConfig": config}).encode()
    req = urllib.request.Request(
        API.format(model=args.model),
        data=body,
        headers={"x-goog-api-key": os.environ["GEMINI_API_KEY"], "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=300) as resp:
        data = json.load(resp)

    for cand in data.get("candidates", []):
        for part in cand.get("content", {}).get("parts", []):
            blob = part.get("inline_data") or part.get("inlineData")
            if blob:
                Path(args.out).write_bytes(base64.b64decode(blob["data"]))
                print(f"wrote {args.out}")
                return
    raise SystemExit(f"no image returned: {json.dumps(data)[:800]}")


if __name__ == "__main__":
    main()
