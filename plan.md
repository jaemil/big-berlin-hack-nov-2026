# Site Visit Copilot — project plan

## 1. Purpose and confirmed direction

Create a polished Next.js UX prototype first, then connect it to the processing system described in the concept.

The prototype demonstrates how a consultant captures a home energy survey and how an office planner reviews its checklist, evidence, 3D spaces, and installation proposal.

**Repository baseline:** `main` was fast-forwarded from `486eedf` to `99fc78b`, adding `README.md`, `docs/concept.md`, and `docs/demo-script.md`. All three have been reviewed.

**Planning sources:** [Concept](docs/concept.md), [demo script](docs/demo-script.md), [checklist analysis](docs/checklist-analysis.md), and [transcript analysis](docs/transcript-analysis.md), together with the confirmed UX decisions below.

Confirmed decisions:

- Next.js with TypeScript.
- Two routes: `/record` and `/workspace`; `/` redirects to `/workspace`.
- Fully simulated recording, guidance, processing, and initial 3D scenes.
- Independent demos with separate browser-local state.
- Mobile recording plus import of phone or glasses clips.
- Desktop prioritizes the 3D canvas, with Checklist and Proposal tabs.
- Bright, friendly styling.
- One coherent scripted visit.
- English UI and documentation.
- Full architecture documented here; frontend mockup is the first implementation milestone.
- Local development and preview; deployment is deferred.

The concept defines the overall product. These confirmed choices define the immediate mockup and retain the proposal flow from the original sketch.

## 2. UX and visual design

### Shared design

Use white surfaces on a soft blue background, rounded panels, teal primary actions, warm accent colors, and readable typography. Use amber for review items and red for critical flags, always accompanied by text or icons.

Use “Site Visit Copilot” as the working product name. Show the property address and demo status consistently across both routes.

Provide navigation between demos and a Reset demo action. Each route opens with useful data without requiring the other route to be completed.

### Mobile: `/record`

Build a phone-first experience that also works in a desktop browser.

The recording screen contains:

- Property and visit details.
- A sample scene with framing guides and capture status.
- Recording timer and Start, Pause, Resume, Capture photo, and Finish controls.
- Agent guidance card showing the current instruction and next suggested action.
- Progress across exterior, garden, boiler room, and meter cabinet.
- A thumbnail tray for captured evidence.

The timer advances only while recording. Capturing evidence advances scripted instructions; users can revisit spaces. Photos appear immediately in the evidence tray.

Provide a separate **Import clips** entry within the same route for phone or glasses recordings. Users can select multiple local files and remove selections. Display file metadata locally; the mockup does not upload or analyze their contents.

Finishing recording or submitting imported clips opens simulated processing stages:

1. Preparing recording.
2. Transcribing conversation.
3. Finding spaces and selecting evidence.
4. Completing checklist and checking gaps.
5. Preparing 3D spaces.

The final summary shows captured spaces, evidence collected, checklist progress, and missing information. Include navigation to the independently seeded desktop demo.

Live agent hints are a scripted preview of the concept’s optional live mode. Real processing remains post-visit.

### Desktop: `/workspace`

Use a persistent large 3D canvas with a right-hand panel containing **Checklist** and **Proposal** tabs.

Above the canvas, show property details, survey status, and a four-space selector:

- House exterior.
- Garden and outdoor heat-pump location.
- Boiler room.
- Meter cabinet area.

Implement simulated scenes using Three.js point clouds, with orbit, zoom, reset view, and animated transitions to evidence viewpoints. Each space must have distinct geometry and relevant findings.

Display “Spatial impression · not to scale.” Measurement labels come from recorded evidence rather than model geometry.

Provide a static scene fallback when WebGL is unavailable.

**Checklist**

Render the supplied Reonic checklist using its block, segment, item, and part structure. Support its radio, checkbox, free-text, image, signature, title, and description items.

- Show flags above the checklist, ordered by severity.
- Display values, statuses, confidence, and evidence chips.
- Allow filtering to unresolved items.
- Selecting a finding switches spaces and moves the camera to its viewpoint when available.
- Open an evidence drawer containing the still image, transcript quote, speaker, and timestamp.
- Timestamp selection updates the simulated recording playhead and active transcript segment.
- Permit inline corrections and local photo attachment.
- Preserve the original suggestion when a human correction is made.
- Leave signatures pending for a human; never mark them automatically complete.

Show automatable required-task progress separately from signatures. Calculate it from the fixture and actual statuses; do not hard-code a promotional count.

**Proposal**

Keep the scene visible while showing an editable equipment proposal:

- Solar panels, inverter, battery, heat pump, and installation services.
- Quantities, unit prices, optional items, and line totals.
- Subtotal, explicitly illustrative tax, and total.
- Review dialog followed by a demo order confirmation.
- Outstanding survey warnings carried into the review dialog.

Prices and confirmation are clearly fictional. No payment, purchasing, or external order submission occurs.

## 3. Demo data and application interfaces

### Scripted visit

Use one fictional detached-house survey inspired by the repository data, with curated images chosen to fit the story.

Include:

- Solar, battery, and heat-pump requirements.
- An old meter cabinet requiring review.
- A missing house connection box photo.
- Conflicting hot-water evidence requiring clarification about which system serves the house.
- A recorded 2.02 m boiler-room ceiling measurement.
- A replacement-cabinet cost allowance and a lower-tank allowance in the proposal.
- Completed fields, unresolved fields, and genuinely non-applicable items.

Do not imply the supplied images and transcripts originally describe the same property. Label the assembled scenario as scripted demo data.

One shared fixture defines evidence, spatial viewpoints, findings, and proposal suggestions. Each route receives its own state copy.

