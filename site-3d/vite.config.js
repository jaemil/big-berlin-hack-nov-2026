import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const root = path.dirname(fileURLToPath(import.meta.url));
const photoDir = path.resolve(root, "../data/hackathon-images");
const manifestPath = path.resolve(root, "public/worlds/manifest.json");

// Serves the original site-visit photos (kept once in data/hackathon-images) at /photos/*
// during dev, and copies the ones the manifest references into dist/photos on build.
function sitePhotos() {
  let outDir = "dist";
  return {
    name: "site-photos",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use("/photos", (req, res, next) => {
        const name = path.basename(decodeURIComponent((req.url ?? "").split("?")[0]));
        const file = path.join(photoDir, name);
        if (!name || !fs.existsSync(file)) return next();
        res.setHeader("Content-Type", "image/jpeg");
        fs.createReadStream(file).pipe(res);
      });
    },
    closeBundle() {
      if (!fs.existsSync(manifestPath)) return;
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      const photos = new Set(
        (manifest.scenes ?? [])
          .flatMap((s) => [...(s.photos ?? []), ...(s.related ?? [])])
          .concat((manifest.pending ?? []).map((s) => s.thumbnail))
          .filter((p) => p.startsWith("photos/")),
      );
      fs.mkdirSync(path.join(outDir, "photos"), { recursive: true });
      for (const p of photos) {
        fs.copyFileSync(path.join(photoDir, path.basename(p)), path.join(outDir, "photos", path.basename(p)));
      }
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [sitePhotos()],
  // ".ts.net" is intentional: it lets the tailnet demo preview reach this local server (public track photos only).
  server: { host: "127.0.0.1", allowedHosts: [".ts.net"] },
  preview: { host: "127.0.0.1", allowedHosts: [".ts.net"] },
});
