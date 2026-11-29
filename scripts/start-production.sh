#!/bin/bash
set -eu

cd /app/backend
.venv/bin/python -m app.cli seed
.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 &
backend=$!

cd /app
node server.js &
frontend=$!

stop() {
    kill "$backend" "$frontend" 2>/dev/null || true
    wait "$backend" "$frontend" 2>/dev/null || true
}
trap stop EXIT
trap 'exit 143' TERM
trap 'exit 130' INT

wait -n "$backend" "$frontend"
