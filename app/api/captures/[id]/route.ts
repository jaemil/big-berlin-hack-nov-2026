import { discardJob, readJob, refreshJob } from "../../../../lib/capture-jobs.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  const job = await refreshJob((await params).id);
  return job ? Response.json({ ...job, autoSubmit: process.env.CAPTURE_AUTO_SUBMIT === "1" })
    : Response.json({ error: "Capture not found." }, { status: 404 });
}

export async function DELETE(_request: Request, { params }: Context) {
  const job = await readJob((await params).id);
  if (!job) return Response.json({ error: "Capture not found." }, { status: 404 });
  if (job.status === "processing") return Response.json({ error: "Wait until processing finishes." }, { status: 409 });
  await discardJob(job.id);
  return new Response(null, { status: 204 });
}
