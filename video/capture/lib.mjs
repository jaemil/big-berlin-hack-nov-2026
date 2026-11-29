// Screen capture helpers for the demo video.
// Each scene drives the real app with Playwright and records it through the Chrome DevTools
// screencast (sharp JPEG frames, not Playwright's low-bitrate video). Frames are stitched into a
// constant 30 fps MP4 with ffmpeg. Next to every clip we write a JSON with its duration and named
// marks (seconds into the clip), so the Remotion scenes can time zooms and callouts to what
// happened in the UI instead of to hard-coded numbers.
import { chromium } from "playwright";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Where the app really runs. */
export const SERVER = process.env.APP_URL ?? "http://localhost:3000";
/** What the browser (and so the share link in the UI) shows; resolved to SERVER by Chromium. */
export const HOST = process.env.DISPLAY_HOST ?? "plenum.energy";
export const APP = `http://${HOST}`;
export const OUT = new URL("../public/captures/", import.meta.url).pathname;
export const PROJECT = "/projects/lindenstrasse-24";

const FFMPEG = process.env.FFMPEG ?? "ffmpeg";

// A visible cursor and click ripple, since screencast frames carry no OS cursor.
// Also hides scrollbars and the dev-only data source pill.
const CURSOR_SCRIPT = `
(() => {
  const css = \`
    ::-webkit-scrollbar { width: 0 !important; height: 0 !important; }
    * { scrollbar-width: none !important; }
    .sync { visibility: hidden !important; }
    #__cap_cursor { position: fixed; z-index: 2147483647; left: 0; top: 0; width: 26px; height: 26px; pointer-events: none;
      transform: translate(-200px, -200px); transition: none; filter: drop-shadow(0 2px 3px rgb(0 0 0 / .35)); }
    #__cap_cursor svg { width: 26px; height: 26px; }
    .__cap_ripple { position: fixed; z-index: 2147483646; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 50%;
      border: 3px solid #e5672b; background: rgb(229 103 43 / .18); pointer-events: none; animation: __cap_r .55s ease-out forwards; }
    @keyframes __cap_r { from { transform: scale(.3); opacity: 1; } to { transform: scale(1.4); opacity: 0; } }
  \`;
  function mount() {
    if (document.getElementById("__cap_cursor")) return;
    const style = document.createElement("style"); style.textContent = css; document.head.appendChild(style);
    const c = document.createElement("div"); c.id = "__cap_cursor";
    c.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 2.5v17.2l4.6-4.4 3 6.6 3.1-1.4-3-6.5h6.4L4 2.5Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.body.appendChild(c);
    const p = window.__capPos; if (p) c.style.transform = \`translate(\${p[0] - 4}px, \${p[1] - 2}px)\`;
  }
  addEventListener("mousemove", e => {
    window.__capPos = [e.clientX, e.clientY];
    const c = document.getElementById("__cap_cursor"); if (c) c.style.transform = \`translate(\${e.clientX - 4}px, \${e.clientY - 2}px)\`;
  }, true);
  addEventListener("mousedown", e => {
    const r = document.createElement("div"); r.className = "__cap_ripple"; r.style.left = e.clientX + "px"; r.style.top = e.clientY + "px";
    document.body.appendChild(r); setTimeout(() => r.remove(), 700);
  }, true);
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", mount); else mount();
})();
`;

export async function launch() {
  return chromium.launch({
    headless: true,
    // The "new" headless Chromium with the real GPU via ANGLE/EGL renders the 3D scans at 60 fps;
    // the default headless shell falls back to SwiftShader (≈ 3 fps).
    channel: "chromium",
    args: [`--host-resolver-rules=MAP ${HOST} ${new URL(SERVER).hostname}:${new URL(SERVER).port || 80}`, "--ignore-gpu-blocklist", "--use-angle=gles-egl", "--enable-gpu-rasterization", "--autoplay-policy=no-user-gesture-required"],
  });
}

/** A browser context set up like the consultant's laptop (or the customer's phone with `mobile`). */
export async function newContext(browser, { mobile = false, storageState } = {}) {
  const ctx = await browser.newContext(mobile
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: false, storageState }
    : { viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1.5, storageState });
  await ctx.addInitScript(CURSOR_SCRIPT);
  await ctx.addInitScript(() => {
    try {
      if (!localStorage.getItem("plenum:profile-name")) localStorage.setItem("plenum:profile-name", JSON.stringify("M. Hopf"));
    } catch {}
  });
  return ctx;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Records one clip. `run(rec)` drives the page; `rec.mark(name)` stores the current clip time. */
