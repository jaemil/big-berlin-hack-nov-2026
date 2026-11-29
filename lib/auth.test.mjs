import assert from "node:assert/strict";
import test from "node:test";
import { safeNextPath } from "./auth.ts";

test("login returns to an application path and preserves its query and fragment", () => {
  assert.equal(safeNextPath("/projects/site?view=rooms#floor"), "/projects/site?view=rooms#floor");
  assert.equal(safeNextPath("/projects/site/../overview"), "/projects/overview");
});

test("invalid destinations and normalized login loops return to the projects page", () => {
  for (const target of [undefined, "https://example.invalid", "//example.invalid", "/projects/../login"]) {
    assert.equal(safeNextPath(target), "/projects");
  }
});
