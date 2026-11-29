import test from "node:test";
import assert from "node:assert/strict";
import { createWalker, parseCollision, WALK } from "./walk.mjs";

// Builds a mesh from axis-aligned quads: horizontal ones at height y, or vertical walls.
function scene() {
  const positions = [], indices = [];
  const quad = (a, b, c, d) => {
    const n = positions.length / 3;
    positions.push(...a, ...b, ...c, ...d);
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  return {
    floor: (x0, x1, z0, z1, y) => quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]),
    wallX: (x, z0, z1, y0, y1) => quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]),
    mesh: () => ({ positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }),
  };
}
const walk = (walker, dx, dz, seconds) => {
  let position;
  for (let i = 0; i < seconds * 60; i++) position = walker.move(dx / 60, dz / 60, 1 / 60);
  return position;
};

test("walks across a floor at eye height and stops at a wall", () => {
  const s = scene();
  s.floor(-5, 5, -5, 5, 0);
  s.wallX(2, -5, 5, 0, 3);
  const walker = createWalker(s.mesh());
  assert.equal(walker.place(0, 1.2, 0), true);
  const [x, y, z] = walk(walker, 1.5, 0, 4);
  assert.ok(x > 1.6 && x < 2 - WALK.radius + 0.01, `stopped before the wall, at ${x}`);
  assert.ok(Math.abs(y - WALK.eye) < 0.02, `camera eased to eye height, at ${y}`);
  assert.equal(z, 0);
});

test("slides along a wall when walking into it at an angle", () => {
  const s = scene();
  s.floor(-5, 5, -5, 5, 0);
  s.wallX(2, -5, 5, 0, 3);
  const walker = createWalker(s.mesh());
  walker.place(1.5, 1.6, 0);
  const [x, , z] = walk(walker, 1, 1, 2);
  assert.ok(x < 2 - WALK.radius + 0.01);
  assert.ok(z > 1.5, `kept moving along the wall, z ${z}`);
});

test("climbs a staircase and comes back down", () => {
  const s = scene();
  s.floor(-3, 0, -1, 1, 0);
  for (let i = 0; i < 10; i++) {                       // ten steps: 18 cm rise, 28 cm tread
    s.floor(i * 0.28, (i + 1) * 0.28, -1, 1, (i + 1) * 0.18);
    s.wallX(i * 0.28, -1, 1, i * 0.18, (i + 1) * 0.18);
  }
  s.floor(2.8, 6, -1, 1, 1.8);
  const walker = createWalker(s.mesh());
  walker.place(-1, 1.6, 0);
  const up = walk(walker, 1.5, 0, 4);
  assert.ok(up[0] > 4 && Math.abs(walker.feet - 1.8) < 1e-6, `reached the upper landing, feet ${walker.feet}`);
  assert.ok(Math.abs(up[1] - (1.8 + WALK.eye)) < 0.02);
  walk(walker, -1.5, 0, 5);
  assert.ok(Math.abs(walker.feet) < 1e-6, `back on the ground floor, feet ${walker.feet}`);
});

test("refuses a tall ledge, a high drop and unscanned ground", () => {
  const s = scene();
  s.floor(-2, 2, -2, 2, 0);
  s.floor(2, 4, -2, 2, 0.9);     // table-height platform to the +x side
  s.floor(-6, -2, -2, 2, -3);    // three metres down to the -x side
  const walker = createWalker(s.mesh());
  walker.place(0, 1.6, 0);
  assert.ok(walk(walker, 1.5, 0, 3)[0] <= 2, "did not climb the platform");
  assert.ok(walk(walker, -1.5, 0, 5)[0] >= -2, "did not walk off the high drop");
  assert.ok(walk(walker, 0, 1.5, 5)[2] <= 2 + WALK.gap, "did not leave the scanned floor");
  assert.equal(walker.feet, 0);
});

test("falls off a low ledge and lands", () => {
  const s = scene();
  s.floor(-2, 0, -2, 2, 0.6);
  s.floor(0, 4, -2, 2, 0);
  const walker = createWalker(s.mesh());
  walker.place(-1, 2.2, 0);
  assert.equal(walker.feet, Math.fround(0.6));
  walk(walker, 1.5, 0, 2);
  assert.equal(walker.feet, 0);
});

test("placing over nothing reports that walking is unavailable there", () => {
  const s = scene();
  s.floor(-1, 1, -1, 1, 0);
  const walker = createWalker(s.mesh());
  assert.equal(walker.place(5, 1.6, 5), false);
  assert.equal(walker.place(0, -1, 0), false, "no floor below the camera");
  assert.equal(walker.placed, false);
});

test("parseCollision reads collision.bin and rejects damaged files", () => {
  const bytes = new ArrayBuffer(16 + 3 * 12 + 12), view = new DataView(bytes);
  new Uint8Array(bytes).set([0x50, 0x4c, 0x43, 0x4d]);
  view.setUint32(4, 1, true); view.setUint32(8, 3, true); view.setUint32(12, 1, true);
  new Float32Array(bytes, 16, 9).set([0, 0, 0, 1, 0, 0, 0, 0, 1]);
  new Uint32Array(bytes, 52, 3).set([0, 1, 2]);
  const mesh = parseCollision(bytes);
  assert.deepEqual([...mesh.indices], [0, 1, 2]);
  assert.equal(mesh.positions[3], 1);
  assert.throws(() => parseCollision(bytes.slice(0, 40)));
  assert.throws(() => parseCollision(new ArrayBuffer(64)));
});
