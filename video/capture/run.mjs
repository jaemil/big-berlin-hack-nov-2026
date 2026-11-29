// Usage: node capture/run.mjs [scene ...]   (no args: all scenes)
// Needs the app running: `npm run dev` in the repo root (APP_URL defaults to http://localhost:3000).
import { launch, SERVER } from "./lib.mjs";
import { scenes } from "./scenes.mjs";

const wanted = process.argv.slice(2);
const names = wanted.length ? wanted : Object.keys(scenes);
const unknown = names.filter((n) => !scenes[n]);
if (unknown.length) {
  console.error(`Unknown scene(s): ${unknown.join(", ")}. Available: ${Object.keys(scenes).join(", ")}`);
  process.exit(1);
}
const res = await fetch(SERVER).catch(() => null);
if (!res) {
  console.error(`App not reachable at ${SERVER}. Start it with \`npm run dev\` in the repo root or set APP_URL.`);
  process.exit(1);
}
const browser = await launch();
try {
  for (const name of names) {
    console.log(`● ${name}`);
    await scenes[name](browser);
  }
} finally {
  await browser.close();
}
