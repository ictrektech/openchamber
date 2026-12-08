import assert from "node:assert/strict";
import test from "node:test";
import { resolveForge } from "./forge-services.mjs";
import { readApiResponse } from "./platform-api.mjs";

test("Gitea branch details accept a slash-delimited branch name", () => {
  const prefix = "http://openchamber.test/gitea/api/v1/repos/org/repo/branches/";
  const branch = resolveForge("GET", new URL(prefix + "feature/prepare-release"));
  assert.match(branch.target.pathname, /\/branches\/feature\/prepare-release$/);
  assert.equal(resolveForge("GET", new URL(prefix + "feature%2Fprepare-release")), undefined);
});

test("approved and GARM responses share a bounded reader", async () => {
  assert.equal(await readApiResponse(new Response('{"ok":true}')), '{"ok":true}');
  let cancelled = false;
  const response = new Response(new ReadableStream({
    pull(controller) {
      controller.enqueue(new Uint8Array(4 * 1024 * 1024));
    },
    cancel() { cancelled = true; },
  }));
  await assert.rejects(readApiResponse(response), /exceeded the limit/);
  assert.equal(cancelled, true);
});