### Frontend implementation

Initialize Next.js App Router with TypeScript, Tailwind CSS, Three.js, React Three Fiber, and Drei. Preserve the existing datasets and documentation.

Separate UI components from a typed data-provider interface. Start with a browser-local implementation; add the backend implementation in a later milestone.

Core models cover:

- Visit and capture session.
- Media and transcript segments.
- Checklist template and field results.
- Evidence references and flags.
- Spatial scenes and evidence viewpoints.
- Human corrections.
- Proposal line items and totals.

Reuse the existing checklist types. Field values use real item and option IDs rather than labels.

Use the established result statuses:

`filled`, `missing`, `conflict`, `needs_human`, `not_applicable`.

Evidence references carry their source type, media or transcript identifier, timestamp where applicable, and optional space/viewpoint.

Keep user edits separate from AI suggestions. Use versioned local-storage keys and restore defaults safely if stored demo data is incompatible.

### Full-system integration target

Preserve the concept’s stack:

- **Next.js:** recording/import and planner interfaces.
- **FastAPI:** processing and application APIs.
- **ffmpeg:** audio extraction and frame selection.
- **Gradium:** transcription.
- **Gemini:** speaker attribution, segmentation, extraction, evidence selection, and review.
- **World Labs Atlas:** generated 3D spaces.
- **Spark.js with Three.js:** real splat rendering.
- **ClickHouse:** application records and evaluation data.
- **Disk or object storage:** recordings, frames, stills, and splats.
- **Aikido:** repository security scanning.

The frontend provider must support creating visits, registering media, starting processing, reading progress/results, submitting corrections, and retrieving scenes. Initial backend updates use polling; live streaming is deferred.

Keep credentials server-side. Use local-only development without adding an authentication flow to the mockup.

ClickHouse stores field suggestions and human corrections as appended versions. Corrections trigger resolution and flag checks for affected fields; they do not rerun the entire visit.

The checklist pipeline must remain usable when 3D generation fails or is still processing.

## 4. Delivery sequence

### Milestone 0 — synchronize and document

- [x] Recheck the working tree and remote state.
- [x] Pull `main` with fast-forward-only behavior; preserve any intervening local work.
- [x] Read the pulled concept and demo script.
- [x] Write the agreed complete plan to root `plan.md`.
- [x] Preserve the concept as the architectural source and identify mockup-only behavior in this plan.

### Milestone 1 — usable frontend mockup

- Establish the design system, routes, fixture, and local state provider.
- Implement recording, importing, processing, and summary states.
- Implement the four simulated spaces and evidence navigation.
- Implement checklist review, corrections, and progress.
- Implement the editable proposal and demo confirmation.
- Add responsive layouts, reset controls, and browser-local persistence.

This milestone requires no external accounts or backend services.

### Milestone 2 — processing and evidence

- Implement FastAPI, media storage, and ClickHouse persistence.
- Connect ingestion, transcription, attribution, segmentation, extraction, photo selection, resolution, and flags.
- Process the supplied photos and transcript JSON through the same normalized evidence model as video input.
- Preserve provenance and apply the documented field-resolution rules.
- Connect frontend processing states, results, and corrections to real APIs.

### Milestone 3 — actual Gaussian splats

- Validate Atlas input/output and Spark.js integration using one recorded space first.
- Extract suitable overlapping frames and generate a draft scene.
- Store returned scene assets and camera poses.
- Replace procedural scenes with real splats through the same scene interface.
- Extend to all four spaces and connect evidence viewpoints.
- Retain pre-generated scenes as the presentation fallback.

Provider limits, costs, formats, and timing must be checked against current documentation during integration; concept estimates are not implementation guarantees.

### Milestone 4 — evaluation and presentation

- Create expected outputs for the three supplied transcript cases.
- Add coherent synthetic visits covering asbestos, an old cabinet, missing evidence, and conflicting sources.
- Evaluate field values and statuses, photo-slot assignment, and provenance.
- Store evaluation results in ClickHouse.
- Show actual evaluation numbers only after those tests run.
- Rehearse the repository’s five-minute demo and record a fallback.

Live glasses streaming, native mobile apps, homeowner messaging, actual purchasing, and public deployment remain deferred.

## 5. Acceptance tests and completion criteria

**Frontend milestone**

- Both routes load directly and are independently populated.
- Mobile controls correctly start, pause, resume, capture, finish, and reset.
- Clip selection, removal, simulated processing, and summary work.
- Four distinct spaces render; navigation, hotspots, and camera transitions work.
- Evidence selection reveals the correct source and timestamp.
- Checklist changes update relevant progress and flags.
- Signatures remain separate from automated completion.
- Proposal totals recalculate correctly; confirmation remains a demo action.
- Refresh preserves edits; reset restores defaults.
- Evidence drawers, dialogs, and controls support keyboard interaction.
- Phone and desktop layouts remain usable; unsupported WebGL has a fallback.
- TypeScript checks and the production build pass.
- Verify the main user journeys in Orca.

**Integrated system**

- Video and supplied photos/transcripts produce traceable field results.
- Measurements and source corrections follow documented precedence rules.
- Facts concerning another property do not populate this visit.
- Conditional and non-applicable fields do not generate false gaps.
- Human corrections remain authoritative and retained in history.
- Processing failures are visible and retryable.
- Checklist review works independently of Atlas availability.
- Evaluation results and demo claims distinguish real outputs from fixtures.

Milestone 1 is complete when a tester can capture a simulated visit, inspect desktop findings and evidence, correct an answer, explore all four spaces, and confirm a mock proposal without developer assistance.
