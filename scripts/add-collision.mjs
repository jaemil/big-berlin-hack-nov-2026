// Adds the walking collision mesh to a world that is already installed under public/worlds/.
import { readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { collisionFromPly } from "./collision-mesh.mjs";
import { remoteCollision } from "./import-world.mjs";

const defaultRoot = fileURLToPath(new URL("../public/worlds/", import.meta.url));

export async function addCollision({ world = "active", requestId, ply, root = defaultRoot, key = process.env.SPAITIAL_API_KEY, fetcher = fetch }) {
  if (!/^[\w-]+$/.test(world)) throw new Error("Unknown world name.");
  if (Boolean(ply) === Boolean(requestId)) throw new Error("Supply exactly one of a PLY file or a request ID.");
  const pointer = path.join(root, world + ".json");
  const manifest = JSON.parse(await readFile(pointer, "utf8"));
  const folder = /^\/worlds\/([\w-]+)\/splat\.sog$/.exec(manifest.splat)?.[1];
  if (!folder) throw new Error("This world's manifest does not point at an installed splat.");
  const collision = ply ? collisionFromPly(await readFile(ply)) : await remoteCollision(requestId, key, fetcher);
  if (!collision) throw new Error("SpAItial has no finished mesh export for this world yet. Wait a few minutes, or export the simplified mesh in the SpAItial viewer and pass it with --ply.");
  const file = path.join(root, folder, "collision.bin");
  await writeFile(file + ".tmp", collision);
  await rename(file + ".tmp", file);
  await writeFile(pointer + ".tmp", JSON.stringify({ ...manifest, collision: `/worlds/${folder}/collision.bin` }, null, 2) + "\n");
  await rename(pointer + ".tmp", pointer);
  return { world, triangles: collision.readUInt32LE(12), bytes: collision.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), value = name => args.includes(name) ? args[args.indexOf(name) + 1] : undefined;
  try {
    if (args.length % 2 || args.some((arg, i) => i % 2 === 0 && !["--world", "--request-id", "--ply"].includes(arg)))
      throw new Error('Usage: npm run world:collision -- [--world active] --request-id req_…   or   --ply "<mesh_simplified.ply>"');
    const result = await addCollision({ world: value("--world"), requestId: value("--request-id"), ply: value("--ply") });
    console.log(`Walking enabled for "${result.world}": ${result.triangles} triangles, ${(result.bytes / 1e6).toFixed(1)} MB.`);
  } catch (error) {
    // Transport errors can contain remote URLs. Never echo them for API downloads.
    console.error(args.includes("--request-id") && !/Supply|Unknown|manifest|finished mesh|Usage|req_/.test(error.message)
      ? "Download failed. Check the key and that the world's simplified mesh export is ready." : error.message);
    process.exitCode = 1;
  }
}