export async function record(page, name, run) {
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  let t0;
  const marks = {};
  cdp.on("Page.screencastFrame", async ({ data, metadata, sessionId }) => {
    frames.push({ ts: metadata.timestamp, data: Buffer.from(data, "base64") });
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  const vp = page.viewportSize();
  const dpr = await page.evaluate(() => devicePixelRatio);
  await cdp.send("Page.startScreencast", {
    format: "jpeg", quality: 92, everyNthFrame: 1,
    maxWidth: Math.round(vp.width * dpr), maxHeight: Math.round(vp.height * dpr),
  });
  // Nudge a repaint so the clip starts with a frame.
  await page.evaluate(() => document.body.style.setProperty("--cap-nudge", String(Math.random())));
  await sleep(150);
  t0 = Date.now() / 1000;
  const rec = {
    mark(label) { marks[label] = +(Date.now() / 1000 - t0).toFixed(3); console.log(`  ${name}: ${label} @ ${marks[label]}s`); },
    now: () => Date.now() / 1000 - t0,
  };
  await run(rec);
  const end = Date.now() / 1000;
  await cdp.send("Page.stopScreencast");
  await sleep(200);
  await encode(name, frames.filter((f) => f.ts >= t0 - 0.2), t0, end, marks, page.viewportSize(), dpr);
}

async function encode(name, frames, t0, end, marks, viewport, dpr) {
  if (!frames.length) throw new Error(`${name}: no frames captured`);
  const dir = mkdtempSync(join(tmpdir(), `cap-${name}-`));
  const list = [];
  frames.forEach((f, i) => {
    const file = join(dir, `f${String(i).padStart(5, "0")}.jpg`);
    writeFileSync(file, f.data);
    const start = Math.max(f.ts, t0);
    const next = i + 1 < frames.length ? Math.max(frames[i + 1].ts, t0) : end;
    list.push(`file '${file}'`, `duration ${Math.max(0.001, next - start).toFixed(4)}`);
  });
  list.push(`file '${join(dir, `f${String(frames.length - 1).padStart(5, "0")}.jpg`)}'`);
  writeFileSync(join(dir, "list.txt"), list.join("\n"));
  mkdirSync(OUT, { recursive: true });
  const mp4 = join(OUT, `${name}.mp4`);
  const w = Math.round(viewport.width * dpr / 2) * 2, h = Math.round(viewport.height * dpr / 2) * 2;
  const r = spawnSync(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", join(dir, "list.txt"),
    "-vf", `scale=${w}:${h}:flags=lanczos,fps=30,format=yuv420p`, "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-movflags", "+faststart", mp4], { stdio: "inherit" });
  rmSync(dir, { recursive: true, force: true });
  if (r.status !== 0) throw new Error(`${name}: ffmpeg failed`);
  const duration = +(end - t0).toFixed(3);
  writeFileSync(join(OUT, `${name}.json`), JSON.stringify({ duration, width: w, height: h, viewport, fps: +(frames.length / duration).toFixed(1), marks }, null, 2) + "\n");
  console.log(`✓ ${name}.mp4  ${duration}s  ${frames.length} frames (${(frames.length / duration).toFixed(1)} fps source)`);
}

/** Runs `step(k)` with eased k from 0 to 1 over `ms` of wall-clock time. */
async function animate(ms, step) {
  const start = Date.now();
  for (;;) {
    const t = Math.min(1, (Date.now() - start) / ms);
    await step(ease(t));
    if (t >= 1) return;
    await sleep(8);
  }
}

/** Moves the visible cursor smoothly to (x, y). */
export async function glide(page, x, y, ms = 700) {
  const from = (await page.evaluate(() => window.__capPos)) ?? [x - 120, y + 160];
  await animate(ms, (k) => page.mouse.move(from[0] + (x - from[0]) * k, from[1] + (y - from[1]) * k));
}

async function center(locator) {
  await locator.scrollIntoViewIfNeeded().catch(() => {});
  const b = await locator.boundingBox();
  if (!b) throw new Error("element not visible: " + locator);
  return [b.x + b.width / 2, b.y + b.height / 2];
}

/** Glides to an element and clicks it like a person would. */
export async function clickOn(page, locator, { ms = 650, pause = 180 } = {}) {
  const [x, y] = await center(locator);
  await glide(page, x, y, ms);
  await sleep(pause);
  await page.mouse.down();
  await sleep(70);
  await page.mouse.up();
}

export async function hover(page, locator, ms = 650) {
  const [x, y] = await center(locator);
  await glide(page, x, y, ms);
}

/** Drags inside an element (e.g. to look around in the 3D viewer). */
export async function drag(page, locator, dx, dy, ms = 1400, start = [0.5, 0.5]) {
  const b = await locator.boundingBox();
  const x = b.x + b.width * start[0], y = b.y + b.height * start[1];
  await glide(page, x, y, 500);
  await page.mouse.down();
  await animate(ms, (k) => page.mouse.move(x + dx * k, y + dy * k));
  await page.mouse.up();
}

/** Holds a key (e.g. "w" to walk) for `ms`. */
export async function holdKey(page, key, ms) {
  await page.keyboard.down(key);
  await sleep(ms);
  await page.keyboard.up(key);
}

/** Types like a person. */
export async function typeSlow(page, text, delay = 70) {
  await page.keyboard.type(text, { delay });
}

/** Waits until the 3D viewer has drawn the scan (canvas present and no loading overlay). */
export async function waitForScan(page, extra = 2500) {
  await page.locator("canvas.scan-live").first().waitFor({ state: "visible", timeout: 180_000 });
  await sleep(extra);
}
