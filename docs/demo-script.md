# Demo script (5 minutes)

Draft. It follows the order Reonic asks for in the track brief: a visit happens, the checklist fills itself, gaps and conflicts get fixed, and we show how we know it works. Concept: [concept.md](./concept.md).

## Flow

| Time | Beat | What the audience sees |
|---|---|---|
| 0:00–0:30 | **Problem** | A consultant fills out a long checklist by hand after a visit; the €3,500 meter cabinet nobody noticed. |
| 0:30–1:00 | **1. A visit happens** | 20 s from the glasses recording: walking around the house, boiler room, meter cabinet, talking to the homeowner. |
| 1:00–1:45 | **2. The checklist fills itself** | Upload. Progress counter ("21 of 26 tasks done"). Fields fill with values and evidence chips; photo slots fill with stills taken from the video. |
| 1:45–2:30 | **3. Conflict** | The homeowner said the meter cabinet is new, the photo shows screw fuses on a wooden board. The field is marked `conflict`. Click evidence: the transcript quote and the video jumps to the timestamp. The planner resolves it. |
| 2:30–3:30 | **4. Flag + 3D** | Flag "meter cabinet likely needs replacement". Click: the camera flies through the 3D meter room and stops where it was filmed. Then the rooftop in 3D: the sloped areas planned for PV, the neighbouring roofs. |
| 3:30–4:00 | **5. Correction** | The planner changes a field or adds a missing photo; the dependent fields and flags update. |
| 4:00–4:45 | **6. How we know it works** | ClickHouse dashboard: accuracy per field across our test cases, edge cases we catch, where it still fails. |
| 4:45–5:00 | **Impact** | Fewer second visits, fewer surprises on installation day, time saved per visit. |

## Location

We have no access to a single-family house before the demo, so we shoot in the office building at the hackathon venue and map the checklist scenes onto it. First test footage: `data/videos/test1/`.

| Checklist scene | Where we shoot it |
|---|---|
| Roof / PV area | Rooftop terrace: the sloped glass roof structures are where the PV system goes (in test video 2 this is the spot where the "homeowner" says *pool*). Neighbouring roofs give shading and distance. |
| Meter cabinet / house connection | One room inside the building, staged as the meter room with AI-edited photos (see below). Test video 1 was just a fun walk-around; one room is enough. |
| 3D spaces | Rooftop terrace and the meter room. The atrium is optional eye candy. |

**What a real house would show but the venue can't:** an old meter cabinet, roof tiles, a boiler. We frame the venue as an existing building (the track is about surprises in existing homes, not new builds).

**Meter room = photos, AI-augmented.** The meter room is captured as **photos from several perspectives**, not video (Atlas takes images anyway; video only adds more perspectives). We edit those photos with Gemini to add an old meter cabinet (screw fuses, wooden board) and use the edited photos both as checklist photos and as input for the 3D model. So the cabinet is in the stills and in the 3D scene, and a click on the flag lands in front of it. The conversation about it happens in the video. We say in the pitch that this scene is staged.
- The cabinet must look identical and sit in the same spot in every edited photo, otherwise the 3D reconstruction breaks. Generate the cabinet once, then pass it as a reference image for every edit; few photos (3–6) from moderately different angles.
- Conflict + overlooked finding in one beat: the homeowner says the meter cabinet was renewed recently, the photos show screw fuses on a wooden board.

The checklist is built for homes, so some fields won't fit an office building (e.g. building type). Those should come out as `needs_human`, which is itself worth showing.

**Shooting notes from the test footage:**
- Use the original file from the camera app or glasses; WhatsApp compressed the test clips to 576×1024.
- Shoot the roof in daylight; the indoor corridors are dark and produce blurry frames.
- Glass roofs reflect, which is hard for 3D reconstruction. Include solid surroundings (terrace floor, walls, neighbouring roofs) in the scan.
- Both speakers must be clearly audible; the consultant asks the checklist questions and says measurements out loud.

## What the demo video must contain

We stage the recording on purpose so every beat has material:

- [ ] Rooftop: the homeowner points at the sloped roof areas where the PV system should go
- [ ] Rooftop: slow ~10 s look-around with spoken trigger ("scan roof") for the 3D model
- [ ] Meter room: 3–6 photos from different angles (AI-edited afterwards, see Location)
- [ ] **One conflict:** the homeowner says "the meter cabinet is new", the photos show an old one
- [ ] **One gap:** something never shown or said (e.g. no photo of the house connection box, no date of birth)
- [ ] **One easily overlooked finding:** old meter cabinet (screw fuses, wooden board) in the meter room photos
- [ ] A spoken measurement (ceiling height, distance to the neighbour) that becomes an evidence pin in 3D
- [ ] Customer wishes and timeline said out loud (filled from conversation only)

## Fallbacks

- Pre-process the demo visit before the pitch; keep a screen recording of the full flow.
- Keep pre-generated `.spz` scenes in case Atlas is slow or down.
