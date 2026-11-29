# Demo video (Remotion)

The two-minute pitch video: the real site visit, the upload, a tour through Plenum, and the customer link that closes the loop. Output: `out/plenum-demo.mp4`, 1920×1080, 30 fps, exactly 2:00.

```sh
cd video
npm install
npm run studio          # preview and scrub in the browser
npm run render          # → out/plenum-demo.mp4
```

## Story

| # | Scene | Source |
|---|---|---|
| | Intro: logo and slogan | `src/scenes/Intro.tsx` |
| | Site visit: double-tap on the glasses starts the recording, handshake stops it | `public/media/site-visit-hd.mp4` (real footage, 1080p from the 4K original) |
| | Upload: the three clips and kitchen-table audio recording fly into Plenum, the agent works | `src/scenes/Upload.tsx` (animated) |
| 01 | Technical room in 3D, then "Show result" | capture `room-3d` |
| 02 | Stairwell, basement, garden | capture `rooms-tour` |
| 03 | Basement recording with transcript (we hear the homeowner's claim) | capture `recording` |
| 04 | Checklist, then the meter cabinet conflict | capture `checklist` |
| 05 | Proposal | capture `proposal` |
| 06 | Flashback "I will send you a link…", then the share dialog | footage + capture `share` |
| 07 | The link lands on the customer's phone; they add the nameplate photo and their date of birth | capture `customer` |
| 08 | Back in Plenum: 12 of 14, the answers are in the checklist | capture `loop-closed` |
| | Outro | `src/scenes/Outro.tsx` |

## When the UI changes

The app scenes are real screen recordings of the running app, made by a script, so a UI change means re-recording one clip, not rebuilding the video.

1. Start the app in the repo root: `npm run dev` (default http://localhost:3000).
2. Re-record what changed, e.g. `APP_URL=http://localhost:3000 npm run capture -- checklist`. Without names it records all clips (about 3 minutes). `customer` must run before `loop-closed`.
3. `npm run render`.

How it works:

- `capture/scenes.mjs` drives the app with Playwright, one function per clip. If a selector breaks after a UI change, fix it there.
- `capture/lib.mjs` records through the Chrome DevTools screencast in headless Chromium with GPU (the 3D scans need it), draws a visible cursor, and writes `public/captures/<clip>.mp4` plus `<clip>.json`.
- The JSON holds named marks (`rec.mark("toggle")`). The scenes time captions, zooms and sounds to those marks, so they follow the new timing automatically.
- The browser opens the app as `plenum.energy` (mapped to `APP_URL`), so the share link in the UI does not show `localhost`.

## Where to change what

- **Copy, slogan, chapter titles, captions:** `src/config.ts` (`brand`, `copy`).
- **Which part of a clip is used and how fast:** `segments` in `src/config.ts`. A `from`/`to` can be seconds or a mark name.
- **Scene order and lengths:** `src/timeline.tsx`. The outro takes whatever is left, so the video stays exactly 2:00; the Studio console warns when the outro gets shorter than 2.5 s or longer than 8 s.
- **Zoom targets:** `shots` in `src/scenes/AppScenes.tsx`, in the app's viewport pixels (1600×900).
- **Site visit timing** (double-tap, handshake, labels): `visit` in `src/config.ts`. The subtitles come straight from `lib/demo.ts`.
- **Recordings from the app:** `npm run media` copies the basement and garden clips and the posters from `../public/media` into `public/media`.
- **Site visit footage:** `public/media/site-visit-hd.mp4`. To replace it: `ffmpeg -i <original> -vf "scale=1920:1080:flags=lanczos:in_range=full:out_range=tv,format=yuv420p" -c:v libx264 -preset slow -crf 20 -c:a aac -b:a 160k -movflags +faststart public/media/site-visit-hd.mp4`. If the cut differs, adjust `visit` and `flashback` in `src/config.ts`.
- **Music:** a synthesised placeholder bed (`npm run music` → `public/audio/music.m4a`) that ducks under speech. For a real track, put it in `public/audio/` and set `music.src` in `src/config.ts`.
- **Sound effects:** synthesised with ffmpeg by `npm run sfx` (`scripts/make-sfx.sh`).

Each scene is also its own composition in the Studio (`scene-…`), for quick previews.
