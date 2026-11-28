import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { zipSync } from "fflate";
import sharp from "sharp";
import { importWorld } from "./import-world.mjs";

test("completed API import publishes matched assets and failures preserve the active world", async t => {
  const root = await mkdtemp(path.join(tmpdir(), "world-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const pixel = await sharp({ create: { width: 8, height: 4, channels: 4, background: "#ffffff" } }).webp().toBuffer();
  const png = await sharp(pixel).png().toBuffer();
  const meta = { version: 2, count: 1, means: { mins: [0, 0, 0], maxs: [1, 1, 1], files: ["l.webp","u.webp"] },
    quats: { files: ["q.webp"] }, scales: { codebook: Array(256).fill(0), files: ["s.webp"] },
    sh0: { codebook: Array(256).fill(0), files: ["c.webp"] } };
  const sog = zipSync({ "meta.json": Buffer.from(JSON.stringify(meta)),
    ...Object.fromEntries(["l","u","q","s","c"].map(k => [k + ".webp", pixel])) });
  const matrix = [[0, 2, 4], [-2, 0, 2], [0, 0, 1]];
  const run = (scenario = "ok") => importWorld({ root, requestId: "req_fixture", key: "test-only", fetcher: async (url, opts) => {
    const target = new URL(url);
    if (target.origin !== "https://api.spaitial.ai") {
      assert.equal(opts.headers.Authorization, undefined);
      return new Response(scenario === "corrupt" ? "invalid" : sog);
    }
    assert.equal(opts.headers.Authorization, "Bearer test-only");
    if (target.pathname.endsWith("/status")) return Response.json({ status: scenario === "pending" ? "PROCESSING" : "COMPLETED" });
    if (target.pathname.endsWith("/splat")) return Response.redirect("https://storage.example/scan?signature=test");
    if (target.search) {
      assert.equal(target.search, "?download=1");
      return new Response(png, { status: scenario === "download" ? 503 : 200 });
    }
    if (target.pathname.endsWith("/floorplan")) return Response.json({ status: "READY", floorplan: {
      coordinate_system: "spaitial-world-v1", projection: "orthographic-top-down",
      image: { width_px: scenario === "dimensions" ? 12 : 8, height_px: 4, pixel_from_world_xz: matrix },
      raw_image: { width_px: 8, height_px: 4, pixel_from_world_xz: [[1,0,0],[0,1,0],[0,0,1]] },
    } });
    assert.ok(target.pathname.endsWith("/req_fixture"));
    return Response.json({ world: { title: "Fixture", output_type: "splat", splat_format: scenario === "format" ? "spz" : "sog" } });
  } });
  const manifest = await run();
  assert.deepEqual(manifest.pixelFromWorld, matrix);
  assert.deepEqual(await readFile(path.join(root, manifest.splat.slice("/worlds/".length))), Buffer.from(sog));
  const active = () => readFile(path.join(root, "active.json"), "utf8");
  const saved = await active();
  assert.doesNotMatch(saved, /test-only|signature|https:/);
  for (const scenario of ["pending", "format", "dimensions", "download", "corrupt"]) {
    await assert.rejects(run(scenario));
    assert.equal(await active(), saved);
  }
});
