# Concept

Working document for the team. It records what we decided in the concept session on 28 Nov 2026 and what is still open. The demo flow is in [demo-script.md](./demo-script.md).

## 1. One-liner

The consultant records the site visit with Meta AI glasses or a phone. We turn that one recording into a filled Reonic checklist, with evidence for every answer, flags for gaps and conflicts, and a **walkable 3D model of the rooms that matter**. The planner can look around those rooms instead of driving out for a second visit.

## 2. Problem

From the Reonic track brief ([`data/track-media/ad07e4f51869.md`](../data/track-media/ad07e4f51869.md)):

- Before an installer can plan PV, a battery or a heat pump, a consultant visits the home, takes photos, talks to the homeowner and later fills out a checklist by hand.
- That is slow, and expensive details slip through: an outdated meter cabinet, an asbestos roof, a photo nobody took.
- They surface later as a second visit or a surprise on installation day. Installer capacity, not demand, is the bottleneck of the energy transition.

Example costs from the provided transcripts: meter cabinet replacement ~€3,500, a lower special hot water tank because the boiler room is only 2.02 m high +€715.

## 3. Users

| Persona | Role in our product |
|---|---|
| **Consultant** (on site) | Records the visit, looks at everything, talks to the homeowner. Uploads the recording afterwards. Gets told what is still missing. |
| **Planner** (office) | Reviews the filled checklist, checks evidence, resolves conflicts, corrects fields. Looks around the key rooms in 3D instead of asking for more photos or a second visit. |
| Homeowner | Not a user in the MVP. Later: receives requests for missing photos, could see a 3D preview of the installed system. |

The judging criterion "user fit" names both consultant and planner. The 3D model is aimed at the planner.

## 4. User flow

1. **Visit.** The consultant wears Meta glasses (or holds a phone) and records the whole visit: walking around the house, the boiler room, the meter cabinet, the garden, and the conversation. In the key spaces they look around slowly for ~10 seconds and say "scan boiler room" (see §6).
2. **Upload.** After the visit, the clips (plus any extra photos) are uploaded. Processing runs post-visit; live hints are an optional add-on.
3. **Checklist fills itself.** Every field gets a value, a status, evidence and a confidence. Photo slots are filled with stills extracted from the video.
4. **Review.** The planner sees flags (missing, conflict, needs human, overlooked risks). Clicking any evidence jumps to the transcript quote, plays the video at that timestamp, shows the still, or flies the 3D camera to the spot where it was seen.
5. **Correct.** The planner changes a field or adds a photo. Only the affected fields and conflict checks are recomputed; the human correction becomes the strongest evidence.

## 5. Capture

**Decided**
- **Main input: one recording of the whole visit** (video with audio), from Meta glasses or a phone. Both must work. Extra photos are allowed on top.
- Internally every input is normalized to **images + transcript segments on one timeline**. The provided Reonic data (unsorted photos + transcript JSON) runs through the same pipeline, which covers the jury's minimum goal.
- A visit may consist of several clips (the glasses record max. 3 minutes per clip). For the demo we record one short, staged video where everything relevant is said and shown.

