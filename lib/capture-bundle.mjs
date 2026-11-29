// Turns a walkthrough video into a SpAItial Echo 3 capture bundle (ZIP of JPEG frames plus intrinsics).
// Bundle format: https://docs.spaitial.ai/api/capture-worlds
import { spawn } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { zipSync } from "fflate";
import sharp from "sharp";
import { writeCaptureFile } from "./capture-file.mjs";

export const LIMITS = { longEdge: 1920, shortEdge: 360, maxFrames: 5000 };
const EXTRACT_FPS = 15;   // frames decoded per second of video
const WINDOW = 3;         // keep the sharpest of every 3, i.e. about 5 per second
const DROP_BLURRIEST = 0.15;

function ffmpeg(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.FFMPEG_PATH || "ffmpeg", ["-hide_banner", "-loglevel", "error", ...args]);
    child.stderr.resume();
    child.on("error", error => reject(error.code === "ENOENT"
      ? new Error("ffmpeg was not found. Install it or set FFMPEG_PATH.") : error));
    child.on("close", code => code === 0 ? resolve() : reject(new Error("This file could not be read as a video.")));
  });
}

// Variance of a Laplacian-filtered thumbnail: higher means sharper.
async function sharpness(file) {
  const pixels = await sharp(file).greyscale().resize(320, 320, { fit: "inside" })
    .convolve({ width: 3, height: 3, kernel: [0, 1, 0, 1, -4, 1, 0, 1, 0], scale: 1, offset: 128 }).raw().toBuffer();
  let sum = 0, squares = 0;
  for (const value of pixels) { sum += value; squares += value * value; }
  const mean = sum / pixels.length;
  return squares / pixels.length - mean * mean;
}

// Sharpest frame of each window, minus the blurriest share of all frames. Returns ascending frame indexes.
export function pickFrames(scores, window = WINDOW, dropFraction = DROP_BLURRIEST) {
  const sorted = [...scores].sort((a, b) => a - b);
  const threshold = sorted[Math.floor(sorted.length * dropFraction)] ?? 0;
  const picks = [];
  for (let start = 0; start < scores.length; start += window) {
    let best = start;
    for (let i = start + 1; i < Math.min(start + window, scores.length); i++) if (scores[i] > scores[best]) best = i;
    if (scores[best] >= threshold) picks.push(best);
  }
  return picks.length ? picks : scores.length ? [scores.indexOf(Math.max(...scores))] : [];
}

const pad = (value, length = 2) => String(value).padStart(length, "0");

// Minimal EXIF APP1 segment carrying the capture time, which Echo 3 requires to be strictly increasing.
export function exifSegment(date) {
  const offset = -date.getTimezoneOffset();
  const fields = [
    [0x9000, 7, "0232"],
    [0x9003, 2, `${date.getFullYear()}:${pad(date.getMonth() + 1)}:${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}\0`],
    [0x9011, 2, `${offset < 0 ? "-" : "+"}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}\0`],
    [0x9291, 2, pad(date.getMilliseconds(), 3) + "\0"],
  ];
  fields.splice(2, 0, [0x9004, 2, fields[1][2]]);
  const exifIfd = 26, dataStart = exifIfd + 2 + fields.length * 12 + 4;
  const tiff = Buffer.alloc(dataStart + fields.reduce((n, [, , text]) => n + (text.length > 4 ? text.length + text.length % 2 : 0), 0));
  tiff.write("II"); tiff.writeUInt16LE(42, 2); tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(1, 8);                                   // IFD0: one entry pointing at the Exif IFD
  tiff.writeUInt16LE(0x8769, 10); tiff.writeUInt16LE(4, 12); tiff.writeUInt32LE(1, 14); tiff.writeUInt32LE(exifIfd, 18);
  tiff.writeUInt16LE(fields.length, exifIfd);
  let entry = exifIfd + 2, data = dataStart;
  for (const [tag, type, text] of fields) {
    tiff.writeUInt16LE(tag, entry); tiff.writeUInt16LE(type, entry + 2); tiff.writeUInt32LE(text.length, entry + 4);
    if (text.length > 4) { tiff.writeUInt32LE(data, entry + 8); tiff.write(text, data, "latin1"); data += text.length + text.length % 2; }
    else tiff.write(text, entry + 8, "latin1");
    entry += 12;
  }
  const head = Buffer.alloc(10);
  head.writeUInt16BE(0xffe1, 0); head.writeUInt16BE(tiff.length + 8, 2); head.write("Exif\0\0", 4, "latin1");
  return Buffer.concat([head, tiff]);
}

