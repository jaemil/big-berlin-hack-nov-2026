// Copies the demo recordings from the app (public/media) into the video's public folder.
// Run again after a recording in the app changes. The site visit itself is not copied: the video
// uses public/media/site-visit-hd.mp4, a 1080p encode of the 4K original (the app keeps a smaller copy).
import { copyFileSync, mkdirSync } from "node:fs";
const from = new URL("../../public/media/", import.meta.url).pathname;
const to = new URL("../public/media/", import.meta.url).pathname;
mkdirSync(to, { recursive: true });
for (const f of ["basement.mp4", "garden.mp4", "site-visit.webp", "basement.webp", "garden.webp"]) {
  copyFileSync(from + f, to + f);
  console.log("✓", f);
}
