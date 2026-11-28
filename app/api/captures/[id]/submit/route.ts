import { submitJob } from "../../../../../lib/capture-jobs.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const job = await submitJob((await params).id);
    return job ? Response.json(job) : Response.json({ error: "Capture not found." }, { status: 404 });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 400 });
  }
}
