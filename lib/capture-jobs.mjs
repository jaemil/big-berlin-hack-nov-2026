// Video upload jobs: each one lives in .captures/<id>/ as job.json plus bundle.zip.
import { randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildCaptureBundle } from "./capture-bundle.mjs";

const API = "https://api.spaitial.ai";
const root = () => process.env.CAPTURE_DIR || path.join(process.cwd(), ".captures");
const running = (globalThis.__captureJobs ??= new Set());   // survives dev hot reloads
const validId = id => /^[a-f0-9]{32}$/.test(id);
const jobDir = id => path.join(root(), id);
export const bundlePath = id => validId(id) ? path.join(jobDir(id), "bundle.zip") : null;
export const sourcePath = id => path.join(jobDir(id), "source.video");

export function captureConfig() {
  const base = (process.env.PUBLIC_BASE_URL || "").replace(/\/+$/, "");
  return { hasKey: Boolean(process.env.SPAITIAL_API_KEY), publicBaseUrl: /^https:\/\/[^/]+/.test(base) ? base : "" };
}

async function save(job) {
  job.updatedAt = new Date().toISOString();
  const file = path.join(jobDir(job.id), "job.json");
  await writeFile(file + ".tmp", JSON.stringify(job, null, 2));
  await rename(file + ".tmp", file);
  return job;
}

export async function readJob(id) {
  if (!validId(id)) return null;
  try {
    const job = JSON.parse(await readFile(path.join(jobDir(id), "job.json"), "utf8"));
    if (job.status === "processing" && !running.has(id))
      return save({ ...job, status: "failed", error: "Processing was interrupted by a server restart. Upload the video again." });
    return job;
  } catch { return null; }
}

export async function listJobs() {
  let ids = [];
  try { ids = await readdir(root()); } catch {}
  const jobs = (await Promise.all(ids.map(readJob))).filter(Boolean);
  return jobs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createJob({ title, focal35 }) {
  const id = randomBytes(16).toString("hex");
  await mkdir(jobDir(id), { recursive: true });
  return save({ id, title, focal35, status: "uploading", stage: "Receiving video", createdAt: new Date().toISOString() });
}

export async function discardJob(id) {
  if (validId(id)) await rm(jobDir(id), { recursive: true, force: true });
}

// Runs in the background after the upload finishes; the page polls job.json for progress.
export async function processJob(id) {
  let job = await save({ ...(await readJob(id)), status: "processing", stage: "Extracting frames" });
  running.add(id);
  try {
    const result = await buildCaptureBundle({ video: sourcePath(id), output: bundlePath(id), focal35: job.focal35,
      onStage: stage => { job = { ...job, stage }; save(job).catch(() => {}); } });
    // Echo 3 pricing: 900 credits plus 1 per frame.
    job = await save({ ...job, ...result, status: "ready", stage: "", estimatedCredits: 900 + result.frames });
    const decision = await autoSubmitDecision();
    if (decision === "submit") job = await submitJob(id).catch(() => readJob(id));
    if (decision === "budget") job = await save({ ...job, error: "the hosted demo has already sent its Echo 3 worlds" });
  } catch (error) {
    job = await save({ ...job, status: "failed", stage: "", error: error.message });
  } finally {
    running.delete(id);
    await rm(sourcePath(id), { force: true });
  }
  return job;
}

async function spaitial(pathname, init = {}, fetcher = fetch) {
  const response = await fetcher(API + pathname, { ...init, signal: AbortSignal.timeout(30000),
    headers: { Authorization: "Bearer " + process.env.SPAITIAL_API_KEY, ...init.headers } });
  let body = null;
  try { body = await response.json(); } catch {}
  if (!response.ok) {
    const detail = body?.error?.message || body?.message || body?.error?.code || "";
    throw new Error(`SpAItial answered HTTP ${response.status}${detail ? ": " + detail : ""}`);
  }
  return body;
}

// CAPTURE_AUTO_SUBMIT=1 sends every finished bundle to Echo 3 right away, up to CAPTURE_SUBMIT_LIMIT
// worlds in total (default 3, about 1,000 credits each), so a hosted demo cannot drain the account.
export async function autoSubmitDecision() {
  const { hasKey, publicBaseUrl } = captureConfig();
  if (process.env.CAPTURE_AUTO_SUBMIT !== "1" || !hasKey || !publicBaseUrl) return "off";
  const limit = Number(process.env.CAPTURE_SUBMIT_LIMIT || 3);
  const sent = (await listJobs()).filter(job => job.requestId).length;
  return sent < limit ? "submit" : "budget";
}

// Starts the Echo 3 job. This is the step that spends credits, so it only runs on an explicit request
// or through autoSubmitDecision().
export async function submitJob(id, fetcher = fetch) {
  const job = await readJob(id);
  if (!job) return null;
  if (job.status !== "ready") throw new Error("This capture is not ready to send.");
  const { hasKey, publicBaseUrl } = captureConfig();
  if (!hasKey) throw new Error("Set SPAITIAL_API_KEY on the server to send captures.");
  if (!publicBaseUrl) throw new Error("Set PUBLIC_BASE_URL to this app's public https address so SpAItial can download the bundle.");
  try {
    const created = await spaitial("/v1/worlds", { method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": "capture-" + id },
      body: JSON.stringify({ model: "echo-3", title: job.title, output_format: "sog",
        input: { type: "capture_bundle", zip: `${publicBaseUrl}/api/captures/${id}/bundle.zip` } }) }, fetcher);
    if (!created?.request_id) throw new Error("SpAItial did not return a request ID.");
    return save({ ...job, status: "submitted", error: undefined, requestId: created.request_id,
      worldStatus: created.status || "PENDING", progress: 0, checkedAt: Date.now() });
  } catch (error) {
    await save({ ...job, error: error.message });
    throw error;
  }
}

// Refreshes a submitted job from SpAItial, at most every five seconds.
export async function refreshJob(id, fetcher = fetch) {
  const job = await readJob(id);
  if (!job || job.status !== "submitted" || !process.env.SPAITIAL_API_KEY || Date.now() - (job.checkedAt || 0) < 5000) return job;
  try {
    const state = await spaitial(`/v1/worlds/requests/${job.requestId}/status`, {}, fetcher);
    const next = { ...job, worldStatus: state.status, progress: state.progress ?? job.progress, checkedAt: Date.now() };
    if (state.status === "COMPLETED") next.status = "completed";
    if (state.status === "FAILED" || state.status === "CANCELLED") {
      next.status = "failed";
      next.error = state.error?.message || state.error?.code || "SpAItial could not build a world from this capture.";
    }
    return save(next);
  } catch {
    return save({ ...job, checkedAt: Date.now() });
  }
}
