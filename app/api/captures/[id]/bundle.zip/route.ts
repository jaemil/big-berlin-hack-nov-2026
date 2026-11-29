import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { Readable } from "node:stream";
import { bundlePath } from "../../../../../lib/capture-jobs.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

// SpAItial downloads the bundle from here and needs HTTP range support.
async function serve(request: Request, { params }: Context, body: boolean) {
  const file = bundlePath((await params).id);
  if (!file) return new Response("Not found", { status: 404 });
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch(() => null);
  if (!handle) return new Response("Not found", { status: 404 });
  const info = await handle.stat().catch(() => null);
  if (!info?.isFile() || !info.size) {
    await handle.close();
    return new Response("Not found", { status: 404 });
  }
  const size = info.size;
  const headers: Record<string, string> = { "Content-Type": "application/zip", "Accept-Ranges": "bytes",
    "Content-Disposition": 'attachment; filename="capture_bundle.zip"', "Cache-Control": "no-store" };
  let start = 0, end = size - 1, status = 200;
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") || "");
  if (range && (range[1] || range[2])) {
    if (range[1]) { start = Number(range[1]); if (range[2]) end = Math.min(Number(range[2]), size - 1); }
    else start = Math.max(size - Number(range[2]), 0);
    if (start > end || start >= size) {
      await handle.close();
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    }
    status = 206;
    headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  }
  headers["Content-Length"] = String(end - start + 1);
  if (!body) {
    await handle.close();
    return new Response(null, { status, headers });
  }
  return new Response(Readable.toWeb(handle.createReadStream({ start, end })) as any, { status, headers });
}

export const GET = (request: Request, context: Context) => serve(request, context, true);
export const HEAD = (request: Request, context: Context) => serve(request, context, false);
