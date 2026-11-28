#!/usr/bin/env node
// Generates one World Labs Atlas 3D world (Gaussian splats) per scene in atlas/scenes.json.
//
// Pipeline per scene (Atlas Developer API v2, https://docs.atlas.worldlabs.ai):
//   1. images2PosedRGBD  - estimate camera + depth for the source photo (1280x720 grid)
//   2. atlasGenerate     - generate extra posed RGBD views around the photo's viewpoint
//   3. posedImages2Splats - reconstruct the photo + views into one SPZ splat file
// A scene with "frames" (many overlapping photos of one place) instead poses all of them in one
// images2PosedRGBD call and fuses them into one splat, with no generated views; see
// generateMultiPhotoScene.
// Every task and its result is recorded in atlas/runs.json, so a re-run resumes where it stopped
// and never re-submits a task that was already accepted. The viewer manifest
// (public/worlds/manifest.json) is rebuilt from runs.json at the end.
//
// Usage: node scripts/generate-worlds.mjs [--only <sceneId,...>] [--views-only] [--draft] [--max-worlds N]
//   --views-only  pose + generate views, then stop so the views can be reviewed (no splat charge)
//   --draft       $0.50 draft splat instead of the $5 refined one (multi-photo: at most 32 frames)
//        node scripts/generate-worlds.mjs --manifest-only
// Needs WORLDLABS_API_KEY in the environment or in site-3d/.env (never commit it).

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { EXRLoader } from "three/examples/jsm/loaders/EXRLoader.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PHOTO_DIR = path.resolve(ROOT, "../data/hackathon-images");
const SCENES_FILE = path.join(ROOT, "atlas/scenes.json");
const RUNS_FILE = path.join(ROOT, "atlas/runs.json");
const WORLDS_DIR = path.join(ROOT, "public/worlds");
const API = process.env.WLT_API_BASE_URL ?? "https://api.atlas.worldlabs.ai/api/v2";
const GRID = [1280, 720];
const MAX_DOWNLOAD_BYTES = 50 * 1024 * 1024;

// Documented Atlas prices (1,000 credits = 1 USD). The operation API does not report cost,
// so the manifest records these list prices; the account's usage page is authoritative.
const PRICE_CREDITS = { posedImages2Splats: 5000, posedImages2SplatsDraft: 500 };

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const ONLY = opt("only")?.split(",");
const DRAFT = flag("draft");
const STOP_AFTER_VIEWS = flag("views-only");
const MAX_WORLDS = Number(opt("max-worlds") ?? 15);

