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
| Meter cabinet / house connection | Fully AI-generated basement utility room (see below). The venue has no room that passes as a home's meter room; test video 1 was just a fun walk-around. |
| 3D spaces | Rooftop terrace and the meter room. The atrium is optional eye candy. |

**What a real house would show but the venue can't:** an old meter cabinet, roof tiles, a boiler. We frame the venue as an existing building (the track is about surprises in existing homes, not new builds).

**Meter room = fully AI-generated photos.** Editing a cabinet into the venue's rooms did not work: they are open-plan construction halls, and a meter cabinet on a hall wall makes no sense. So the meter room is a 1970s single-family house basement (old meter cabinet, house connection box, water meter, oil boiler, washing machine), generated with Gemini as a set of phone-style photos. We use them both as checklist photos and as input for the 3D model, so a click on the flag lands in front of the cabinet. The conversation about it happens in the roof video. We say in the pitch that this scene is generated.
- Generate one master photo from the doorway first, then every other view with the master as reference, so all objects stay identical.
- Describe what is in frame (e.g. "the left wall head-on, cabinet only at the right edge"), not just where the camera stands; otherwise Gemini returns near-copies of the master, which is useless for 3D.
- Current set in `data/videos/test1/meter-room-ai/`: doorway master, left wall, right wall, back toward the door, close-ups of the cabinet and the house connection box.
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
- [x] Meter room: AI-generated photos from different angles (see Location)
- [ ] **One conflict:** the homeowner says "the meter cabinet is new", the photos show an old one
- [ ] **One gap:** something never shown or said (e.g. no photo of the house connection box, no date of birth)
- [ ] **One easily overlooked finding:** old meter cabinet (screw fuses, wooden board) in the meter room photos
- [ ] A spoken measurement (ceiling height, distance to the neighbour) that becomes an evidence pin in 3D
- [ ] Customer wishes and timeline said out loud (filled from conversation only)

## Fallbacks

- Pre-process the demo visit before the pitch; keep a screen recording of the full flow.
- Keep pre-generated `.spz` scenes in case Atlas is slow or down.
