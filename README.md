# Site Visit Copilot (working title)

Big Berlin Hack 2026 · Reonic track

The consultant records the site visit with Meta AI glasses or a phone. We turn that one recording into a filled Reonic checklist, with evidence for every answer, flags for what's missing, contradictory or easy to overlook, and a **walkable 3D model of the key rooms**. The planner can look around those rooms instead of scheduling a second visit.

## What it does

- **One recording in:** video with audio from glasses or phone (plus optional photos or an existing transcript).
- **Checklist out:** every field with value, status (`filled`, `missing`, `conflict`, `needs_human`, `not_applicable`), confidence and evidence.
- **Evidence you can click:** transcript quote with speaker, video at the exact timestamp, extracted still.
- **Photo slots from video:** the best frames per slot, with a quality check (blur, reflections, fingers).
- **Flags:** missing photos and info, photo-vs-conversation conflicts, overlooked risks such as an old meter cabinet or an asbestos roof.
- **3D spaces:** house exterior, garden / heat pump location, boiler room and meter cabinet area as Gaussian splats; clicking a flag flies the camera to where it was seen.
- **Corrections:** the planner fixes a field or adds a photo, and the checklist updates.

## Pipeline

Ingest (ffmpeg) → transcription (Gradium) → speaker attribution (Gemini) → scene segmentation → fact extraction with provenance → photo slot selection → per-field resolution and conflict detection → flags, with 3D generation (World Labs Atlas) in parallel. Details: [docs/concept.md](docs/concept.md#6-pipeline).

## Partner tech

Google DeepMind (Gemini) · Gradium · ClickHouse · Aikido. Also World Labs Atlas for 3D.

## Docs

- [Concept](docs/concept.md): users, flow, pipeline, 3D, data model, scope, open decisions
- [Demo script](docs/demo-script.md): the 5-minute demo and what the demo video must contain
- Analyses (German): [checklist](docs/checklist-analysis.md), [checklist in plain words](docs/checklist-plain.md), [transcripts](docs/transcript-analysis.md), plus detailed versions for agents and tests
- Track data: [data/reonic](data/reonic/), [track brief](data/track-media/ad07e4f51869.md)

## Setup

_TODO_

## Testing

_TODO: test cases, accuracy per field, where it fails._

## Known limitations

- The 3D models are a spatial impression, not to scale: World Labs Atlas does not guarantee real dimensions and fills unseen areas.
- _TODO_

## Data

Example data is provided by Reonic for this hackathon only and is fictional; images are AI-generated.
