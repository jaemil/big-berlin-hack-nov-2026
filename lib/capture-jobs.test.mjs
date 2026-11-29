import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { bundlePath, createJob, readJob, refreshJob, sourcePath, submitJob } from "./capture-jobs.mjs";

test("a ready capture is sent to SpAItial once configured, then tracked to completion", async t => {
  process.env.CAPTURE_DIR = await mkdtemp(path.join(tmpdir(), "jobs-test-"));
  t.after(() => rm(process.env.CAPTURE_DIR, { recursive: true, force: true }));
  const { id } = await createJob({ title: "Stairwell", focal35: 27 });
  assert.equal(bundlePath("../etc"), null);
  assert.throws(() => sourcePath("invalid-id"), /Invalid capture ID/);
  await assert.rejects(submitJob(id), /not ready/);
  await writeFile(path.join(process.env.CAPTURE_DIR, id, "job.json"), JSON.stringify({ ...(await readJob(id)), status: "ready", frames: 88 }));

  delete process.env.SPAITIAL_API_KEY; delete process.env.PUBLIC_BASE_URL;
  await assert.rejects(submitJob(id), /SPAITIAL_API_KEY/);
  process.env.SPAITIAL_API_KEY = "test-only";
  process.env.PUBLIC_BASE_URL = "http://localhost:3000";
  await assert.rejects(submitJob(id), /PUBLIC_BASE_URL/);
  process.env.PUBLIC_BASE_URL = "https://demo.example/";

  await assert.rejects(submitJob(id, async () => Response.json({ error: { message: "Insufficient credits" } }, { status: 402 })), /402: Insufficient credits/);
  assert.equal((await readJob(id)).status, "ready");

  const calls = [];
  const sent = await submitJob(id, async (url, init) => {
    calls.push({ url, init });
    return Response.json({ request_id: "req_fixture", status: "PENDING" }, { status: 202 });
  });
  assert.equal(sent.status, "submitted");
  assert.equal(sent.requestId, "req_fixture");
  assert.equal(calls[0].url, "https://api.spaitial.ai/v1/worlds");
  assert.equal(calls[0].init.headers.Authorization, "Bearer test-only");
  assert.equal(calls[0].init.headers["Idempotency-Key"], "capture-" + id);
  assert.deepEqual(JSON.parse(calls[0].init.body), { model: "echo-3", title: "Stairwell", output_format: "sog",
    input: { type: "capture_bundle", zip: `https://demo.example/api/captures/${id}/bundle.zip` } });
  assert.doesNotMatch(JSON.stringify(await readJob(id)), /test-only/);

  const stale = { ...(await readJob(id)), checkedAt: 0 };
  await writeFile(path.join(process.env.CAPTURE_DIR, id, "job.json"), JSON.stringify(stale));
  const done = await refreshJob(id, async url => {
    assert.equal(url, "https://api.spaitial.ai/v1/worlds/requests/req_fixture/status");
    return Response.json({ status: "COMPLETED", progress: 1 });
  });
  assert.equal(done.status, "completed");
});
