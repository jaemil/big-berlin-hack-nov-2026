import { randomUUID } from "node:crypto";
import { open, rename, rm } from "node:fs/promises";

// Publish only complete capture files and replace the directory entry without following a link.
export async function writeCaptureFile(file, data) {
  const temp = file + "." + randomUUID() + ".tmp";
  const handle = await open(temp, "wx", 0o600);
  try {
    try {
      await handle.writeFile(data);
    } finally {
      await handle.close();
    }
    await rename(temp, file);
  } finally {
    await rm(temp, { force: true });
  }
}
