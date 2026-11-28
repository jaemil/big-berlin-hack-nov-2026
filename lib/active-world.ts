import { readFile } from "node:fs/promises";
import path from "node:path";
import type { World } from "./world";

export async function activeWorld(): Promise<World> {
  return JSON.parse(await readFile(path.join(process.cwd(), "public/worlds/active.json"), "utf8"));
}
