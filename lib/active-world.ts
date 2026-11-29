import { readFile } from "node:fs/promises";
import path from "node:path";
import type { World } from "./world";

/** A world pointer in public/worlds/<name>.json. "active" is the technical room the pipeline and demo use. */
export async function loadWorld(name: string): Promise<World> {
  if (!/^[A-Za-z0-9_-]+$/.test(name)) throw new Error("Invalid world name.");
  return JSON.parse(await readFile(path.join(process.cwd(), "public/worlds", `${name}.json`), "utf8"));
}

export const activeWorld = () => loadWorld("active");
