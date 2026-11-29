// Converts a SpAItial collision mesh export (binary PLY) into the compact collision.bin the viewer walks on.
// collision.bin: "PLCM", uint32 version, uint32 vertex count, uint32 triangle count,
// float32 xyz per vertex (viewer frame), uint32 abc per triangle. Little-endian.

const sizes = { char: 1, uchar: 1, int8: 1, uint8: 1, short: 2, ushort: 2, int16: 2, uint16: 2,
  int: 4, uint: 4, int32: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8 };
const readers = { char: "getInt8", int8: "getInt8", uchar: "getUint8", uint8: "getUint8", short: "getInt16", int16: "getInt16",
  ushort: "getUint16", uint16: "getUint16", int: "getInt32", int32: "getInt32", uint: "getUint32", uint32: "getUint32",
  float: "getFloat32", float32: "getFloat32", double: "getFloat64", float64: "getFloat64" };

/** @param {Uint8Array} ply @returns {{ positions: Float32Array, indices: Uint32Array }} mesh in the PLY's own frame */
export function parsePly(ply) {
  const end = Buffer.from(ply.subarray(0, 4096)).indexOf("end_header\n");
  if (end < 0 || Buffer.from(ply.subarray(0, 4)).toString() !== "ply\n") throw new Error("Not a PLY file.");
  const header = Buffer.from(ply.subarray(0, end)).toString("latin1").split("\n").map(line => line.trim().split(/\s+/));
  if (!header.some(line => line.join(" ") === "format binary_little_endian 1.0")) throw new Error("Only binary little-endian PLY meshes are supported.");
  const elements = [];
  for (const [word, ...rest] of header) {
    if (word === "element") elements.push({ name: rest[0], count: Number(rest[1]), properties: [] });
    else if (word === "property") elements.at(-1)?.properties.push(rest[0] === "list"
      ? { list: true, count: rest[1], type: rest[2], name: rest[3] } : { type: rest[0], name: rest[1] });
  }
  const view = new DataView(ply.buffer, ply.byteOffset, ply.byteLength);
  let offset = end + "end_header\n".length, positions, indices = [];
  for (const element of elements) {
    if (element.properties.some(p => !sizes[p.type] || (p.list && !sizes[p.count]))) throw new Error("Unsupported PLY property type.");
    if (element.name === "vertex") {
      if (element.properties.some(p => p.list)) throw new Error("Unsupported PLY vertex layout.");
      const stride = element.properties.reduce((n, p) => n + sizes[p.type], 0);
      const at = name => {
        let skip = 0;
        for (const p of element.properties) { if (p.name === name) return [skip, readers[p.type]]; skip += sizes[p.type]; }
        throw new Error("PLY vertices need x, y and z.");
      };
      const axes = ["x", "y", "z"].map(at);
      if (offset + stride * element.count > ply.byteLength) throw new Error("Truncated PLY file.");
      positions = new Float32Array(element.count * 3);
      for (let i = 0; i < element.count; i++)
        for (let a = 0; a < 3; a++) positions[i * 3 + a] = view[axes[a][1]](offset + i * stride + axes[a][0], true);
      offset += stride * element.count;
    } else if (element.name === "face") {
      for (let i = 0; i < element.count; i++) {
        for (const p of element.properties) {
          if (!p.list) { offset += sizes[p.type]; continue; }
          if (offset + sizes[p.count] > ply.byteLength) throw new Error("Truncated PLY file.");
          const n = view[readers[p.count]](offset, true);
          offset += sizes[p.count];
          if (offset + n * sizes[p.type] > ply.byteLength) throw new Error("Truncated PLY file.");
          if (p.name === "vertex_indices" || p.name === "vertex_index") {
            const corner = k => view[readers[p.type]](offset + k * sizes[p.type], true);
            for (let k = 1; k + 1 < n; k++) indices.push(corner(0), corner(k), corner(k + 1));  // fan-triangulate polygons
          }
          offset += n * sizes[p.type];
        }
      }
    } else {
      if (element.properties.some(p => p.list)) throw new Error("Unsupported PLY element layout.");
      offset += element.count * element.properties.reduce((n, p) => n + sizes[p.type], 0);
    }
  }
  if (!positions || !indices.length) throw new Error("The PLY has no triangles.");
  return { positions, indices: Uint32Array.from(indices) };
}

/** SpAItial meshes use (x, -y, -z) relative to the upright viewer. Returns collision.bin bytes. */
export function collisionFromPly(ply) {
  const { positions, indices } = parsePly(ply);
  const count = positions.length / 3;
  for (let i = 0; i < positions.length; i += 3) {
    if (!Number.isFinite(positions[i] + positions[i + 1] + positions[i + 2])) throw new Error("The PLY has invalid vertices.");
    positions[i + 1] = -positions[i + 1];
    positions[i + 2] = -positions[i + 2];
  }
  const kept = [];
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.subarray(i, i + 3);
    if (a >= count || b >= count || c >= count) throw new Error("The PLY references missing vertices.");
    if (a !== b && b !== c && a !== c) kept.push(a, b, c);
  }
  const out = Buffer.alloc(16 + positions.byteLength + kept.length * 4);
  out.write("PLCM");
  out.writeUInt32LE(1, 4); out.writeUInt32LE(count, 8); out.writeUInt32LE(kept.length / 3, 12);
  Buffer.from(positions.buffer, positions.byteOffset, positions.byteLength).copy(out, 16);
  Buffer.from(Uint32Array.from(kept).buffer).copy(out, 16 + positions.byteLength);
  return out;
}
