# Site 3D Scan

A walkable 3D version of the site-visit photos, made with the
[World Labs Atlas](https://docs.atlas.worldlabs.ai) world model and shown in a small
three.js + [Spark](https://sparkjs.dev) Gaussian-splat viewer. It is part of the team's
Reonic "Site Visit Copilot" entry (Big Berlin Hack, Nov 2026).

The plan covers seven scenes a consultant photographs on a visit: house exterior, roof,
meter cabinet, boiler room, heat-pump spot, wall opening and garage. Each scene opens at the
exact viewpoint of its source photo. You can walk or orbit through it and switch between scenes.
For each scene the side panel shows the source photo, the views Atlas generated, and the other
track photos of the same kind of place.

## Status

| Scene | Source photo | World |
|---|---|---|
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
each scene in `atlas/scenes.json`:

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

- Each world comes from a single photo. Everything outside that photo's view is invented by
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
switched to it and loaded its splats. Headless Chromium renders WebGL in software, so only the
first scene is checked pixel by pixel. Even that takes a few minutes for a 2M-splat world.
