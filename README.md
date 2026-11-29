# Plenum · Site Visit Copilot

**Walk the house once. Revisit it from your desk.**

A consultant records a walkthrough on a phone or Meta AI glasses. Plenum turns the conversation and photos into a Reonic checklist. Back at the office, the planner can jump to the moment behind an answer, see which photos are missing, and explore the proposed heat pump location in 3D.

**[Open the Plenum demo](https://plenum.ferdi-p.dev)**

Click **Continue with demo account** to get started.

Big Berlin Hack 2026 · Reonic track · [Temporary YouTube video — 3D Gaussian Splatting][demo-video]

[demo-video]: https://www.youtube.com/watch?v=T_kXY43VZnk

## How it works

```mermaid
flowchart TD
    visit["Site walkthrough"] --> media["FFmpeg · extract audio and stills"]
    media -->|Audio| speech["Gradium · transcribe the conversation"]
    media -->|Stills| evidence["Gemini · match evidence to checklist fields"]
    speech -->|Timestamped quotes| evidence
    evidence --> checklist["Resolve answers and flag gaps or conflicts"]
    visit -. 3D .-> room["SpAItial Echo 3 · reconstruct the room"]
    checklist --> review["Planner reviews the visit in Next.js"]
    room -->|PlayCanvas viewer| review
```

The FastAPI backend stores suggestions, evidence links and planner corrections in ClickHouse. A correction stays in effect if the visit is processed again. For 3D, the demo opens a prepared room scan. A new walkthrough can be submitted to Echo 3 and imported when ready.

### One answer you can trace

At **18:04** in Reonic’s third sample visit, the consultant measures **3.60 m** from the proposed outdoor unit to the neighbour’s kitchen window. That puts the answer in the checklist’s **< 5 m** band. The timestamp lets the planner hear exactly what was measured. [Sample transcript](data/reonic/transcript-3.json) · [Checklist template](data/reonic/checklist.example.en.json)

Reonic supplied the checklist template and its TypeScript types, three timestamped sample conversations, and 48 AI-generated example photos. The fictional examples are for this hackathon only. [Reonic files](data/reonic/) · [Example photos](data/hackathon-images/)

## Docs

- [Concept](docs/concept.md): users, flow, pipeline, 3D, data model, scope, open decisions
- [Demo script](docs/demo-script.md): the 5-minute demo and what the demo video must contain
- Analyses (German): [checklist](docs/checklist-analysis.md), [checklist in plain words](docs/checklist-plain.md), [transcripts](docs/transcript-analysis.md), plus detailed versions for agents and tests
- Track data: [data/reonic](data/reonic/), [track brief](data/track-media/ad07e4f51869.md)

## Running the demo

Run `npm ci` and `npm run dev`, then open `/projects`.

- **Projects** (`/projects`): all customer projects with stage, checklist progress and open flags. Only Lindenstraße 24 has full review data; the others are overview examples.
- **Project** (`/projects/lindenstrasse-24`): a heat pump project with tabs for Rooms, Checklist, Recording and Proposal. `?view=checklist` opens a tab directly.
  - Rooms: the technical room is the imported 3D world. **Show result** places the planned heat pump (indoor unit + hot-water cylinder) in the corner the homeowner points at in the video and flies the camera there.
  - Checklist: the Reonic checklist scoped to the heat pump (PV sections are listed as out of scope), with flags, evidence chips and corrections.
  - Recording: the demo video with transcript. The line where the heat pump spot is mentioned carries a "Heat pump detected" chip that opens the 3D result.
- **Share** (button in the project header): copies a customer link to `/share/lindenstrasse-24`, a page without the app chrome showing the room today and with the heat pump, plus the items the customer still needs to send. `?result=0` hides the 3D result; `ask` lists the requested flag ids (`ask=0` hides the requests).
- **Site visit agent** (`/agent`): upload videos, audio, transcripts or photos (or use the demo recording) and follow the backend as it transcribes the visit, selects evidence and fills the checklist.
- **Capture** (`/record`) and **Video to 3D** (`/upload`).

The scripted story (rooms, clips, transcript, AI suggestions, flags, the heat pump placement) lives in [lib/demo.ts](lib/demo.ts). The placement is in world coordinates of the `1e154f07…` world; another world needs new coordinates. Models are in `public/models/` (CC BY, see [CREDITS](public/models/CREDITS.md)).

## Running the backend

FastAPI + ClickHouse Cloud in [backend/](backend/). Put the `CLICKHOUSE_*` values from `.env.example` into `.env`, then:

```sh
cd backend
uv sync
uv run python -m app.cli seed            # create tables, insert the scripted demo visit
uv run uvicorn app.main:app --reload     # http://localhost:8000/docs
uv run pytest -q                         # runs against a throwaway database, dropped afterwards
```

With the backend on port 8000, `npm run dev` proxies `/api/*` to it (`BACKEND_URL`), and the project page loads checklist statuses from ClickHouse and saves corrections there. Without the backend, the workspace falls back to the scripted local data.

All tables are append-only ([schema.sql](backend/app/schema.sql)). A human correction always outranks AI suggestions, including later reruns, and keeps the full history. Pipeline stages that aren't connected yet report `skipped`.

## Importing a world

```sh
npm run world:import -- --zip "/path/to/Modern office meeting and workspace.zip"
npm run world:import -- --request-id req_…
```

The API command reads `SPAITIAL_API_KEY` from the importing process. Use a rotated key with world read access. It reads a completed SOG world, polls its existing floorplan export, and downloads the cleaned image paired with `floorplan.image.pixel_from_world_xz`. Reads and downloads incur zero generation credits. Rotate previously shared API and webhook credentials in the [Developer Portal](https://developers.spaitial.ai/).

The ZIP command recognizes the bundled office by its SOG and floorplan hashes. Other SOG archives require matching SpAItial floorplan metadata in `floorplan.json`. A thumbnail is optional for subsequent worlds. Without one, the floorplan serves as the preview. Both commands validate the decoded assets and affine transform, install an immutable asset directory under `public/worlds/`, then atomically switch `active.json`. Run imports before starting or redeploying a production server so Next.js discovers the new public files.

The office calibration records three image/mesh correspondences and a fourth check in [office-calibration.json](scripts/office-calibration.json). Mesh vertices use `(x, -y, -z)` in the upright viewer. Frame 51 uses the inverse world-to-camera translation and the third rotation row as its viewing direction, with roll leveled. The held-out round object projects within 10 pixels of its center in the 1024 × 1024 floorplan.

## Uploading a video

Open **Upload video** in the sidebar to turn a walkthrough video into a SpAItial Echo 3 world without the capture app.

1. The video uploads to this server. `ffmpeg` extracts frames, the sharpest of roughly every fifth of a second is kept, and the blurriest are dropped.
2. The frames are packed into a capture bundle (`images/`, `cameras/per_frame_intrinsics.json`) under `.captures/`, which is not committed. You can download the bundle from the page.
3. **Send to SpAItial** starts the Echo 3 job after you confirm the credit estimate (900 plus 1 per frame). The page then tracks the request and shows the `world:import` command once the world is ready.

Requirements:

- `ffmpeg` on the server (`brew install ffmpeg`), or `FFMPEG_PATH` pointing at a binary.
- `SPAITIAL_API_KEY` and `PUBLIC_BASE_URL` in `.env.local` for sending. SpAItial downloads the bundle from `PUBLIC_BASE_URL/api/captures/<id>/bundle.zip`, so this must be a public `https://` address of this app: a deployment, or a tunnel to `npm run dev` such as `cloudflared tunnel --url http://localhost:3000`. Anyone with that address can reach the whole app while the tunnel is open.

Videos carry no camera calibration, so the focal length is estimated from the 35 mm equivalent you enter (27 mm suits a phone main camera at 1x) and no camera poses are supplied. Expect lower quality than a capture from the SpAItial app.

## Testing

Run `npm run typecheck`, `node --test scripts/import-world.test.mjs lib/*.test.mjs`, and `npm run build`. The bundle test needs `ffmpeg` and is skipped without it. The importer test uses controlled API responses and a temporary asset directory.

## Known limitations

The 3D view helps planners discuss placement. Installation dimensions still need on-site measurements.
