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
- **Share** (button in the project header): copies a customer link to `/share/lindenstrasse-24`, a page without the app chrome showing the room today and with the heat pump, plus the items the customer still needs to send. Customers enter an SMS code from Vonage Verify before the link opens. `?result=0` hides the 3D result; `ask` lists the requested flag ids (`ask=0` hides the requests).
- **Site visit agent** (`/agent`): upload videos, audio, transcripts or photos (or use the demo recording) and watch the real pipeline (Gradium, Gemini, ClickHouse) build the project. An uploaded walkthrough video also becomes an Echo 3 capture bundle. With `CAPTURE_AUTO_SUBMIT=1` it goes to SpAItial right away, at most `CAPTURE_SUBMIT_LIMIT` worlds in total. The card shows the live status. Echo 3 takes about 30 minutes, so the card links to the finished room in Lindenstraße 24.

Every `/api/*` call needs a session. The demo account on `/login` is enough. Only `/api/health` (container health check) and `/api/captures/<id>/bundle.zip` (downloaded by SpAItial) stay open. The FastAPI backend calls `/api/captures` with `INTERNAL_API_TOKEN` in `x-internal-token`.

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

## Walking in a scan

The 3D viewer is walk-only: drag to look, WASD or the arrow keys to move. There is no flying.

When a world has a collision mesh, walking is physical. Your feet stay on the floor, stairs up to 45 cm per step are climbed, walls and furniture stop you, and you cannot walk off a drop higher than 1 m or beyond the scanned floor. The camera sits 1.6 m above the floor. Without a collision mesh the viewer moves at a fixed height and passes through everything.

`world:import --request-id` stores the collision mesh automatically when SpAItial already has the world's simplified mesh export. For a world that is already installed, add it afterwards:

```sh
npm run world:collision -- --world stairwell --request-id req_…
npm run world:collision -- --world active --ply "/path/to/mesh_simplified.ply"
```

`--world` is the manifest name in `public/worlds/` (default `active`). The mesh export has to exist first: start it in the SpAItial viewer's export menu or through the API, and wait until it is ready. The command writes `collision.bin` next to the world's splat and adds `collision` to its manifest; commit both.

The mesh comes from the scan, so people and clutter that were in the room during capture block the way too. The walking logic lives in [lib/walk.mjs](lib/walk.mjs) and has no rendering dependency.

## Video capture bundles

The app can turn a walkthrough video into a SpAItial Echo 3 capture bundle without the capture app. There is no page for it; the site visit agent's backend pipeline posts walkthrough videos to it, and the endpoints can be called directly.

- `POST /api/captures?title=…&focal=27` with the video as the request body starts a job. `ffmpeg` extracts frames, the sharpest of roughly every fifth of a second is kept, and the blurriest are dropped. The frames are packed into a bundle (`images/`, `cameras/per_frame_intrinsics.json`) under `.captures/`, which is not committed.
- `GET /api/captures` lists jobs, `GET /api/captures/<id>` returns one, and `GET /api/captures/<id>/bundle.zip` downloads its bundle.
- `POST /api/captures/<id>/submit` starts the Echo 3 job (900 credits plus 1 per frame). The job then tracks the request ID for `world:import`.

Requirements:

- `ffmpeg` on the server (`brew install ffmpeg`), or `FFMPEG_PATH` pointing at a binary.
- `SPAITIAL_API_KEY` and `PUBLIC_BASE_URL` in `.env.local` for submitting. SpAItial downloads the bundle from `PUBLIC_BASE_URL/api/captures/<id>/bundle.zip`, so this must be a public `https://` address of this app: a deployment, or a tunnel to `npm run dev` such as `cloudflared tunnel --url http://localhost:3000`. Anyone with that address can reach the whole app while the tunnel is open.

Videos carry no camera calibration, so the focal length is estimated from the 35 mm equivalent passed as `focal` (27 mm suits a phone main camera at 1x) and no camera poses are supplied. Expect lower quality than a capture from the SpAItial app.

## Testing

Run `npm run typecheck`, `node --test scripts/*.test.mjs lib/*.test.mjs`, and `npm run build`. The bundle test needs `ffmpeg` and is skipped without it. The importer test uses controlled API responses and a temporary asset directory.

## Known limitations

The 3D view helps planners discuss placement. Installation dimensions still need on-site measurements.
