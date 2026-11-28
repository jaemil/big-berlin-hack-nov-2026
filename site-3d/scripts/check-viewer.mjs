#!/usr/bin/env node
// Smoke check for the viewer (headless Chromium via Playwright):
//   1. the page loads and lists the generated scenes,
//   2. the first scene renders a non-blank canvas (screenshot saved),
//   3. clicking another scene switches the viewer to it (title, active card, splats loaded).
// Headless Chromium renders WebGL in software, so the viewer runs with ?lowpower (a
// level-of-detail subset of the splats, few frames per change).
// Usage: node scripts/check-viewer.mjs [viewer-url] [screenshot-dir] [--first <sceneId>] [--no-switch]
//   --first      also check that this scene is listed (and opens) first
//   --no-switch  skip step 3, so only one world is rendered (software WebGL is slow)
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const argv = process.argv.slice(2);
const firstAt = argv.indexOf("--first");
const expectFirst = firstAt >= 0 ? argv[firstAt + 1] : undefined;
if (firstAt >= 0 && (!expectFirst || expectFirst.startsWith("--"))) {
  console.error("usage: check-viewer.mjs [viewer-url] [screenshot-dir] [--first <sceneId>] [--no-switch]\n--first needs a scene id");
  process.exit(2);
}
const noSwitch = argv.includes("--no-switch");
const positional = argv.filter((a, i) => !a.startsWith("--") && (firstAt < 0 || i !== firstAt + 1));
const base = positional[0] ?? "http://127.0.0.1:4173/";
const url = new URL(base);
url.searchParams.set("lowpower", ""); // render only a few frames after each change
const outDir = path.resolve(positional[1] ?? "check-output");
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 800, height: 450 }, deviceScaleFactor: 1 });
page.setDefaultTimeout(600000);
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

// Luminance spread and share of non-background pixels of a screenshot of the 3D canvas,
// measured in the page itself from the PNG Playwright captured (what is actually on screen).
async function screenshotStats(png) {
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = 160;
    c.height = Math.round((160 * img.height) / img.width);
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let lit = 0;
    let sum = 0;
    let sumSq = 0;
    const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      sum += l;
      sumSq += l * l;
      if (Math.abs(d[i] - 13) + Math.abs(d[i + 1] - 17) + Math.abs(d[i + 2] - 23) > 30) lit++;
    }
    const mean = sum / n;
    return { litFraction: lit / n, stddev: Math.sqrt(Math.max(0, sumSq / n - mean * mean)) };
  }, png.toString("base64"));
}

const sceneLoaded = (id) =>
  page.waitForFunction((sid) => document.body.dataset.sceneId === sid && document.body.dataset.loaded === "true", id);

let failed = false;
const fail = (msg) => {
  failed = true;
  console.log(`FAIL ${msg}`);
};
try {
  await page.goto(url.href, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".scene-card[data-scene-id]");
  const ids = await page.$$eval(".scene-card[data-scene-id]", (els) => els.map((e) => e.dataset.sceneId));
  const pending = await page.$$eval(".scene-card.pending", (els) => els.map((e) => e.dataset.pendingId));
  console.log(`scenes: ${ids.join(", ")}${pending.length ? ` (not generated: ${pending.join(", ")})` : ""}`);

  // Waits until the 3D canvas shows a non-blank picture, then saves a full-page screenshot.
  const canvas = page.locator("#viewport");
  async function expectRendered(id, shotName) {
    const start = Date.now();
    let stats = { litFraction: 0, stddev: 0 };
    for (let i = 0; i < 24; i++) {
      stats = await screenshotStats(await canvas.screenshot({ type: "png" }));
      if (stats.litFraction > 0.5 && stats.stddev > 10) break;
      await page.waitForTimeout(5000);
    }
    const shot = path.join(outDir, shotName);
    await page.screenshot({ path: shot });
    const ok = stats.litFraction > 0.5 && stats.stddev > 10;
    if (!ok) fail(`${id} canvas looks blank`);
    console.log(
      `${ok ? "PASS" : "FAIL"} render ${id}: lit=${stats.litFraction.toFixed(2)} stddev=${stats.stddev.toFixed(1)} ` +
        `(${Math.round((Date.now() - start) / 1000)}s) -> ${shot}`,
    );
  }

  if (expectFirst) {
    if (ids[0] !== expectFirst) fail(`first scene is ${ids[0]}, expected ${expectFirst}`);
    else console.log(`PASS ${expectFirst} is listed first`);
  }

  // 1-2. First scene renders.
  await sceneLoaded(ids[0]);
  await expectRendered(ids[0], `scene-1-${ids[0]}.png`);

  // 3. Scene switching via the sidebar.
  if (noSwitch) console.log("skip switch (--no-switch)");
  else if (ids.length < 2) fail("only one scene, cannot test switching");
  else {
    const target = ids[ids.length - 1];
    const before = await page.textContent("#scene-title");
    await page.click(`.scene-card[data-scene-id="${target}"]`);
    await sceneLoaded(target);
    const after = await page.textContent("#scene-title");
    const active = await page.getAttribute(".scene-card.active", "data-scene-id");
    const hash = await page.evaluate(() => location.hash);
    const switched = after !== before && active === target && hash === `#${target}`;
    if (!switched) fail(`switch to ${target}: title "${after}", active ${active}, hash ${hash}`);
    else console.log(`PASS switch ${ids[0]} -> ${target}: title "${after}", splats loaded`);
    await expectRendered(target, `scene-2-${target}-switched.png`);
  }
} catch (err) {
  fail(err.message);
  await page.screenshot({ path: path.join(outDir, "failure.png") }).catch(() => {});
}
if (errors.length) console.log(`page errors:\n  ${errors.join("\n  ")}`);
await browser.close();
process.exit(failed ? 1 : 0);
