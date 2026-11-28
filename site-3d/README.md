# Site 3D Scan

A walkable 3D version of the site-visit photos, made with the
[World Labs Atlas](https://docs.atlas.worldlabs.ai) world model and shown in a small
three.js + [Spark](https://sparkjs.dev) Gaussian-splat viewer. It is part of the team's
Reonic "Site Visit Copilot" entry (Big Berlin Hack, Nov 2026).

The first scene is **one real home as one united world**: 64 overlapping photos of a single
house, from the kitchen through the family room and out to the backyard, patio and rear facade,
are posed together and fused into one 3D world, so the rooms and the garden connect (see
[One united world from many photos](#one-united-world-from-many-photos)).

After it, the plan covers seven scenes a consultant photographs on a visit: house exterior, roof,
meter cabinet, boiler room, heat-pump spot, wall opening and garage. Each scene opens at the
exact viewpoint of its source photo. You can walk or orbit through it and switch between scenes.
For each scene the side panel shows the source photo, the views Atlas generated, and the other
track photos of the same kind of place.

## Status

| Scene | Source photo | World |
|---|---|---|
| Alameda house (one real home) | 64 Zip-NeRF photos | generated (refined, 2M splats), one world from all 64 photos |
| House exterior & roof | `1q04fs` | generated (refined, 2M splats) |
| On the roof | `n1y805` | generated (refined, 2M splats) |
| Boiler room | `2lwd9u` | generated (refined, 2M splats) |
| Wall penetration | `djus69` | generated (refined, 2M splats) |
| Garage & wallbox | `lqvh9l` | generated (refined, 2M splats) |
| Meter cabinet (hallway) | `rmd9u5` | **not generated yet**: the Atlas account ran out of credits (HTTP 402) |
| Heat pump location | `qodve7` | **not generated yet**: the Atlas account ran out of credits (HTTP 402) |

Photo ids are the middle part of `data/hackathon-images/Gemini_Generated_Image_<id>….jpeg`.
The two missing scenes are already posed and their views are generated (see `atlas/runs.json`).
Only the final splat step is missing. The viewer lists them greyed out. After credits are added,
one command finishes them and rebuilds the manifest:

```sh
cd site-3d && npm run generate     # resumes; finished scenes are skipped
```

## Run it

```sh
cd site-3d
npm install
npm run dev        # http://127.0.0.1:5173
# or a static build:
npm run build && npm run preview
```

The generated worlds (`public/worlds/*/world-*.spz`) and their manifest are committed, so the
viewer runs without an API key.

Controls:

| Mode | Controls |
|---|---|
| Walk (default) | `W` `A` `S` `D` to move, `Q` / `E` to go down / up, drag to look, `Shift` to go faster |
| Orbit | Drag to orbit, right-drag to pan, scroll to zoom |
| Any mode | `1`–`9` to switch scene, "Reset view" to jump back to the photo viewpoint |

Add `?lowpower` to the URL to render only a few frames after each change, for software WebGL.

## How the worlds were generated

`npm run generate` (`scripts/generate-worlds.mjs`) runs three Atlas Developer API v2 tasks for
each one-photo scene in `atlas/scenes.json` (multi-photo scenes are described in
[One united world from many photos](#one-united-world-from-many-photos)):

1. **`images2PosedRGBD`** estimates the camera and a depth map for the source photo, on a
   1280×720 grid.
2. **`atlasGenerate`** creates 10 more posed RGBD views around the photo's viewpoint: turns
   left and right, plus small sideways, forward and upward moves aimed at the middle of the
   scene. The step sizes come from the photo's median depth.
3. **`posedImages2Splats`** reconstructs the photo plus the views into one refined Gaussian-splat
   world (`.spz`). Views that disagree with the others can be left out per scene with
   `dropViews` in `scenes.json`.

Every task is recorded in `atlas/runs.json`: operation ids, the request (photos are
referenced by file name, not inlined), the asset ids of the results, the cameras, the prompt
Atlas used and the list price. A re-run resumes accepted operations and never submits a task
twice. `--views-only` stops before the paid splat step so the views can be reviewed first.
`--max-worlds` caps the number of splat reconstructions (15 by default).
The viewer manifest `public/worlds/manifest.json` is rebuilt from `runs.json`
(`--manifest-only` rebuilds it without calling the API).

To regenerate, put an Atlas key in `site-3d/.env` (see `.env.example`; `.env*` is gitignored)
or export `WORLDLABS_API_KEY`. The key is only read by the script and never reaches the
browser bundle.

Cost (Atlas list prices, 1,000 credits = 1 USD): a refined splat reconstruction is 5,000 credits
($5). A draft is 500 credits. The Atlas operation API does not report what each task cost;
the account's usage page has the real totals.

## One united world from many photos

The track's photos come from many different houses, so they cannot form one world. To show what
a real site visit could produce, the first scene uses a public capture of one real house
instead: the Zip-NeRF "alameda" scene, a US single-family home photographed as a continuous
walk-through. Treat it as one home's walk-through, not a German site visit: it has no meter
cabinet or boiler room.

A scene with `frames` in `atlas/scenes.json` takes a different path through
`generate-worlds.mjs`:

1. Each of the 64 photos is uploaded once as an Atlas asset.
2. **One `images2PosedRGBD` call** poses all 64 photos together (`refinePoses: true`
   bundle-adjusts the cameras), so they share one coordinate frame.
3. `atlasGenerate` is skipped: the real photos already cover the place.
4. **One `posedImages2Splats` run** fuses every posed photo into a single splat world.
   `--draft` first makes a $0.50 draft from 32 evenly spaced photos to check the geometry; a run
   without `--draft` makes the refined world from all 64 photos and replaces the draft.

```sh
cd site-3d
npm run generate -- --only alameda --draft   # pose + draft splat
npm run generate -- --only alameda           # refined splat (reuses the pose)
```

Photos: 64 of the scene's 1,734 photos, evenly spaced in capture order over DSC07061–DSC07962,
leaving out the playpen and shelf close-ups (DSC07490–DSC07535). Neighbouring photos overlap,
and photos taken on the patio look back in through the patio door, which ties the inside to the
garden. They are committed at 1280×728 in `public/worlds/alameda/frames/`, and the viewer shows
them in the photo panel, starting with the photo the world opens at.

The result is one connected world: the family room, dining table and kitchen, the patio
door, the patio, the lawn and the garden borders all sit in one coordinate frame. The viewer
opens in the backyard (photo DSC07627). Below is a top-down view of the refined world's splats
from floor height to 2 m, with the ceilings cut away:

![Top-down view of the Alameda world: rooms, patio and garden in one piece](docs/alameda-topdown.jpg)

Cost of this world, with Atlas list prices (1,000 credits = 1 USD):

| Step | Atlas task | Cost |
|---|---|---|
| Pose 64 photos (pose refinement accepted) | `images2PosedRGBD` | not in the docs; see the account's usage page |
| Draft splat from 32 photos (geometry check) | `posedImages2Splats`, `refine: false` | 500 credits ($0.50) |
| Refined splat from 64 photos (2M splats, 31.8 MB) | `posedImages2Splats` | 5,000 credits ($5) |

Total: $5.50 plus the pose fee. Atlas publishes the pose price only on the platform rate card,
not in the docs or the API. The pose took about 2.5 minutes, the draft about 1 minute and the
refined run about 19 minutes.

Attribution: Zip-NeRF alameda scene, (c) Google, CC-BY 4.0 (Barron et al. 2023), via
smerf-3d.github.io. Details and the changes made are in
[`public/worlds/alameda/ATTRIBUTION.md`](public/worlds/alameda/ATTRIBUTION.md).

## Which photos, and why one world per scene

The 48 photos in `data/hackathon-images/` are AI-generated examples from the track. The track
brief says they are not linked into complete site visits, and looking at them confirms it:
they show many different houses (different roofs, facades, seasons, at least ten different
meter cabinets). So there is no single coherent site to reconstruct. Instead, the photos are
grouped by checklist topic (`photoGroups` in `atlas/scenes.json`), and the most spatial,
sharp, wide photo of each group becomes one world. Shown together, the scenes make up "the
site". Macro close-ups (meter displays, single tiles), portrait crops and photos with blurred,
outpainted edges were not used for generation.

## Limitations

- The Alameda world is reconstructed from real photos, so it holds up along the photographed
  route. Places no photo saw, such as the upstairs and the front of the house, are missing.
- Each of the other worlds comes from a single photo. Everything outside that photo's view is invented by
  Atlas, so the worlds look best near the starting viewpoint. Walking far away or turning
  around shows blurry or made-up geometry.
- The seven scenes come from seven different houses, so they don't connect spatially. The
  exterior and roof scenes don't match the basement scenes.
- Scale comes from Atlas's monocular depth estimate. It is plausible but not measured, so don't
  take distances from it.
- Rendering about 2M splats needs a real GPU. It runs on a laptop GPU, but software WebGL
  (headless browsers, VMs) takes seconds per frame.

## Check

`npm run check -- <viewer-url> <screenshot-dir>` (for example after `npm run build && npm run preview`,
`npm run check -- http://127.0.0.1:4173/ /tmp/site-3d-check`) opens the viewer in headless
Chromium (Playwright). It checks that the scenes are listed and that the first scene renders a
non-blank canvas (with a screenshot). It then clicks another scene and checks that the viewer
switched to it and loaded its splats. `--first alameda` also checks that the united world is
listed and opened first, and `--no-switch` skips the scene switch so only one world is rendered.
Headless Chromium renders WebGL in software, so only the first scene is checked pixel by pixel.
Even that takes a few minutes for a 2M-splat world.
