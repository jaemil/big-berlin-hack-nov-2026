import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { SparkControls, SparkRenderer, SplatMesh } from "@sparkjsdev/spark";

const BASE = import.meta.env.BASE_URL;
const asset = (p) => (/^https?:\/\//.test(p) ? p : `${BASE}${p.replace(/^\//, "")}`);

// ?lowpower is for software WebGL (headless browsers, VMs), where a full-detail frame takes
// seconds: it renders a level-of-detail subset of the splats and only a few frames per change.
const LOW_POWER = new URLSearchParams(location.search).has("lowpower");

const $ = (id) => document.getElementById(id);
const canvas = $("viewport");

// ---------- three.js + Spark setup ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x0d1117, 1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.01, 1000);
let sparkDirty = false;
const spark = new SparkRenderer({
  renderer,
  // Spark sorts splats in a worker; it asks for a redraw when a new sort order is ready.
  onDirty: () => {
    sparkDirty = true;
  },
  ...(LOW_POWER ? { enableLod: true, lodSplatCount: 150000 } : {}),
});
scene.add(spark);

const walk = new SparkControls({ canvas });
const orbit = new OrbitControls(camera, canvas);
orbit.enableDamping = true;
orbit.enabled = false;

const state = { scenes: [], pending: [], index: -1, mesh: null, loaded: false, mode: "walk", token: 0 };
window.__siteViewer = state;

function resize() {
  const { clientWidth: w, clientHeight: h } = canvas;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas);

// Atlas worlds live in the same Y-up frame as the cameras Atlas estimated, so the viewer starts
// exactly where the source photo was taken, looking the same way, with the photo's field of view.
function resetView() {
  const s = state.scenes[state.index];
  const start = s?.camera ?? {};
  camera.fov = start.fov ?? 60;
  camera.updateProjectionMatrix();
  camera.position.fromArray(start.position ?? [0, 0, 0]);
  if (start.quaternion) camera.quaternion.fromArray(start.quaternion);
  else camera.quaternion.identity();
  orbit.target.fromArray(start.orbitTarget ?? [0, 0, -2.5]);
  const depth = start.sceneDepth ?? 3;
  walk.fpsMovement.moveSpeed = Math.max(0.6, depth / 4);
  orbit.minDistance = depth * 0.05;
  orbit.maxDistance = depth * 2;
  if (state.mode === "orbit") orbit.update();
  invalidate();
}

function setMode(mode) {
  state.mode = mode;
  document.body.classList.toggle("mode-walk", mode === "walk");
  document.body.classList.toggle("mode-orbit", mode === "orbit");
  $("mode-walk").classList.toggle("active", mode === "walk");
  $("mode-orbit").classList.toggle("active", mode === "orbit");
  walk.fpsMovement.enable = mode === "walk";
  walk.pointerControls.enable = mode === "walk";
  orbit.enabled = mode === "orbit";
  resetView();
}

// ---------- UI ----------
function renderSceneList() {
  const list = $("scene-list");
  list.innerHTML = "";
  state.scenes.forEach((s, i) => {
    const btn = document.createElement("button");
    btn.className = "scene-card";
    btn.dataset.sceneId = s.id;
    const img = document.createElement("img");
    img.src = asset(s.thumbnail ?? s.photos[0]);
    img.alt = "";
    img.loading = "lazy";
    const txt = document.createElement("div");
    const t = document.createElement("div");
    t.className = "t";
    t.innerHTML = `<span class="num">${i + 1}</span>`;
    t.append(s.title);
    const m = document.createElement("div");
    m.className = "m";
    const n = 1 + (s.related?.length ?? 0);
    m.textContent = s.united
      ? `${s.group} · ${s.photos.length} real photos → one world`
      : `${s.group} · ${n} photo${n === 1 ? "" : "s"} in group`;
    if (s.united) btn.classList.add("united");
    txt.append(t, m);
    btn.append(img, txt);
    btn.addEventListener("click", () => selectScene(i));
    list.append(btn);
  });
  for (const s of state.pending) {
    const card = document.createElement("div");
    card.className = "scene-card pending";
    card.dataset.pendingId = s.id;
    card.title = s.reason;
    const img = document.createElement("img");
    img.src = asset(s.thumbnail);
    img.alt = "";
    img.loading = "lazy";
    const txt = document.createElement("div");
    const t = document.createElement("div");
    t.className = "t";
    t.textContent = s.title;
    const m = document.createElement("div");
    m.className = "m";
    m.textContent = s.reason;
    txt.append(t, m);
    card.append(img, txt);
    list.append(card);
  }
}

// Photo panel tabs: the photo the world was generated from (all photos of a united world), the views
// Atlas generated around it, and the other example photos of the same kind of place (same checklist group).
const TABS = {
  source: { label: (s) => (s.photos.length > 1 ? `Source photos (${s.photos.length})` : "Source photo"), list: (s) => s.photos },
  views: { label: (s) => `Atlas views (${s.views?.length ?? 0})`, list: (s) => s.views ?? [] },
  related: { label: (s) => `Photo group (${s.related?.length ?? 0})`, list: (s) => s.related ?? [] },
};
let activeTab = "source";

function openLightbox(src) {
  $("lightbox-img").src = src;
  $("lightbox").showModal();
}

function renderSources(s) {
  if (TABS[activeTab].list(s).length === 0) activeTab = "source";
  document.querySelectorAll(".tabs button").forEach((b) => {
    const tab = TABS[b.dataset.tab];
    b.textContent = tab.label(s);
    b.classList.toggle("active", b.dataset.tab === activeTab);
    b.setAttribute("aria-selected", String(b.dataset.tab === activeTab));
    b.hidden = tab.list(s).length === 0;
  });
  const box = $("source-photos");
  box.innerHTML = "";
  box.dataset.tab = activeTab;
  TABS[activeTab].list(s).forEach((p, i) => {
    const img = document.createElement("img");
    img.src = asset(p);
    img.loading = "lazy";
    img.alt = `${TABS[activeTab].label(s)} ${i + 1} for ${s.title}`;
    if (activeTab === "source" && i === 0) img.className = "primary";
    img.title = p.split("/").pop();
    img.addEventListener("click", () => openLightbox(img.src));
    box.append(img);
  });
  const notes = {
    source: [s.description, s.credit].filter(Boolean).join(" "),
    views:
      "View 00 is the posed photo; the rest are new viewpoints Atlas generated around it, reconstructed together into the 3D world.",
    related: "Other example photos of this kind of place from the track data (different houses, not used for this world).",
  };
  $("scene-desc").textContent = notes[activeTab];
}

document.querySelectorAll(".tabs button").forEach((b) =>
  b.addEventListener("click", () => {
    activeTab = b.dataset.tab;
    renderSources(state.scenes[state.index]);
  }),
);
$("sources-toggle").addEventListener("click", () => {
  const collapsed = $("sources").classList.toggle("collapsed");
  $("sources-toggle").textContent = collapsed ? "+" : "–";
  $("sources-toggle").title = collapsed ? "Show photos" : "Hide photos";
});

function setStatus(loaded, error) {
  state.loaded = loaded;
  document.body.dataset.loaded = String(loaded);
  $("loading").hidden = loaded || !!error;
  $("error").hidden = !error;
  if (error) $("error").textContent = error;
}

async function selectScene(i) {
  if (i < 0 || i >= state.scenes.length) return;
  const s = state.scenes[i];
  const token = ++state.token;
  state.index = i;
  document.body.dataset.sceneId = s.id;
  document.querySelectorAll(".scene-card").forEach((el, j) => el.classList.toggle("active", j === i));
  $("scene-kicker").textContent = `Scene ${i + 1} of ${state.scenes.length} · ${s.group}`;
  $("scene-title").textContent = s.title;
  renderSources(s);
  setStatus(false);
  history.replaceState(null, "", `#${s.id}`);

  if (state.mesh) {
    scene.remove(state.mesh);
    state.mesh.dispose();
    state.mesh = null;
  }
  resetView();

  try {
    const mesh = new SplatMesh({ url: asset(s.splat), ...(LOW_POWER ? { lod: true } : {}) });
    await mesh.initialized;
    if (token !== state.token) {
      mesh.dispose();
      return;
    }
    scene.add(mesh);
    state.mesh = mesh;
    invalidate();
    setStatus(true);
  } catch (err) {
    if (token !== state.token) return;
    console.error(err);
    setStatus(false, `Could not load the 3D world for "${s.title}": ${err?.message ?? err}`);
  }
}

$("mode-walk").addEventListener("click", () => setMode("walk"));
$("mode-orbit").addEventListener("click", () => setMode("orbit"));
$("reset-view").addEventListener("click", resetView);
window.addEventListener("hashchange", () => {
  const i = state.scenes.findIndex((s) => `#${s.id}` === location.hash);
  if (i >= 0 && i !== state.index) selectScene(i);
});
window.addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLInputElement) return;
  const n = Number.parseInt(e.key, 10);
  if (n >= 1 && n <= 9) selectScene(n - 1);
});

