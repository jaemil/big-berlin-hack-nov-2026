// First-person walking on a scan's collision mesh: gravity, floor following, stairs and walls.
// Pure geometry with no rendering dependency, so it runs in the viewer and in node tests.

export const WALK = {
  eye: 1.6,        // camera height above the feet, metres
  radius: 0.25,    // body radius
  step: 0.45,      // tallest rise that is climbed like a stair
  drop: 1.0,       // tallest ledge that is walked off; higher ones block
  gravity: 9.8,
  cell: 0.5,       // grid cell size for triangle lookup
  gap: 0.06,       // holes in the floor narrower than this are walked over
};
const BODY = [0.75, 1.25, 1.6];  // sphere centres above the feet; the lowest one clears a step
const WALKABLE = 0.6;            // minimum |normal.y| of a surface you can stand on (about 53 degrees)

/** @param {ArrayBuffer} buffer collision.bin @returns {{ positions: Float32Array, indices: Uint32Array }} */
export function parseCollision(buffer) {
  const view = new DataView(buffer);
  if (buffer.byteLength < 16 || view.getUint32(0, true) !== 0x4d434c50 || view.getUint32(4, true) !== 1)
    throw new Error("Unsupported collision file.");
  const vertices = view.getUint32(8, true), triangles = view.getUint32(12, true);
  if (buffer.byteLength !== 16 + vertices * 12 + triangles * 12) throw new Error("Truncated collision file.");
  return { positions: new Float32Array(buffer, 16, vertices * 3), indices: new Uint32Array(buffer, 16 + vertices * 12, triangles * 3) };
}

/**
 * @param {{ positions: ArrayLike<number>, indices: ArrayLike<number> }} mesh triangles in the viewer frame (Y up, metres)
 */
