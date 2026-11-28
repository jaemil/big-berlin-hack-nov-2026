import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { unzipSync } from "fflate";
import sharp from "sharp";
import { buildCaptureBundle, exifSegment, focalPixels, pickFrames } from "./capture-bundle.mjs";

test("pickFrames keeps the sharpest frame per window and drops the blurriest", () => {
  assert.deepEqual(pickFrames([1, 9, 2, 3, 4, 8], 3, 0), [1, 5]);
  assert.deepEqual(pickFrames([9, 8, 7, 0, 0, 0, 6, 5, 4], 3, 0.4), [0, 6]);
  assert.deepEqual(pickFrames([], 3), []);
});

test("focal length matches the capture app's iPhone main camera calibration", () => {
  assert.ok(Math.abs(focalPixels(1920, 26) - 1428.77) < 20);
});

test("exif segment carries the capture time", () => {
  const segment = exifSegment(new Date(2026, 10, 28, 21, 48, 13, 250));
  assert.equal(segment.readUInt16BE(0), 0xffe1);
  assert.equal(segment.readUInt16BE(2), segment.length - 2);
  const text = segment.toString("latin1");
  assert.match(text, /2026:11:28 21:48:13\0/);
  assert.match(text, /250\0/);
  assert.match(text, /[+-]\d\d:\d\d\0/);
});

test("a video becomes a valid capture bundle", async t => {
  const dir = await mkdtemp(path.join(tmpdir(), "bundle-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const video = path.join(dir, "walk.mp4"), output = path.join(dir, "bundle.zip");
  try {
    execFileSync(process.env.FFMPEG_PATH || "ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=540x960:rate=30:duration=2",
      "-pix_fmt", "yuv420p", video]);
  } catch { return t.skip("ffmpeg is not installed"); }
  const result = await buildCaptureBundle({ video, output, focal35: 27, startTime: new Date(2026, 10, 28, 12, 0, 0, 0) });
  const files = unzipSync(await readFile(output));
  const images = Object.keys(files).filter(name => name.startsWith("images/")).sort();
  assert.equal(images.length, result.frames);
  assert.ok(result.frames >= 5 && result.frames <= 10);
  images.forEach((name, i) => assert.equal(name, `images/Image_${String(i + 1).padStart(6, "0")}.jpg`));
  const intrinsics = JSON.parse(Buffer.from(files["cameras/per_frame_intrinsics.json"]));
  assert.equal(intrinsics.frame_count, result.frames);
  assert.deepEqual([intrinsics.width_px, intrinsics.height_px], [540, 960]);
  for (const key of ["fx_px", "fy_px", "cx_px", "cy_px"]) assert.equal(intrinsics[key].length, result.frames);
  assert.ok(intrinsics.cx_px[0] > 0 && intrinsics.cx_px[0] < 540);
  assert.deepEqual(JSON.parse(Buffer.from(files["cameras/orientation.json"])), { orientation: "identity" });
  let previous = "";
  for (const name of images) {
    const jpeg = Buffer.from(files[name]);
    const meta = await sharp(jpeg).metadata();
    assert.deepEqual([meta.width, meta.height, meta.orientation], [540, 960, undefined]);
    const text = jpeg.subarray(0, 400).toString("latin1");
    const [, stamp] = text.match(/(\d{4}:\d\d:\d\d \d\d:\d\d:\d\d)\0/), [, millis] = text.match(/\0(\d{3})\0/);
    assert.ok(stamp + "." + millis > previous, "capture times strictly increase");
    previous = stamp + "." + millis;
  }
});