**Getting video off the Meta glasses** (research, Nov 2026)
- Easiest path, no SDK: set the clip length to 3 min in the Meta AI app, record on the glasses (1080p/3K), import to the Meta AI app, save to the camera roll, upload through our web page.
- The Meta Wearables Device Access Toolkit (v1.0, iOS + Android) allows live camera streaming (max. 720p, heavily compressed) with in-stream audio (beta). Only needed for a live mode. On iOS it likely needs a paid Apple developer account; Android is the lower-risk option. Sources: [DAT docs](https://wearables.developer.meta.com/docs/develop/dat), [iOS repo](https://github.com/facebook/meta-wearables-dat-iOS).

## 6. Pipeline

Separate steps instead of one giant prompt (this is what the jury scores as "technical depth").

```mermaid
flowchart LR
  A[Clips + photos + optional transcript] --> B[1 Ingest<br/>ffmpeg: audio, frames]
  B --> C[2 Transcribe<br/>Gradium STT]
  C --> D[2b Speaker attribution<br/>Gemini]
  B --> E[3 Scene segmentation<br/>Gemini: rooms over time]
  D --> F[4 Fact extraction<br/>facts with provenance]
  E --> F
  E --> G[5 Photo slots<br/>best stills + quality check]
  F --> H[6 Resolution<br/>per-field rules, conflicts]
  G --> H
  H --> I[7 Flags<br/>gaps, conflicts, risks]
  E --> J[8 3D<br/>frames per space -> World Labs Atlas]
  H --> K[(ClickHouse)]
  I --> K
  J --> K
```

| # | Step | How |
|---|---|---|
| 1 | **Ingest** | ffmpeg splits audio and samples frames; clips are ordered by capture time into one timeline. |
| 2 | **Transcribe** | Gradium speech-to-text (batch, segment timestamps, EN/DE, keyword boosting for terms like "meter cabinet", "R290"). |
| 2b | **Speaker attribution** | Gradium has no diarization, so Gemini labels each segment as consultant or homeowner (content + video context; the wearer's voice is loudest). Who speaks matters: consultant suggestions are not customer wishes, and the consultant often corrects the homeowner. |
| 3 | **Scene segmentation** | Gemini splits the video into spaces (exterior, garden, boiler room, meter cabinet, …) with time ranges, and detects spoken scan triggers. |
| 4 | **Fact extraction** | Every statement or observation becomes a fact with provenance: speaker, timestamp, kind (estimate / measurement / document / seen in video), and object (this house vs. something else, e.g. a neighbour's system or a reference video). |
| 5 | **Photo slots** | The agent picks the best timestamps per image slot (18 slots in the example checklist), extracts full-resolution stills, and runs a quality check (blur, reflections, finger in frame, angle). No usable frame means the slot is `missing`. |
| 6 | **Resolution** | Per field, a rule decides which fact wins: human correction > measurement/document > estimate; photo > statement; consultant > homeowner; later > earlier. Disagreement that the rules cannot settle becomes `conflict`; options that don't fit become `needs_human`. |
| 7 | **Flags** | Rules + LLM: missing info and photos, conflicts, and easily overlooked risks (old meter cabinet, asbestos roof, low ceiling, distance to neighbour, existing PV). Gap detection must not rely on `required` alone (see checklist analysis). |
| 8 | **3D** (parallel) | Select 8–16 sharp, overlapping frames per space, send them to World Labs Atlas, attach evidence to the returned camera poses (see §7). |

**Statuses per field and per photo slot:** `filled`, `missing`, `conflict`, `needs_human`, `not_applicable`.

**Checklist handling:** read any Reonic checklist generically via [`checklist.types.ts`](../data/reonic/checklist.types.ts), optimized for the example checklist. Hidden dependencies that the example checklist doesn't encode as conditions (e.g. no solar thermal photo without solar thermal) live in a small rules file for the example.

**Corrections:** a planner edit or added photo re-runs only resolution (6) and flags (7) for the affected fields.

**Models:** Gemini for everything visual and for understanding (steps 2b–7). Gradium for speech. Claude and Codex are our coding tools, not part of the product.

Background on fields, sources and traps: [checklist-analysis.md](./checklist-analysis.md), [transcript-analysis.md](./transcript-analysis.md) (German).

## 7. 3D: the demo "slap" feature

This is what should make the demo stand out. It is not required by the track, so the checklist pipeline still has to work end to end without it.

**Spaces** (based on what the example photos show). We aim to show all of them:

| Space | Why the planner wants to look around |
|---|---|
| House walk-around (exterior, roof from below) | Facade, roof shape and obstacles, where scaffolding can stand |
| Garden / heat pump outdoor location | Space, distance to neighbours (noise), ground |
| Boiler room | Space for tank and indoor unit, ceiling height, pipe routes, access |
| Meter cabinet area | Cabinet condition, free space, cable routes |

Roof details (tiles, asbestos) stay as close-up photos: from the ground the roof is only visible at an angle and the model would invent the rest.

**Capture:** in each space the consultant looks around slowly for ~10 s and says "scan <space>". Fallback: Gemini picks suitable segments from the normal walkthrough automatically.

**Generation:** World Labs **Atlas** ([docs](https://docs.atlas.worldlabs.ai)), not Marble (Marble is being discontinued and accepts no new accounts).
- Images → posed images (camera poses + depth) from 1–64 images.
- Posed images → Gaussian splat (`.spz`): draft ~30 s / $0.50, refined 15–30 min / $5.
- Atlas does not take video directly; we extract the frames ourselves ([guide](https://docs.atlas.worldlabs.ai/using-video-footage)).

**Viewer:** Spark.js (`@sparkjsdev/spark`) on three.js in the planner dashboard. We copy `.spz` files to our own storage to avoid cross-origin issues.

**Linking 3D to the checklist:**
- Clicking evidence or a flag flies the camera to the pose of the frame it came from ("click *meter cabinet needs replacement*, and you are standing in front of it").
- Pins in the scene for flags (e.g. meter cabinet 🔴, 60 cm doorway 🟠), placed at camera poses rather than exactly on objects.

**Honesty:** Atlas does not guarantee real-world dimensions and fills unseen areas. The UI labels the model as *spatial impression, not to scale*. Measurements (2.02 m ceiling, 3.60 m to the neighbour) come from the conversation and photos and are shown as evidence pins in the room.

**Nice to have, not a priority:** place a simple heat pump / tank model at the planned spot to show the homeowner what the installation will look like.

## 8. Planner UI

- Checklist view by block and segment, each field with value, status, confidence and evidence chips.
- Flag list at the top, sorted by severity.
- Evidence panel: transcript quote with speaker, video player at the timestamp, still image.
- 3D tab per space with pins; evidence clicks switch to it and fly the camera.
- Inline correction of fields and photo slots.
- Progress number, e.g. "21 of 26 automatable required tasks done" (the example checklist has 33 required tasks, 7 are signatures).

## 9. Tech stack and data

| Part | Choice |
|---|---|
| Frontend | Next.js (TypeScript): planner dashboard, upload page |
| Backend | Python (FastAPI): ffmpeg, Gemini, Gradium, Atlas |
| 3D viewer | Spark.js + three.js |
| Database | ClickHouse (only database) |
| Media | Files on disk / object storage; the database stores paths |
| Consultant app | Mobile web page or native app: **open** (§13) |
| Hosting | Local for the demo; deploy only if time allows |

**Data model: append-only in ClickHouse.** ClickHouse is built for inserts and analytics, not for updating rows in place. So we never update: every new value, including a planner correction, is a new row (field, value, status, source, evidence, confidence, timestamp). The current checklist is the newest row per field (`argMax` / `ReplacingMergeTree`). This gives us one database, a full history of what the AI proposed and what the planner changed, and the data for the evaluation dashboard.

Main tables: `visits`, `media` (clips, frames, stills, splats), `transcript_segments`, `facts`, `field_values` (append-only), `flags`, `eval_runs`.

## 10. Partner tech

The hackathon asks us to use at least 4 partners.

| Partner | Use |
|---|---|
| **Google DeepMind (Gemini)** | Core multimodal model: speaker attribution, scene segmentation, fact extraction, photo slot selection, quality check, flags; also image generation for test cases |
| **Gradium** | Speech-to-text for the visit audio; text-to-speech to turn the Reonic transcripts into two-voice audio test cases ([docs](https://docs.gradium.ai)) |
| **ClickHouse** | The database: append-only field values, facts, evidence, eval results and the eval dashboard |
| **Vonage** | Verify v2: the customer share link (3D model of their home) only opens after an SMS code ([lib/share-verify.ts](../lib/share-verify.ts)) |
| **Aikido** | Security scan of the repo (we handle customer data and recordings) |

World Labs Atlas is used for 3D but is not on the Reonic partner list. Gradium's free tier is small (~2.8 h STT or ~27 min TTS per month): ask at the Gradium booth for hackathon credits.

## 11. Testing

"How you know it works" is part of the judged demo.

- **Reonic transcripts (3):** expected field values come from our transcript analysis ([transcript-analysis-detailed.md](./transcript-analysis-detailed.md)).
- **Audio versions:** the same transcripts voiced with Gradium TTS (one request per line with its own voice, joined in order), to test the speech path.
- **Synthetic visits (2–3):** generated images + transcript + expected checklist, decided in advance. Must include the asbestos roof and the old meter cabinet.
- **Our own videos:** recorded walkthroughs, phone and glasses.
- **Metric:** accuracy per field, split by expected status (`filled`, `conflict`, `missing`, …), stored in ClickHouse and shown in a dashboard. We also list where it still fails.

## 12. Scope

| Priority | What |
|---|---|
| **Must** | Video/photos + transcript in, filled checklist out; evidence per answer (transcript quote, video timestamp, still); photo slots from video; flags for missing / conflict / overlooked; planner correction with partial recompute; test cases + accuracy numbers |
| **Must (demo differentiator)** | 3D spaces via Atlas with fly-to-evidence and flag pins |
| **Should** | Photo quality check; generic checklist support; both glasses and phone footage |
| **Nice** | Live hints during the visit (Gradium streaming STT / Gradbot); asking the homeowner for missing items; heat pump preview in 3D for the homeowner; deployment |

## 13. Open decisions

- **Consultant app:** mobile web page vs. native app. A native app is only needed for live streaming from the glasses.
- **Project name.**
- **Team roles** across pipeline, frontend, and capture / 3D / tests.
- **Live mode:** whether we attempt it at all.
- **Business numbers:** ask the Reonic experts on site how long filling out a checklist takes today and how often a second visit is needed. Until then, argue with the costs found in the transcripts (§2).

## 14. Risks

| Risk | Mitigation |
|---|---|
| Frames from the glasses (wide angle, head motion) are not good enough for Atlas | Test with our own videos early; deliberate slow scans; phone as fallback; keep a pre-generated 3D scene for the demo |
| Atlas output looks wrong or invents too much | Label as impression; show the best spaces; refined generation for demo spaces |
| Speaker attribution errors flip consultant and homeowner | Test on the Reonic transcripts where speakers are known |
| Pipeline latency in the live demo | Run the demo visit ahead of time, keep a recording as fallback |
| Gradium free-tier limits | Ask for credits; cache transcriptions |