// ---------- main loop ----------
// Render on demand: keep drawing while the camera moves and for a short settle period after
// (Spark re-sorts splats asynchronously), then only when Spark reports new sort/LoD results.
const lastView = new THREE.Matrix4();
let settleUntil = 0;
let settleFrames = 0;
state.frames = 0;
function invalidate() {
  settleUntil = LOW_POWER ? 0 : performance.now() + 1500;
  settleFrames = LOW_POWER ? 4 : 12;
}
state.invalidate = invalidate;
canvas.addEventListener("pointerdown", invalidate);
window.addEventListener("keydown", invalidate);
canvas.addEventListener("wheel", invalidate, { passive: true });
new ResizeObserver(invalidate).observe(canvas);

renderer.setAnimationLoop(() => {
  if (state.mode === "walk") walk.update(camera);
  else orbit.update();
  camera.updateMatrixWorld();
  const view = camera.matrixWorld.clone().multiply(camera.projectionMatrix);
  if (!view.equals(lastView)) {
    lastView.copy(view);
    invalidate();
  }
  const idle = performance.now() > settleUntil && settleFrames <= 0;
  if (idle && !sparkDirty) return;
  sparkDirty = false;
  settleFrames--;
  state.frames++;
  renderer.render(scene, camera);
});

async function boot() {
  resize();
  setMode("walk");
  try {
    const res = await fetch(asset("worlds/manifest.json"));
    if (!res.ok) throw new Error(`manifest.json: HTTP ${res.status}`);
    const manifest = await res.json();
    state.scenes = (manifest.scenes ?? []).filter((s) => s.splat);
    state.pending = manifest.pending ?? [];
    $("site-note").textContent = manifest.site?.note ?? "";
    if (!state.scenes.length) throw new Error("No generated worlds yet. Run `npm run generate` first.");
    renderSceneList();
    const fromHash = state.scenes.findIndex((s) => `#${s.id}` === location.hash);
    selectScene(fromHash >= 0 ? fromHash : 0);
  } catch (err) {
    $("scene-title").textContent = "No scenes";
    setStatus(false, String(err?.message ?? err));
  }
}
boot();