export function createWalker(mesh, options = {}) {
  const o = { ...WALK, ...options };
  const P = mesh.positions, I = mesh.indices, count = I.length / 3;
  const normalY = new Float32Array(count);
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < P.length; i += 3) {
    minX = Math.min(minX, P[i]); maxX = Math.max(maxX, P[i]);
    minZ = Math.min(minZ, P[i + 2]); maxZ = Math.max(maxZ, P[i + 2]);
  }
  const columns = Math.max(1, Math.ceil((maxX - minX) / o.cell)), rows = Math.max(1, Math.ceil((maxZ - minZ) / o.cell));
  const column = x => Math.min(columns - 1, Math.max(0, Math.floor((x - minX) / o.cell)));
  const row = z => Math.min(rows - 1, Math.max(0, Math.floor((z - minZ) / o.cell)));

  // Bucket triangles by the grid cells their bounding box touches (counting sort into one flat array).
  const starts = new Uint32Array(columns * rows + 1);
  const span = t => {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    return [column(Math.min(P[a], P[b], P[c])), column(Math.max(P[a], P[b], P[c])),
      row(Math.min(P[a + 2], P[b + 2], P[c + 2])), row(Math.max(P[a + 2], P[b + 2], P[c + 2]))];
  };
  for (let t = 0; t < count; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    normalY[t] = ny / (Math.hypot(nx, ny, nz) || 1);
    const [c0, c1, r0, r1] = span(t);
    for (let r = r0; r <= r1; r++) for (let q = c0; q <= c1; q++) starts[r * columns + q + 1]++;
  }
  for (let i = 0; i < columns * rows; i++) starts[i + 1] += starts[i];
  const cells = new Uint32Array(starts[columns * rows]), fill = starts.slice(0, columns * rows);
  for (let t = 0; t < count; t++) {
    const [c0, c1, r0, r1] = span(t);
    for (let r = r0; r <= r1; r++) for (let q = c0; q <= c1; q++) cells[fill[r * columns + q]++] = t;
  }

  /**
   * Highest walkable surface at (x, z) that is not above maxY, or null where nothing was scanned.
   * Scan meshes have pinholes and cracks between triangles, so a miss is retried a few centimetres to each side.
   */
  function groundAt(x, z, maxY) {
    let best = surfaceAt(x, z, maxY);
    for (let k = 0; best === null && k < 4; k++) {
      const y = surfaceAt(x + (k === 0 ? o.gap : k === 1 ? -o.gap : 0), z + (k === 2 ? o.gap : k === 3 ? -o.gap : 0), maxY);
      if (y !== null && (best === null || y > best)) best = y;
    }
    return best;
  }

  function surfaceAt(x, z, maxY) {
    if (x < minX || x > maxX || z < minZ || z > maxZ) return null;
    const cell = row(z) * columns + column(x);
    let best = null;
    for (let k = starts[cell]; k < starts[cell + 1]; k++) {
      const t = cells[k];
      if (Math.abs(normalY[t]) < WALKABLE) continue;
      const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
      const d = (P[b + 2] - P[c + 2]) * (P[a] - P[c]) + (P[c] - P[b]) * (P[a + 2] - P[c + 2]);
      if (Math.abs(d) < 1e-12) continue;
      const u = ((P[b + 2] - P[c + 2]) * (x - P[c]) + (P[c] - P[b]) * (z - P[c + 2])) / d;
      const v = ((P[c + 2] - P[a + 2]) * (x - P[c]) + (P[a] - P[c]) * (z - P[c + 2])) / d;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const y = u * P[a + 1] + v * P[b + 1] + (1 - u - v) * P[c + 1];
      if (y <= maxY && (best === null || y > best)) best = y;
    }
    return best;
  }

  // Squared distance from a point to a triangle (Ericson, Real-Time Collision Detection 5.1.5).
  function distance2(px, py, pz, t) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const abx = P[b] - P[a], aby = P[b + 1] - P[a + 1], abz = P[b + 2] - P[a + 2];
    const acx = P[c] - P[a], acy = P[c + 1] - P[a + 1], acz = P[c + 2] - P[a + 2];
    const apx = px - P[a], apy = py - P[a + 1], apz = pz - P[a + 2];
    const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
    let qx, qy, qz;
    const at = (v, w) => { qx = P[a] + abx * v + acx * w; qy = P[a + 1] + aby * v + acy * w; qz = P[a + 2] + abz * v + acz * w; };
    const bpx = px - P[b], bpy = py - P[b + 1], bpz = pz - P[b + 2];
    const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
    const cpx = px - P[c], cpy = py - P[c + 1], cpz = pz - P[c + 2];
    const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
    const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
    if (d1 <= 0 && d2 <= 0) at(0, 0);
    else if (d3 >= 0 && d4 <= d3) at(1, 0);
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) at(d1 / (d1 - d3), 0);
    else if (d6 >= 0 && d5 <= d6) at(0, 1);
    else if (vb <= 0 && d2 >= 0 && d6 <= 0) at(0, d2 / (d2 - d6));
    else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); at(1 - w, w); }
    else { const sum = va + vb + vc; at(vb / sum, vc / sum); }
    return (px - qx) ** 2 + (py - qy) ** 2 + (pz - qz) ** 2;
  }

  /** True when a body standing with its feet at (x, feet, z) would intersect the mesh. */
  function blocked(x, feet, z) {
    const c0 = column(x - o.radius), c1 = column(x + o.radius), r0 = row(z - o.radius), r1 = row(z + o.radius);
    const limit = o.radius * o.radius;
    for (let r = r0; r <= r1; r++) for (let q = c0; q <= c1; q++) {
      const cell = r * columns + q;
      for (let k = starts[cell]; k < starts[cell + 1]; k++)
        for (const height of BODY) if (distance2(x, feet + height, z, cells[k]) < limit) return true;
    }
    return false;
  }

  let x = 0, z = 0, feet = 0, eyeY = 0, fall = 0, placed = false;

  /** Where the body may stand at (nx, nz) coming from the current height, or null when that spot is not reachable. */
  function standing(nx, nz) {
    const ground = groundAt(nx, nz, feet + o.step);
    if (ground === null || ground < feet - o.drop) return null;
    return blocked(nx, Math.max(ground, feet), nz) ? null : ground;
  }

  return {
    groundAt,
    blocked,
    get placed() { return placed; },
    /** Feet go to the floor below a camera at (cx, cy, cz). The camera itself stays put until the viewer walks. */
    place(cx, cy, cz) {
      const ground = groundAt(cx, cz, cy);
      placed = ground !== null;
      if (placed) { x = cx; z = cz; feet = ground; eyeY = cy; fall = 0; }
      return placed;
    },
    /**
     * Walks by (dx, dz), sliding along walls, climbing steps and falling off low ledges.
     * @returns {[number, number, number]} the new camera position
     */
    move(dx, dz, dt) {
      let ground = standing(x + dx, z + dz);
      if (ground !== null) { x += dx; z += dz; }
      else if (dx && (ground = standing(x + dx, z)) !== null) x += dx;
      else if (dz && (ground = standing(x, z + dz)) !== null) z += dz;
      else ground = groundAt(x, z, feet + o.step);
      if (ground !== null) {
        if (ground >= feet) { feet = ground; fall = 0; }
        else {
          fall += o.gravity * dt;
          feet = Math.max(ground, feet - fall * dt);
          if (feet === ground) fall = 0;
        }
      }
      // Ease the camera to eye height so stair treads and scan noise do not make it jump.
      eyeY += (feet + o.eye - eyeY) * (1 - Math.exp(-10 * dt));
      return [x, eyeY, z];
    },
    get feet() { return feet; },
  };
}
