import { createWriteStream } from "node:fs";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { captureConfig, createJob, discardJob, listJobs, processJob, refreshJob, sourcePath } from "../../../lib/capture-jobs.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_UPLOAD = 1024 ** 3;

export async function GET() {
  const jobs = await listJobs();
  return Response.json({ config: captureConfig(), jobs: await Promise.all(jobs.map(job => refreshJob(job.id))) });
}

// The video is the raw request body, so it streams to disk without being held in memory.
export async function POST(request: Request) {
  const query = new URL(request.url).searchParams;
  const title = (query.get("title") || "").trim().slice(0, 200) || "Uploaded capture";
  const focal35 = Number(query.get("focal") || 27);
  if (!(focal35 >= 10 && focal35 <= 200)) return Response.json({ error: "Focal length must be between 10 and 200 mm." }, { status: 400 });
  if (!request.body) return Response.json({ error: "Attach a video." }, { status: 400 });
  const job = await createJob({ title, focal35 });
  let received = 0;
  const limit = new Transform({ transform(chunk, _encoding, done) {
    received += chunk.length;
    done(received > MAX_UPLOAD ? new Error("too large") : null, chunk);
  } });
  try {
    await pipeline(Readable.fromWeb(request.body as any), limit, createWriteStream(sourcePath(job.id), { flags: "wx", mode: 0o600 }));
  } catch {
    await discardJob(job.id);
    return Response.json({ error: received > MAX_UPLOAD ? "The video is larger than 1 GB." : "The upload was interrupted." },
      { status: received > MAX_UPLOAD ? 413 : 400 });
  }
  if (!received) {
    await discardJob(job.id);
    return Response.json({ error: "Attach a video." }, { status: 400 });
  }
  void processJob(job.id);
  return Response.json({ id: job.id }, { status: 202 });
}
