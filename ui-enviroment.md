# Site Visit Copilot — UI environment plan

## 1. Goal and scope

Build a simple frontend demo for one site visit in **one space: a boiler room with a meter cabinet**.

Create exactly **two UI scenes**:

| Scene | Route | Purpose |
|---|---|---|
| Mobile capture | `/record` | Simulate capturing the room and collecting evidence. |
| Desktop review | `/workspace` | Review findings, inspect evidence, and correct answers. |

Both scenes describe the same room. Processing, evidence details, and proposal review stay within these scenes as inline states or drawers.

**The room view is a static placeholder, not a real 3D environment.** No 3D rendering, reconstruction, camera movement, orbit controls, zoom, or WebGL is required.

This is a standalone plan for the UI milestone. It replaces the broader plan's multi-space and interactive-3D requirements for this milestone. Keep `plan.md` unchanged as background; real processing and backend integration remain future work.

## 2. Visual direction

Use the supplied Stockly screenshot for the overall composition and feel, simplified for this product:

- Warm off-white page background and white rounded panels.
- Dark green primary actions, readable dark text, and subtle shadows.
- One compact header showing product name, property, and demo status.
- A large room preview as the main visual.
- One compact findings panel on desktop.
- A short evidence thumbnail strip.

Keep generous spacing and a clear primary action. Use amber and red sparingly for findings, always with a text label or icon.

Leave out the reference's sidebar, global search, chat, charts, inventory cards, and extra floating panels. There is no room selector.

Working product name: **Site Visit Copilot**. Use English throughout.

## 3. Room placeholder

Use one bundled static image or a simple styled placeholder depicting the boiler room. Reuse it across mobile and desktop, with cropping appropriate to each layout. An isometric illustration can echo the reference, but remains a flat image.

Label it **“Room preview · placeholder”**. Keep important room content visible on both layouts.

A few optional numbered markers may sit over the image to connect it to findings. They are ordinary clickable UI elements: selecting one highlights a finding or opens its evidence. They do not move a camera, calculate positions, or imply spatial accuracy. Markers must also be reachable through the findings list.

No Three.js, React Three Fiber, Drei, Spark.js, Gaussian splats, or 3D asset generation is needed for this UI milestone.

## 4. Scene 1 — mobile capture

Design for a portrait phone screen, with this order:

1. Compact header with property and “Boiler room”.
2. Large static camera-preview placeholder with a clear simulated-capture label.
3. One short guidance line, such as “Capture the tank and meter cabinet.”
4. Timer and primary Start / Pause / Resume control, plus Capture photo and Finish.
5. Small evidence thumbnail strip and a secondary Import clips action.

Keep everything focused on the same room. No room navigation, full checklist, or proposal editor appears during capture.

### Interaction

- Start runs a simulated timer; Pause stops it; Resume continues it.
- Capture photo adds a prepared demo still to the thumbnail strip and advances the scripted guidance.
- Import clips opens a small selection panel for local phone or glasses clips. Show filenames and metadata and allow removal. Do not upload or analyze files.
- Finish or submitting selected clips shows a short simulated “Preparing review” state, followed by evidence count and findings needing attention.
- An “Open desktop demo” action opens `/workspace` with independently seeded demo results.
- Reset restores the initial capture state.

The preview remains static throughout. No device camera, microphone, live agent, or recording API integration is required.

## 5. Scene 2 — desktop review

Use a simple composition inspired by the reference:

- **Top:** compact header with property, demo status, navigation to capture, and Reset.
- **Main left:** large static room placeholder, with optional finding markers.
- **Main right:** compact findings panel with a scoped progress summary.
- **Bottom:** short strip of evidence thumbnails.

Keep most of the visual space for the room preview. Use one detail drawer at a time instead of adding more dashboard panels.

### Findings

Show about five relevant findings, with unresolved items first:

- Meter cabinet condition: replacement needs review.
- Ceiling height: recorded measurement of 2.02 m.
- Hot-water system: conflicting evidence.
- House connection box photo: missing.
- Indoor installation location: evidence available.

Each row shows a short label, current answer or issue, status, and evidence action. Put confidence and detailed source information inside the evidence drawer.

Progress reflects only the selected demo tasks and updates from their actual statuses. Clearly label it as room-review progress, not completion of the whole property survey. Out-of-scope fields do not count as completed or automatically become non-applicable. Signatures remain pending for a human.

### Evidence and corrections

Selecting a finding, thumbnail, or marker opens the same drawer containing the still image, transcript quote, speaker, timestamp, and related answer.

Allow editing an answer and attaching a local photo to a missing photo slot. Update the related finding, flags, and progress while retaining the original suggestion separately. Timestamp selection highlights the corresponding mock transcript segment; real video playback is deferred.

### Small proposal drawer

Keep proposal review behind a secondary “Review proposal” action. Use a few room-related lines: indoor equipment, lower tank, cabinet replacement allowance, and installation services.

Allow quantity, price, and optional allowance changes; recalculate the totals. Show unresolved findings in the final review step and finish with a clearly labeled demo confirmation. Prices and tax are illustrative; no external order is submitted.

## 6. Demo data and frontend

- Use Next.js App Router, TypeScript, and Tailwind CSS. `/` redirects to `/workspace`.
- Preserve the existing datasets and documentation.
- Use one fictional property and one shared room fixture containing prepared images, transcript excerpts, findings, and proposal lines.
- Label the assembled scenario as scripted demo data; do not imply that unrelated supplied sources describe the same real property.
- Each route loads directly and maintains an independent browser-local state copy. The mobile demo does not transfer actual footage into the desktop demo.
- Keep fixture data separate from UI components. Reuse real Reonic item and option IDs where findings map to checklist fields; measurement annotations can remain linked evidence.
- Preserve the statuses `filled`, `missing`, `conflict`, `needs_human`, and `not_applicable`.
- Store corrections separately from suggestions. Persist supported edits with versioned local storage and provide Reset.
- Keep attached photos usable for the current session; clearly indicate when reselection is needed after refresh rather than saving expired file URLs.
- No backend, external AI services, authentication, or deployment is needed for this milestone.

## 7. Responsive behavior and accessibility

Mobile capture uses a focused phone-width layout even on a wide screen. Desktop review places the preview and findings side by side; on narrow screens, stack the preview above the findings and use a bottom sheet for details.

These are responsive versions of the same two scenes, not additional screens. Support keyboard operation, visible focus, labeled controls, readable contrast, and comfortable touch targets.

## 8. Build sequence and completion criteria

1. Establish the visual styling, routes, shared fixture, and room placeholder.
2. Build mobile capture controls, thumbnails, import selection, and simulated review preparation.
3. Build desktop findings, evidence strip, and detail drawer.
4. Add corrections, scoped progress, and the small proposal drawer.
5. Finish responsive layouts, persistence, reset, and accessibility checks.

The UI milestone is complete when:

- Both routes work directly and show the same single-room story.
- The room view remains a labeled static placeholder on both routes.
- Capture controls, import selection/removal, and simulated preparation work.
- Findings and evidence open the correct details without any 3D navigation.
- Corrections update the relevant status and progress while preserving the original suggestion.
- Proposal totals recalculate and the demo confirmation works.
- Supported edits survive refresh, local attachment limitations are clear, and Reset restores defaults.
- Phone and desktop layouts are usable, and drawers and controls support keyboard interaction.
- TypeScript checks and the production build pass; verify the main journeys in Orca.

Additional spaces, a full checklist renderer, real media processing, real recording, interactive 3D, and public deployment are outside this UI milestone.