export function withCaptureTime(jpeg, date) {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error("Frame is not a JPEG.");
  return Buffer.concat([jpeg.subarray(0, 2), exifSegment(date), jpeg.subarray(2)]);
}

// Pinhole focal length in pixels from a 35 mm equivalent focal length, assuming the video spans the
// full width of a 4:3 sensor (true for phone main cameras without a stabilisation crop).
export const focalPixels = (longEdge, focal35) => longEdge * 1.25 * focal35 / 43.27;

/**
 * @param {{ video: string, output: string, focal35?: number, startTime?: Date, onStage?: (stage: string) => void }} options
 * @returns {Promise<{ frames: number, width: number, height: number, focalPx: number, bytes: number }>}
 */
export async function buildCaptureBundle({ video, output, focal35 = 27, startTime = new Date(), onStage = () => {} }) {
  if (!(focal35 >= 10 && focal35 <= 200)) throw new Error("Focal length must be between 10 and 200 mm.");
  const work = await mkdtemp(path.join(tmpdir(), "capture-frames-"));
  try {
    onStage("Extracting frames");
    const fit = `scale=w='if(gt(iw,ih),min(${LIMITS.longEdge},iw),-2)':h='if(gt(iw,ih),-2,min(${LIMITS.longEdge},ih))'`;
    await ffmpeg(["-i", video, "-an", "-vf", `fps=${EXTRACT_FPS},${fit}`, "-q:v", "2", "-start_number", "0",
      path.join(work, "f_%06d.jpg")]);
    const files = (await readdir(work)).filter(name => name.endsWith(".jpg")).sort();
    if (!files.length) throw new Error("No frames could be read from this video.");
    const { width, height } = await sharp(path.join(work, files[0])).metadata();
    if (Math.min(width, height) < LIMITS.shortEdge)
      throw new Error(`The video is too small: its short edge is ${Math.min(width, height)} px and Echo 3 needs at least ${LIMITS.shortEdge}.`);

    onStage("Selecting sharp frames");
    const scores = [];
    for (const name of files) scores.push(await sharpness(path.join(work, name)));
    const picks = pickFrames(scores);
    if (picks.length > LIMITS.maxFrames)
      throw new Error(`The video yields ${picks.length} frames and the limit is ${LIMITS.maxFrames}. Upload a shorter clip.`);

    onStage("Writing bundle");
    const entries = {};
    for (const [n, index] of picks.entries()) {
      const taken = new Date(startTime.getTime() + Math.round(index * 1000 / EXTRACT_FPS));
      entries[`images/Image_${pad(n + 1, 6)}.jpg`] = [withCaptureTime(await readFile(path.join(work, files[index])), taken), { level: 0 }];
    }
    const focalPx = Math.round(focalPixels(Math.max(width, height), focal35) * 100) / 100;
    const each = value => Array(picks.length).fill(value);
    entries["cameras/per_frame_intrinsics.json"] = Buffer.from(JSON.stringify({ frame_count: picks.length, width_px: width, height_px: height,
      fx_px: each(focalPx), fy_px: each(focalPx), cx_px: each(width / 2), cy_px: each(height / 2) }));
    // ffmpeg has already applied the video's rotation, so portrait frames are stored upright.
    if (height > width) entries["cameras/orientation.json"] = Buffer.from(JSON.stringify({ orientation: "identity" }));
    const zip = zipSync(entries);
    await writeCaptureFile(output, zip);
    return { frames: picks.length, width, height, focalPx, bytes: zip.length };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