function loadKey() {
  if (process.env.WORLDLABS_API_KEY) return process.env.WORLDLABS_API_KEY;
  const envFile = path.join(ROOT, ".env");
  if (fs.existsSync(envFile)) {
    const m = fs.readFileSync(envFile, "utf8").match(/^WORLDLABS_API_KEY=(.*)$/m);
    if (m?.[1]?.trim()) return m[1].trim().replace(/^["']|["']$/g, "");
  }
  throw new Error("WORLDLABS_API_KEY is not set (env or site-3d/.env)");
}

const readJson = (f, fallback) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : fallback);
const writeJson = (f, v) => {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, `${JSON.stringify(v, null, 2)}\n`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ---------- HTTP ----------
let KEY;
async function api(method, route, body, { idempotencyKey } = {}) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}${route}`, {
      method,
      headers: {
        "WLT-Api-Key": KEY,
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    }).catch((err) => ({ ok: false, status: 0, text: async () => String(err), headers: new Headers() }));
    if (res.ok) return res.json();
    const text = await res.text();
    const retryable = res.status === 0 || res.status === 429 || res.status >= 500 || res.status === 404;
    // Capacity refusals (429) can last as long as another world takes to finish, so keep waiting.
    if (retryable && attempt < (res.status === 429 ? 120 : 8)) {
      const wait = Number(res.headers.get("retry-after")) * 1000 || Math.min(60000, 2000 * 2 ** attempt);
      log(`  ${method} ${route} -> HTTP ${res.status}, retrying in ${Math.round(wait / 1000)}s`);
      await sleep(wait + Math.random() * 1000);
      continue;
    }
    throw Object.assign(new Error(`${method} ${route} -> HTTP ${res.status}: ${text.slice(0, 2000)}`), {
      status: res.status,
    });
  }
}

async function waitOperation(id, label) {
  let last = "";
  for (;;) {
    const op = await api("GET", `/operations/${id}`);
    if (op.done) {
      if (op.error) throw new Error(`${label} failed: ${JSON.stringify(op.error)}`);
      return op;
    }
    const state = JSON.stringify(op.metadata?.state ?? op.metadata?.progress ?? "running");
    if (state !== last) log(`  ${label}: ${state}`);
    last = state;
    await sleep(10000);
  }
}

async function download(url, file) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download ${url.split("?")[0]} -> HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
  return buf;
}

async function freshUrl(assetRef) {
  // Output URLs expire; asking for a read URL by asset id always works.
  if (!assetRef?.assetId) return assetRef?.url;
  try {
    const r = await api("POST", `/assets/${assetRef.assetId}:createReadUrl`);
    return r.readUrl ?? assetRef.url;
  } catch {
    return assetRef.url;
  }
}

// ---------- a task step that is submitted once and then only polled ----------
async function step(run, name, buildRequest, { task, onDone }) {
  run.steps ??= {};
  const rec = (run.steps[name] ??= {});
  if (rec.done) return rec;
  if (!rec.operationId) {
    const body = await buildRequest();
    rec.idempotencyKey ??= `${run.id}-${name}-${Date.now()}`;
    rec.task = task;
    rec.submittedAt = new Date().toISOString();
    rec.request = redactRequest(body);
    saveRuns();
    let op;
    try {
      op = await api("POST", `/tasks:${task}`, body, { idempotencyKey: rec.idempotencyKey });
    } catch (err) {
      // Only a definitive client refusal (e.g. 402) means no task exists, so the next run needs a fresh key.
      // After network/5xx/404/408/409/429 the first POST may have been accepted: keep the key so a resume
      // gets the original operation back instead of paying for a second one.
      if (err.status >= 400 && err.status < 500 && ![404, 408, 409, 429].includes(err.status)) {
        delete rec.idempotencyKey;
        delete rec.submittedAt;
        delete rec.request;
        saveRuns();
      }
      throw err;
    }
    rec.operationId = op.id;
    saveRuns();
    log(`  ${name}: submitted ${task} -> operation ${op.id}`);
  }
  const op = await waitOperation(rec.operationId, name);
  rec.finishedAt = new Date().toISOString();
  rec.response = stripSignedUrls(op.response);
  rec.done = true;
  if (onDone) await onDone(rec);
  saveRuns();
  return rec;
}

// Output URLs are short-lived signed links: keep only asset ids in the committed record.
function stripSignedUrls(v) {
  return JSON.parse(JSON.stringify(v, (k, x) => (k === "url" ? undefined : x)));
}

// Inline base64 images are dropped from the recorded request (they are the committed photos).
function redactRequest(body) {
  return JSON.parse(
    JSON.stringify(body, (k, v) => (k === "base64" ? `<inline ${Math.round((v.length * 3) / 4 / 1024)} KiB>` : v)),
  );
}

// ---------- geometry ----------
function medianSceneDepth(exrBuffer) {
  const exr = new EXRLoader().setDataType(THREE.FloatType).parse(exrBuffer.buffer.slice(exrBuffer.byteOffset));
  const { width, height, data } = exr;
  const channels = data.length / (width * height);
  const vals = [];
  // Central 60% of the image, every 4th pixel.
  for (let y = Math.floor(height * 0.2); y < height * 0.8; y += 4) {
    for (let x = Math.floor(width * 0.2); x < width * 0.8; x += 4) {
      const v = data[(y * width + x) * channels];
      if (Number.isFinite(v) && v > 0) vals.push(v);
    }
  }
  vals.sort((a, b) => a - b);
  return { median: vals[Math.floor(vals.length / 2)] ?? 3, p20: vals[Math.floor(vals.length * 0.2)] ?? 1.5 };
}

// Cameras for atlasGenerate. Atlas keeps views consistent when a camera turns about half the
// field of view or moves about a third of the scene depth, so the views stay near the photo's
// viewpoint: a wider turn left/right plus a few translated views aimed at the scene's centre.
function planTargetCameras(posedCamera, depth, layout) {
  const ext = posedCamera.extrinsics;
  if (ext.coordinateSystem && ext.coordinateSystem !== "rub") {
    throw new Error(`expected a RUB camera from images2PosedRGBD, got ${ext.coordinateSystem}`);
  }
  const p0 = new THREE.Vector3(...ext.position);
  const q0 = new THREE.Quaternion(...ext.quaternion);
  const up = new THREE.Vector3(0, 1, 0);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q0);
  const flat = fwd.clone().setY(0).normalize();
  const right = new THREE.Vector3().crossVectors(flat, up).normalize();
  const d = depth.median;
  const near = Math.min(depth.p20, d);
  const target = p0.clone().addScaledVector(fwd, d);
  const pitch = Math.asin(THREE.MathUtils.clamp(fwd.y, -1, 1));

  const cams = [];
  const add = (pos, look) => {
    const o = new THREE.Object3D();
    o.position.copy(pos);
    o.up.copy(up);
    o.lookAt(look); // Object3D.lookAt points +Z at the target; turn it around for a RUB camera.
    o.rotateY(Math.PI);
    cams.push({
      extrinsics: {
        position: pos.toArray().map((v) => +v.toFixed(5)),
        quaternion: o.quaternion.toArray().map((v) => +v.toFixed(6)),
        coordinateSystem: "rub",
      },
      intrinsics: posedCamera.intrinsics,
    });
  };
  const yawDir = (deg) => {
    const dir = flat.clone().applyAxisAngle(up, THREE.MathUtils.degToRad(-deg));
    dir.y = Math.tan(pitch);
    return dir.normalize();
  };
  const step = Math.min(d / 3, near * 0.6);
  // Turns from (almost) the photo's position: small sideways offsets give depth a baseline.
  for (const deg of layout.turns) {
    const pos = p0.clone().addScaledVector(right, Math.sign(deg) * step * 0.25);
    add(pos, pos.clone().addScaledVector(yawDir(deg), d));
  }
  // Sideways and forward moves aimed at the scene centre.
  add(p0.clone().addScaledVector(right, -step), target);
  add(p0.clone().addScaledVector(right, step), target);
  add(p0.clone().addScaledVector(flat, step * 0.8), target);
  add(p0.clone().addScaledVector(flat, step * 0.5).addScaledVector(right, -step * 0.7), target);
  add(p0.clone().addScaledVector(flat, step * 0.5).addScaledVector(right, step * 0.7), target);
  add(p0.clone().addScaledVector(up, step * 0.5).addScaledVector(flat, -step * 0.3), target);
  return cams;
}

// ---------- main ----------
const runsDoc = readJson(RUNS_FILE, { note: "", runs: {} });
function saveRuns() {
  runsDoc.updatedAt = new Date().toISOString();
  writeJson(RUNS_FILE, runsDoc);
}

async function generateScene(scene) {
  if (scene.frames) return generateMultiPhotoScene(scene);
  const run = (runsDoc.runs[scene.id] ??= { id: scene.id });
  delete run.lastError;
  run.sourcePhotos = scene.photos;
  run.mode = run.mode ?? (DRAFT ? "draft" : "refined");
  const outDir = path.join(WORLDS_DIR, scene.id);
  const photoFile = path.join(PHOTO_DIR, scene.photos[0]);
  log(`scene ${scene.id}: ${scene.title} (${scene.photos[0]})`);

  // 1. Pose the source photo.
  const pose = await step(
    run,
    "pose",
    async () => ({
      frames: [{ imageAsset: { base64: fs.readFileSync(photoFile).toString("base64") } }],
      targetResolution: GRID,
    }),
    { task: "images2PosedRGBD" },
  );
  const frame0 = pose.response.frames[0];

  // 2. Generate views around the photo.
  if (!run.depthStats) {
    const exr = await download(await freshUrl(frame0.depth.depthAsset), path.join(outDir, "_depth0.exr"));
    run.depthStats = medianSceneDepth(exr);
    fs.rmSync(path.join(outDir, "_depth0.exr"));
    saveRuns();
    log(`  depth: median ${run.depthStats.median.toFixed(2)}, p20 ${run.depthStats.p20.toFixed(2)}`);
  }
  const contextFrame = {
    imageAsset: { assetId: frame0.imageAsset.assetId },
    depth: { depthAsset: { assetId: frame0.depth.depthAsset.assetId } },
    camera: frame0.camera,
  };
  const views = await step(
    run,
    "views",
    async () => ({
      contextFrames: [contextFrame],
      targetCameras: planTargetCameras(frame0.camera, run.depthStats, scene.layout ?? { turns: [-40, -20, 20, 40] }),
      prompt: scene.prompt,
      returnDepth: true,
    }),
    { task: "atlasGenerate" },
  );

  if (STOP_AFTER_VIEWS) {
    await saveViewImages(run, scene, outDir, frame0, views);
    log(`  views ready for review in public/worlds/${scene.id}/views (stopping before splats)`);
    return;
  }

  // 3. Reconstruct splats from the photo + generated views. Views that disagree with the others
  // (listed by index in scenes.json "dropViews", 1 = first generated view) are left out.
  const worldCount = Object.values(runsDoc.runs).filter((r) => r.steps?.splats?.operationId).length;
  if (!run.steps?.splats?.operationId && worldCount >= MAX_WORLDS) {
    throw new Error(`world budget reached (${worldCount}/${MAX_WORLDS}); not submitting ${scene.id}`);
  }
  const posedFrames = [
    contextFrame,
    ...views.response.frames
      .filter((f, i) => f.depth?.depthAsset && !(scene.dropViews ?? []).includes(i + 1))
      .map((f) => ({
        imageAsset: { assetId: f.imageAsset.assetId },
        depth: { depthAsset: { assetId: f.depth.depthAsset.assetId } },
        camera: f.camera,
      })),
  ];
  const splats = await step(
    run,
    "splats",
    async () => ({
      posedFrames,
      prompt: views.response.promptUsed ?? scene.prompt,
      ...(run.mode === "draft" ? { refine: false } : {}),
    }),
    { task: "posedImages2Splats" },
  );
  run.priceCredits = run.mode === "draft" ? PRICE_CREDITS.posedImages2SplatsDraft : PRICE_CREDITS.posedImages2Splats;

  // 4. Download assets.
  await saveSplat(run, scene, outDir, splats.response);
  await saveViewImages(run, scene, outDir, frame0, views);
  run.cameras = [frame0.camera, ...views.response.frames.map((f) => f.camera)];
  run.promptUsed = views.response.promptUsed;
  run.completedAt ??= new Date().toISOString();
  saveRuns();
}

// Multi-photo scene: many overlapping real photos of ONE place become ONE world. All frames are
// posed jointly in a single images2PosedRGBD call (one shared coordinate frame, bundle-adjusted
// with refinePoses), atlasGenerate is skipped because the real photos already give the views, and
// every posed frame goes into one posedImages2Splats run. --draft runs the $0.50 draft on at most
// 32 evenly spaced frames as a geometry check; a run without --draft makes the refined world from
// all frames and replaces the draft. scene.frames are paths under public/ (committed photos).
async function generateMultiPhotoScene(scene) {
  const run = (runsDoc.runs[scene.id] ??= { id: scene.id });
  delete run.lastError;
  run.sourcePhotos = scene.frames;
  const outDir = path.join(WORLDS_DIR, scene.id);
  log(`scene ${scene.id}: ${scene.title} (${scene.frames.length} photos, one world)`);
  if (scene.frames.length < 2 || scene.frames.length > 64) {
    throw new Error(`a multi-photo scene needs 2-64 frames (images2PosedRGBD limit), got ${scene.frames.length}`);
  }

  // 1. Upload each photo once as a project asset (one inline request each, so no request is huge).
  run.uploads ??= {};
  for (const [i, rel] of scene.frames.entries()) {
    if (run.uploads[rel]) continue;
    const bytes = fs.readFileSync(path.join(ROOT, "public", rel));
    const digest = crypto.createHash("sha256").update(bytes).digest("hex").slice(0, 16);
    const a = await api(
      "POST",
      "/assets",
      { asset: { displayName: path.basename(rel), base64: bytes.toString("base64") } },
      { idempotencyKey: `${scene.id}-upload-${digest}` },
    );
    run.uploads[rel] = a.id;
    saveRuns();
    if ((i + 1) % 16 === 0 || i + 1 === scene.frames.length) log(`  uploaded ${i + 1}/${scene.frames.length} photos`);
  }

  // 2. Pose all photos together.
  const pose = await step(
    run,
    "pose",
    async () => ({
      frames: scene.frames.map((rel) => ({ imageAsset: { assetId: run.uploads[rel] } })),
      targetResolution: GRID,
      refinePoses: true,
    }),
    { task: "images2PosedRGBD" },
  );
  const frames = pose.response.frames;
  run.poseRefinementAccepted = pose.response.poseRefinementAccepted ?? null;
  run.cameras = frames.map((f) => f.camera);
  // The viewer opens at the camera of scene.startFrame; its depth sets the orbit pivot and walk speed.
  const startIndex = scene.startFrame ?? 0;
  if (!run.depthStats || run.startFrame !== startIndex) {
    const exr = await download(await freshUrl(frames[startIndex].depth.depthAsset), path.join(outDir, "_depth0.exr"));
    run.depthStats = medianSceneDepth(exr);
    fs.rmSync(path.join(outDir, "_depth0.exr"));
    log(`  depth: median ${run.depthStats.median.toFixed(2)}, p20 ${run.depthStats.p20.toFixed(2)}`);
  }
  run.startFrame = startIndex;
  saveRuns();
  const posed = frames
    .filter((f) => f.depth?.depthAsset)
    .map((f) => ({
      imageAsset: { assetId: f.imageAsset.assetId },
      depth: { depthAsset: { assetId: f.depth.depthAsset.assetId } },
      camera: f.camera,
    }));
  if (posed.length < frames.length) log(`  ${frames.length - posed.length} frame(s) came back without depth; left out`);

  // 3. One splat from all posed photos (draft: at most 32, evenly spaced).
  const name = DRAFT ? "splatsDraft" : "splats";
  const worldCount = Object.values(runsDoc.runs).filter((r) => r.steps?.splats?.operationId).length;
  if (!DRAFT && !run.steps?.splats?.operationId && worldCount >= MAX_WORLDS) {
    throw new Error(`world budget reached (${worldCount}/${MAX_WORLDS}); not submitting ${scene.id}`);
  }
  const subset =
    DRAFT && posed.length > 32
      ? Array.from({ length: 32 }, (_, i) => posed[Math.round((i * (posed.length - 1)) / 31)])
      : posed;
  const splats = await step(
    run,
    name,
    async () => ({ posedFrames: subset, ...(scene.prompt ? { prompt: scene.prompt } : {}), ...(DRAFT ? { refine: false } : {}) }),
    { task: "posedImages2Splats" },
  );
  run.mode = run.steps.splats?.done ? "refined" : "draft";
  run.priceCredits =
    (run.steps.splatsDraft?.done ? PRICE_CREDITS.posedImages2SplatsDraft : 0) +
    (run.steps.splats?.done ? PRICE_CREDITS.posedImages2Splats : 0);
  const previousSplat = run.files?.splat;
  await saveSplat(run, scene, outDir, splats.response);
  if (!run.completedAt || run.files.splat !== previousSplat) run.completedAt = new Date().toISOString();
  saveRuns();
}

// Downloads the largest splat that is still under the size cap into public/worlds/<scene>/.
// A refined result replaces an earlier draft of the same scene; otherwise a saved splat is kept.
async function saveSplat(run, scene, outDir, response) {
  run.files ??= {};
  const choices = Object.entries(response.refinedSplats ?? {})
    .map(([count, a]) => ({ count: Number(count), asset: a }))
    .sort((a, b) => a.count - b.count);
  if (response.draftSplat) choices.push({ count: 0, asset: response.draftSplat, draft: true });
  const isRefined = choices.some((c) => !c.draft);
  const savedDraft = run.files.splat?.endsWith("/world-draft.spz");
  if (run.files.splat && !(savedDraft && isRefined)) return;
  run.splatOptions = choices.map((c) => ({ count: c.count || null, assetId: c.asset.assetId, draft: !!c.draft }));
  const previous = run.files.splat;
  delete run.files.splat;
  for (const c of [...choices].reverse()) {
    const url = await freshUrl(c.asset);
    const head = await fetch(url, { method: "HEAD" }).catch(() => null);
    const size = Number(head?.headers.get("content-length") ?? 0);
    if (size && size > MAX_DOWNLOAD_BYTES) {
      log(`  splat ${c.count} is ${(size / 1e6).toFixed(1)} MB, too big to commit`);
      run.remoteSplat = { count: c.count, assetId: c.asset.assetId, bytes: size };
      continue;
    }
    const name = `world-${c.draft ? "draft" : c.count}.spz`;
    const buf = await download(url, path.join(outDir, name));
    run.files.splat = `worlds/${scene.id}/${name}`;
    run.splatCount = c.count || null;
    run.splatBytes = buf.length;
    log(`  saved ${name} (${(buf.length / 1e6).toFixed(1)} MB)`);
    break;
  }
  if (!run.files.splat) {
    run.files.splat = previous;
    log("  no splat under the size cap; viewer will need the remote URL");
  } else if (previous && previous !== run.files.splat) {
    fs.rmSync(path.join(WORLDS_DIR, "..", previous), { force: true });
  }
  saveRuns();
}

// The viewer starts at the camera that took the photo (Atlas worlds share the cameras' RUB, Y-up
// frame) and orbits around the scene's median depth along its view direction.
function startCamera(run) {
  const cam = run.cameras?.[run.startFrame ?? 0];
  if (!cam) return undefined;
  const { position, quaternion } = cam.extrinsics;
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion(...quaternion));
  const pivot = new THREE.Vector3(...position).addScaledVector(fwd, (run.depthStats?.median ?? 3) * 0.6);
  return {
    position,
    quaternion,
    fov: +THREE.MathUtils.radToDeg(2 * Math.atan(cam.intrinsics.height / (2 * cam.intrinsics.fy))).toFixed(2),
    orbitTarget: pivot.toArray().map((v) => +v.toFixed(4)),
    sceneDepth: run.depthStats?.median,
  };
}

// view-00 is the posed source photo, view-01.. are the Atlas-generated views.
async function saveViewImages(run, scene, outDir, frame0, views) {
  run.files ??= {};
  if (run.files.views) return;
  const files = [];
  const all = [frame0, ...views.response.frames];
  for (let i = 0; i < all.length; i++) {
    const name = `views/view-${String(i).padStart(2, "0")}.jpg`;
    await download(await freshUrl(all[i].imageAsset), path.join(outDir, name));
    files.push(`worlds/${scene.id}/${name}`);
  }
  run.files.views = files;
  saveRuns();
}

function buildManifest(scenesDoc) {
  const scenes = scenesDoc.scenes
    .filter((s) => runsDoc.runs[s.id]?.files?.splat)
    .map((s) => {
      const r = runsDoc.runs[s.id];
      const photos = s.frames ?? s.photos.map((p) => `photos/${p}`);
      const thumbnail = photos[s.startFrame ?? 0];
      return {
        id: s.id,
        title: s.title,
        group: s.group,
        description: s.description,
        // A multi-photo scene lists its committed frames, start frame first; a one-photo scene its track photo.
        photos: [thumbnail, ...photos.filter((p) => p !== thumbnail)],
        related: (s.related ?? []).map((p) => `photos/${p}`),
        splat: r.files.splat,
        views: r.files.views ?? [],
        thumbnail,
        ...(s.frames ? { united: true, credit: s.credit } : {}),
        camera: startCamera(r),
        atlas: {
          mode: r.mode,
          splatCount: r.splatCount,
          operations: Object.fromEntries(Object.entries(r.steps ?? {}).map(([k, v]) => [k, v.operationId])),
        },
      };
    });
  // Scenes without a world yet are listed so the viewer can show them as not generated.
  const pending = scenesDoc.scenes
    .filter((s) => !runsDoc.runs[s.id]?.files?.splat)
    .map((s) => {
      const err = runsDoc.runs[s.id]?.lastError ?? "";
      const reason = /CREDITS_UNAVAILABLE|HTTP 402/.test(err) ? "Not generated yet: Atlas credits ran out" : "Not generated yet";
      return { id: s.id, title: s.title, group: s.group, thumbnail: s.frames?.[s.startFrame ?? 0] ?? `photos/${s.photos[0]}`, reason };
    });
  writeJson(path.join(WORLDS_DIR, "manifest.json"), { site: scenesDoc.site, scenes, pending });
  log(`manifest: ${scenes.length} scene(s) with worlds, ${pending.length} pending`);
}

async function main() {
  const scenesDoc = readJson(SCENES_FILE);
  if (!flag("manifest-only")) {
    KEY = loadKey();
    const todo = scenesDoc.scenes.filter((s) => !ONLY || ONLY.includes(s.id));
    const failures = [];
    // A few scenes in flight at once; Atlas caps open tasks per account and we honour 429s.
    const queue = [...todo];
    const workers = Array.from({ length: Number(opt("concurrency") ?? 3) }, async () => {
      while (queue.length) {
        const s = queue.shift();
        try {
          await generateScene(s);
        } catch (err) {
          failures.push(s.id);
          (runsDoc.runs[s.id] ??= { id: s.id }).lastError = String(err.message ?? err).slice(0, 1500);
          saveRuns();
          log(`scene ${s.id} FAILED: ${err.message ?? err}`);
        }
      }
    });
    await Promise.all(workers);
    if (failures.length) process.exitCode = 1;
  }
  buildManifest(scenesDoc);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
