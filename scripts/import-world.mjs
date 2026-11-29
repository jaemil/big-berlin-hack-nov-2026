import { createHash, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { unzipSync } from "fflate";
import sharp from "sharp";
import { collisionFromPly } from "./collision-mesh.mjs";

const office = JSON.parse(await readFile(new URL("./office-calibration.json", import.meta.url)));
const api = "https://api.spaitial.ai";
const defaultRoot = fileURLToPath(new URL("../public/worlds/", import.meta.url));
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const json = (bytes) => JSON.parse(new TextDecoder().decode(bytes));
const vector = (v, n) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);

function extract(bytes, names) {
  const selected = new Map();
  const files = unzipSync(bytes, { filter(entry) {
    const name = names.find(n => entry.name === n || entry.name.endsWith("/" + n));
    if (!name) return false;
    if (selected.has(name)) throw new Error("Ambiguous archive entries.");
    selected.set(name, entry.name);
    return true;
  } });
  return Object.fromEntries([...selected].map(([name, key]) => [name, Buffer.from(files[key])]));
}

async function validateSog(bytes) {
  if (!bytes) throw new Error("The export needs a bundled splat.sog.");
  const files = unzipSync(bytes);
  const meta = json(files["meta.json"]);
  if (meta.version !== 2 || !Number.isSafeInteger(meta.count) || meta.count <= 0 ||
      !vector(meta.means?.mins, 3) || !vector(meta.means?.maxs, 3) ||
      !vector(meta.scales?.codebook, 256) || !vector(meta.sh0?.codebook, 256) ||
      meta.blind?.length) throw new Error("Unsupported SOG metadata.");
  let dims;
  for (const [key, count] of [["means", 2], ["quats", 1], ["scales", 1], ["sh0", 1], ...(meta.shN ? [["shN", 2]] : [])]) {
    if (meta[key]?.files?.length !== count) throw new Error("Incomplete SOG texture list.");
    for (const name of meta[key].files) {
      if (!/^[\w.-]+\.webp$/.test(name) || !files[name]) throw new Error("Missing bundled SOG texture.");
      const img = sharp(files[name], { failOn: "warning" });
      const { format, width, height } = await img.metadata();
      if (format !== "webp" || (key !== "shN" && (width * height < meta.count ||
          (dims && (dims[0] !== width || dims[1] !== height))))) throw new Error("Invalid SOG texture.");
      dims ??= [width, height];
      await img.stats(); // Decode all pixels so truncated payloads cannot replace a working world.
    }
  }
}

function mapMetadata(metadata) {
  const block = metadata?.floorplan ?? metadata;
  if (block?.coordinate_system !== "spaitial-world-v1" || block.projection !== "orthographic-top-down")
    throw new Error("Unsupported floorplan coordinate system.");
  const image = block.image;
  return { width: image?.width_px, height: image?.height_px, pixelFromWorld: image?.pixel_from_world_xz };
}

async function localWorld(filename) {
  const archive = extract(await readFile(filename), ["splat.sog", "floorplan.png", "floorplan.json", office.frame, "thumbnail.webp", "mesh_simplified.ply"]);
  const splat = archive["splat.sog"], floor = archive["floorplan.png"];
  if (!splat || !floor) throw new Error("The archive needs splat.sog and floorplan.png.");
  const collision = archive["mesh_simplified.ply"] && collisionFromPly(archive["mesh_simplified.ply"]);
  if (digest(splat) === office.splatSha256 && digest(floor) === office.floorplanSha256) {
    if (!archive[office.frame]) throw new Error("Missing office capture frame.");
    return { splat, floor, collision, title: office.title, start: office.start, map: office,
      still: await sharp(archive[office.frame]).rotate(office.frameRotationClockwise).resize({height: 1600}).webp().toBuffer() };
  }
  if (!archive["floorplan.json"]) throw new Error("This scan needs its own floorplan calibration.");
  return { splat, floor, collision, title: path.basename(filename, path.extname(filename)),
    map: mapMetadata(json(archive["floorplan.json"])), still: archive["thumbnail.webp"] };
}

function apiClient(id, key, fetcher) {
  if (!/^req_[\w-]+$/.test(id) || !key) throw new Error("A completed req_… ID and SPAITIAL_API_KEY are required.");
  const base = api + "/v1/worlds/requests/" + id;
  async function request(url) {
    // Resolve redirects explicitly. Bearer credentials only go to the API origin.
    for (let hop = 0; hop < 6; hop++) {
      const target = new URL(url);
      if (target.protocol !== "https:" || target.username || target.password) throw new Error("Invalid export URL.");
      const res = await fetcher(target.href, { redirect: "manual", signal: AbortSignal.timeout(120000),
        headers: target.origin === api ? { Authorization: "Bearer " + key } : {} });
      if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.has("location")) {
        url = new URL(res.headers.get("location"), target).href;
        continue;
      }
      if (!res.ok) throw new Error("Export request failed (HTTP " + res.status + ").");
      return res;
    }
    throw new Error("Too many export redirects.");
  }
  const bytes = async url => Buffer.from(await (await request(url)).arrayBuffer());
  return { base, request, bytes };
}

