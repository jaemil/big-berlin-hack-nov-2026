# Demo script (5 minutes)

Draft. It follows the order Reonic asks for in the track brief: a visit happens, the checklist fills itself, gaps and conflicts get fixed, and we show how we know it works. Concept: [concept.md](./concept.md).

## Flow

| Time | Beat | What the audience sees |
|---|---|---|
| 0:00–0:30 | **Problem** | A consultant fills out a long checklist by hand after a visit; the €3,500 meter cabinet nobody noticed. |
| 0:30–1:00 | **1. A visit happens** | 20 s from the glasses recording: walking around the house, boiler room, meter cabinet, talking to the homeowner. |
| 1:00–1:45 | **2. The checklist fills itself** | Upload. Progress counter ("21 of 26 tasks done"). Fields fill with values and evidence chips; photo slots fill with stills taken from the video. |
| 1:45–2:30 | **3. Conflict** | The homeowner said "instantaneous water heater", the video shows a hot water tank. The field is marked `conflict`. Click evidence: the transcript quote and the video jumps to the timestamp. The planner resolves it. |
| 2:30–3:30 | **4. Flag + 3D** | Flag "meter cabinet likely needs replacement". Click: the camera flies through the 3D boiler room / meter area and stops in front of the cabinet. Quick tour of the other spaces (house walk-around, garden with heat pump location). |
| 3:30–4:00 | **5. Correction** | The planner changes a field or adds a missing photo; the dependent fields and flags update. |
| 4:00–4:45 | **6. How we know it works** | ClickHouse dashboard: accuracy per field across our test cases, edge cases we catch, where it still fails. |
| 4:45–5:00 | **Impact** | Fewer second visits, fewer surprises on installation day, time saved per visit. |

## What the demo video must contain

We stage the recording on purpose so every beat has material:

- [ ] Walk-around of the house exterior with the roof visible from below
- [ ] Slow ~10 s look-around with spoken trigger in each 3D space: house exterior, garden / heat pump location, boiler room, meter cabinet area
- [ ] **One conflict:** the homeowner says something the video contradicts (e.g. hot water setup)
- [ ] **One gap:** something never shown or said (e.g. no photo of the house connection box, no date of birth)
- [ ] **One easily overlooked finding:** old meter cabinet (screw fuses, wooden board) or similar
- [ ] A spoken measurement (ceiling height, distance to the neighbour) that becomes an evidence pin in 3D
- [ ] Customer wishes and timeline said out loud (filled from conversation only)

## Fallbacks

- Pre-process the demo visit before the pitch; keep a screen recording of the full flow.
- Keep pre-generated `.spz` scenes in case Atlas is slow or down.
