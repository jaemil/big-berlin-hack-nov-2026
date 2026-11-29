# Demo video (Remotion)

The pitch video, under two minutes: the real site visit, the upload, then one of us walks through Plenum himself (a Loom recording with webcam), and the customer link that closes the loop. Output: `out/plenum-demo.mp4`, 1920×1080, 30 fps, about 1:58. Rendering fails if the timeline reaches 2:00.

```sh
cd video
npm install
npm run studio          # preview and scrub in the browser
npm run render          # → out/plenum-demo.mp4
```

## Story

| Scene | Source |
|---|---|
| Intro: logo and slogan | `src/scenes/Intro.tsx` |
| Site visit: double-tap on the glasses starts the recording, handshake stops it | `public/media/site-visit-hd.mp4` (real footage, 1080p from the 4K original) |
| Upload: the three clips and kitchen-table audio recording fly into Plenum, the agent works | `src/scenes/Upload.tsx` (animated) |
| Walkthrough: 3D room, rooms, checklist, recording, proposal, up to the open share dialog | `public/media/walkthrough.mp4` (Loom recording with his own voice), `src/scenes/Walkthrough.tsx` |
| The link lands on the customer's phone; they add the nameplate photo and their date of birth | capture `customer`, `src/scenes/Share.tsx` |
| Loop closed: back in Plenum, the customer's answers are in the checklist | capture `loop-closed`, `src/scenes/AppScenes.tsx` |
| Outro | `src/scenes/Outro.tsx` |

No background music: the walkthrough is spoken.

## Walkthrough recording

`public/media/walkthrough.mp4` is made from the Loom export (`yt-dlp <loom share link>`): black bars cropped off, Loom's recorder controls on the left painted over, voice normalised:

```sh
ffmpeg -i loom.mp4 -t 62 -vf "crop=1722:1080:98:0,delogo=x=10:y=328:w=74:h=158,fps=30,format=yuv420p" \
  -c:v libx264 -preset slow -crf 18 -af "loudnorm=I=-16:LRA=11:TP=-1.5,aresample=48000" -ac 2 -c:a aac -b:a 160k \
  -movflags +faststart public/media/walkthrough.mp4
```

For a new recording, check the crop (`ffmpeg -i loom.mp4 -vf cropdetect -f null -`) and where the recorder controls are, then set `walkthrough.from`/`to` in `src/config.ts`: `to` is a beat after the last sentence, before anything off script.

Of the scripted captures below, only `customer` and `loop-closed` are still in the timeline; the other scenes still exist in `src/scenes/AppScenes.tsx` and `Share.tsx`.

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
- **Scene order and lengths:** `src/timeline.tsx`. The total must stay under `MAX_SECONDS` (120) or the render fails.
- **Zoom targets:** `shots` in `src/scenes/AppScenes.tsx`, in the app's viewport pixels (1600×900).
- **Site visit timing** (double-tap, handshake, labels): `visit` in `src/config.ts`. The subtitles come straight from `lib/demo.ts`.
- **Recordings from the app:** `npm run media` copies the basement and garden clips and the posters from `../public/media` into `public/media`.
- **Site visit footage:** `public/media/site-visit-hd.mp4`. To replace it: `ffmpeg -i <original> -vf "scale=1920:1080:flags=lanczos:in_range=full:out_range=tv,format=yuv420p" -c:v libx264 -preset slow -crf 20 -c:a aac -b:a 160k -movflags +faststart public/media/site-visit-hd.mp4`. If the cut differs, adjust `visit` and `flashback` in `src/config.ts`.
- **Music:** off (`music: null` in `src/config.ts`). The synthesised bed is still in `public/audio/music.m4a` (`npm run music`) if you want it back.
- **Sound effects:** synthesised with ffmpeg by `npm run sfx` (`scripts/make-sfx.sh`).

Each scene is also its own composition in the Studio (`scene-…`), for quick previews.
