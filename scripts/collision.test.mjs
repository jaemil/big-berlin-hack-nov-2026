import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { zipSync } from "fflate";
import sharp from "sharp";
import { collisionFromPly } from "./collision-mesh.mjs";
import { addCollision } from "./add-collision.mjs";
import { importWorld } from "./import-world.mjs";
import { createWalker, parseCollision } from "../lib/walk.mjs";

// A 4 m square floor in SpAItial's mesh layout (VCGLIB PLY: double xyz, rgba, quality). Mesh Y points down.
function floorPly(meshY = 1) {
  const corners = [[-2, -2], [2, -2], [2, 2], [-2, 2]], faces = [[0, 1, 2], [0, 2, 3]];
  const header = Buffer.from(`ply\nformat binary_little_endian 1.0\ncomment VCGLIB generated\nelement vertex 4\nproperty double x\nproperty double y\nproperty double z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nproperty uchar alpha\nproperty double quality\nelement face 2\nproperty list uchar int vertex_indices\nend_header\n`);
  const body = Buffer.alloc(4 * 36 + 2 * 13);
  corners.forEach(([x, z], i) => { body.writeDoubleLE(x, i * 36); body.writeDoubleLE(meshY, i * 36 + 8); body.writeDoubleLE(z, i * 36 + 16); });
  faces.forEach((face, i) => { body.writeUInt8(3, 144 + i * 13); face.forEach((v, k) => body.writeInt32LE(v, 145 + i * 13 + k * 4)); });
  return Buffer.concat([header, body]);
}
const toMesh = bytes => parseCollision(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));

test("a SpAItial mesh becomes an upright collision file the viewer can walk on", () => {
  const collision = collisionFromPly(floorPly(1));
  const mesh = toMesh(collision);
  assert.equal(mesh.indices.length, 6);
  assert.deepEqual([...mesh.positions.slice(0, 3)], [-2, -1, 2], "y and z are negated into the viewer frame");
  const walker = createWalker(mesh);
  assert.equal(walker.place(0, 0.6, 0), true);
  assert.equal(walker.feet, -1);
  assert.throws(() => collisionFromPly(Buffer.from("not a mesh")), /PLY/);
  assert.throws(() => collisionFromPly(floorPly().subarray(0, floorPly().length - 20)), /Truncated/);
});

test("world:collision adds walking to an installed world and leaves it untouched on failure", async t => {
  const root = await mkdtemp(path.join(tmpdir(), "collision-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, "abc123"));
  const manifest = { title: "Stairwell", splat: "/worlds/abc123/splat.sog", start: { position: [0, 0, 0], yaw: 0, pitch: 0 } };
  await writeFile(path.join(root, "stairwell.json"), JSON.stringify(manifest));
  const pointer = () => readFile(path.join(root, "stairwell.json"), "utf8").then(JSON.parse);

  const fetcher = status => async (url, options) => {
    const target = new URL(url);
    if (target.origin !== "https://api.spaitial.ai") { assert.equal(options.headers.Authorization, undefined); return new Response(floorPly()); }
    assert.equal(options.headers.Authorization, "Bearer test-only");
    assert.ok(target.pathname.endsWith("/req_fixture/exports/mesh-simplified"));
    return target.search ? Response.redirect("https://storage.example/mesh?signature=test") : Response.json({ type: "mesh-simplified", status });
  };
  await assert.rejects(addCollision({ world: "stairwell", requestId: "req_fixture", root, key: "test-only", fetcher: fetcher("PROCESSING") }), /no finished mesh export/);
  await assert.rejects(addCollision({ world: "../etc", requestId: "req_fixture", root, key: "test-only" }), /Unknown world/);
  assert.deepEqual(await pointer(), manifest);

  const result = await addCollision({ world: "stairwell", requestId: "req_fixture", root, key: "test-only", fetcher: fetcher("READY") });
  assert.equal(result.triangles, 2);
  assert.deepEqual(await pointer(), { ...manifest, collision: "/worlds/abc123/collision.bin" });
  assert.equal(toMesh(await readFile(path.join(root, "abc123/collision.bin"))).indices.length, 6);
  assert.doesNotMatch(JSON.stringify(await pointer()), /test-only|signature/);

  const file = path.join(root, "mesh_simplified.ply");
  await writeFile(file, floorPly(2));
  await addCollision({ world: "stairwell", ply: file, root });
  assert.equal(toMesh(await readFile(path.join(root, "abc123/collision.bin"))).positions[1], -2);
});

test("an API import stores the collision mesh when SpAItial has one, and imports without it otherwise", async t => {
  const root = await mkdtemp(path.join(tmpdir(), "world-collision-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const pixel = await sharp({ create: { width: 8, height: 4, channels: 4, background: "#ffffff" } }).webp().toBuffer();
  const png = await sharp(pixel).png().toBuffer();
  const meta = { version: 2, count: 1, means: { mins: [0, 0, 0], maxs: [1, 1, 1], files: ["l.webp", "u.webp"] },
    quats: { files: ["q.webp"] }, scales: { codebook: Array(256).fill(0), files: ["s.webp"] }, sh0: { codebook: Array(256).fill(0), files: ["c.webp"] } };
  const sog = zipSync({ "meta.json": Buffer.from(JSON.stringify(meta)), ...Object.fromEntries(["l", "u", "q", "s", "c"].map(k => [k + ".webp", pixel])) });
  const run = mesh => importWorld({ root, requestId: "req_fixture", key: "test-only", fetcher: async url => {
    const target = new URL(url), at = suffix => target.pathname.endsWith(suffix);
    if (at("/status")) return Response.json({ status: "COMPLETED" });
    if (at("/splat")) return new Response(sog);
    if (at("/exports/mesh-simplified")) return target.search ? new Response(floorPly()) : Response.json({ status: mesh });
    if (at("/exports/floorplan")) return target.search ? new Response(png) : Response.json({ status: "READY", floorplan: {
      coordinate_system: "spaitial-world-v1", projection: "orthographic-top-down",
      image: { width_px: 8, height_px: 4, pixel_from_world_xz: [[0, 2, 4], [-2, 0, 2], [0, 0, 1]] } } });
    return Response.json({ world: { title: "Fixture", output_type: "splat", splat_format: "sog" } });
  } });
  const plain = await run("NOT_REQUESTED");
  assert.equal(plain.collision, undefined);
  const walkable = await run("READY");
  assert.match(walkable.collision, /^\/worlds\/[0-9a-f]{24}\/collision\.bin$/);
  assert.notEqual(path.dirname(walkable.splat), path.dirname(plain.splat), "the walkable import gets its own asset folder");
  assert.equal(toMesh(await readFile(path.join(root, walkable.collision.slice("/worlds/".length)))).indices.length, 6);
});