/** The world's simplified collision mesh as collision.bin bytes, or undefined when SpAItial has no ready export. */
export async function remoteCollision(id, key = process.env.SPAITIAL_API_KEY, fetcher = fetch) {
  const { base, request, bytes } = apiClient(id, key, fetcher);
  if ((await (await request(base + "/exports/mesh-simplified")).json()).status !== "READY") return undefined;
  return collisionFromPly(await bytes(base + "/exports/mesh-simplified?download=1"));
}

async function remoteWorld(id, key, fetcher) {
  const { base, request, bytes } = apiClient(id, key, fetcher);
  if ((await (await request(base + "/status")).json()).status !== "COMPLETED") throw new Error("World is not completed.");
  const { world } = await (await request(base)).json();
  if (world?.output_type !== "splat" || world.splat_format !== "sog")
    throw new Error("This importer supports completed SOG worlds.");
  let floor;
  for (let attempt = 0; attempt < 24; attempt++) {
    floor = await (await request(base + "/exports/floorplan")).json();
    if (floor.status === "READY") break;
    if (!["PENDING", "PROCESSING", "QUEUED"].includes(floor.status) || attempt === 23)
      throw new Error("Floorplan export is not ready.");
    await delay(5000);
  }
  const map = mapMetadata(floor);
  // The default download is the cleaned PNG paired with floorplan.image.
  // Walking needs the collision mesh, but a world without one still imports and falls back to flat movement.
  const [splat, png, still, collision] = await Promise.all([bytes(base + "/splat"),
    bytes(base + "/exports/floorplan?download=1"), world.thumbnail_url ? bytes(world.thumbnail_url) : undefined,
    remoteCollision(id, key, fetcher).catch(() => undefined)]);
  return { splat, floor: png, still, collision, title: world.title || "Imported space", map };
}

export async function importWorld({ zip, requestId, root = defaultRoot, key = process.env.SPAITIAL_API_KEY, fetcher = fetch }) {
  if (Boolean(zip) === Boolean(requestId)) throw new Error("Supply exactly one ZIP or request ID.");
  const { splat, floor, still, map, start, title, collision } = zip ? await localWorld(zip) : await remoteWorld(requestId, key, fetcher);
  const { width, height, pixelFromWorld: matrix } = map;
  const png = sharp(floor, { failOn: "warning" });
  const info = await png.metadata();
  if (info.format !== "png" || width !== info.width || height !== info.height || !Array.isArray(matrix) ||
      matrix.length !== 3 || !matrix.every(row => vector(row, 3)) || matrix[2].join() !== "0,0,1" ||
      Math.abs(matrix[0][0] * matrix[1][1] - matrix[0][1] * matrix[1][0]) < 1e-10)
    throw new Error("Invalid floorplan dimensions or affine transform.");
  await png.stats();
  await validateSog(splat);
  const preview = still && await sharp(still, { failOn: "warning" }).autoOrient().webp().toBuffer();
  const assetsId = createHash("sha256").update(splat).update(floor).update(preview ?? "").update(collision ?? "").digest("hex").slice(0, 24);
  const prefix = "/worlds/" + assetsId + "/";
  const manifest = { title, splat: prefix + "splat.sog", floorplan: prefix + "floorplan.png",
    still: prefix + (preview ? "still.webp" : "floorplan.png"), width, height, pixelFromWorld: matrix,
    ...(collision && { collision: prefix + "collision.bin" }),
    start: start ?? { position: [0, 0, 0], yaw: 0, pitch: 0 } };
  await mkdir(root, { recursive: true });
  const stage = await mkdtemp(path.join(root, ".import-"));
  const pointer = path.join(root, ".active-" + randomUUID());
  try {
    await writeFile(path.join(stage, "splat.sog"), splat);
    await writeFile(path.join(stage, "floorplan.png"), floor);
    if (preview) await writeFile(path.join(stage, "still.webp"), preview);
    if (collision) await writeFile(path.join(stage, "collision.bin"), collision);
    try { await rename(stage, path.join(root, assetsId)); }
    catch (err) { if (!["EEXIST", "ENOTEMPTY"].includes(err.code)) throw err; }
    await writeFile(pointer, JSON.stringify(manifest, null, 2) + "\n");
    await rename(pointer, path.join(root, "active.json"));
  } finally {
    await rm(stage, { recursive: true, force: true });
    await rm(pointer, { force: true });
  }
  return manifest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [option, value, ...extra] = process.argv.slice(2);
  try {
    if (!value || extra.length || !["--zip", "--request-id"].includes(option))
      throw new Error('Usage: npm run world:import -- --zip "<path>" or --request-id req_…');
    await importWorld(option === "--zip" ? { zip: value } : { requestId: value });
    console.log("Active world imported.");
  } catch (error) {
    // Decoder and transport errors can contain remote URLs. Never echo them for API imports.
    console.error(option === "--request-id" ? "Import failed. Check the key, completed SOG request and floorplan export." : error.message);
    process.exitCode = 1;
  }
}
