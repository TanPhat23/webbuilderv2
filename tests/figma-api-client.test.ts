import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { isApiError } from "@webbuilder/site-runtime/api-error";
import apiClient from "../apps/editor/src/services/apiclient";
import { figmaService } from "../apps/editor/src/features/editor/services/figma.service";

const realFetch = globalThis.fetch;
const realTimeout = AbortSignal.timeout;
const realConsoleError = console.error;
afterEach(() => {
  globalThis.fetch = realFetch;
  AbortSignal.timeout = realTimeout;
  console.error = realConsoleError;
});

interface Call { url: string; init: RequestInit & Record<string, unknown> }

/** Stubs fetch (and the token endpoint) and records every API call. */
function stub(respond: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const timeouts: number[] = [];
  console.error = () => {}; // apiClient logs every failed call
  AbortSignal.timeout = (ms: number) => {
    timeouts.push(ms);
    return realTimeout.call(AbortSignal, ms);
  };
  globalThis.fetch = (async (input: unknown, init: RequestInit = {}) => {
    const url = String(input);
    if (url.includes("/api/gettoken")) return Response.json({ tokenJWT: "jwt" });
    const call = { url, init: init as Call["init"] };
    calls.push(call);
    return respond(call);
  }) as typeof fetch;
  return { calls, timeouts };
}

const serverError = () =>
  new Response(JSON.stringify({ error: "integration_unavailable", requestId: "r1" }), { status: 503 });

// The import POST re-runs a 60 s import and re-uploads assets, so apiClient
// must never resend it on a timeout or a 5xx (only React Query retries, and
// mutations there use retry: false).
test("apiClient does not retry on a 5xx", async () => {
  const { calls } = stub(serverError);
  await assert.rejects(apiClient.post("http://api.test/x", {}), (e) => isApiError(e) && e.status === 503);
  assert.equal(calls.length, 1);
});

test("apiClient does not retry on a timeout", async () => {
  const { calls } = stub(() => {
    throw new DOMException("timed out", "TimeoutError");
  });
  await assert.rejects(apiClient.post("http://api.test/x", {}), (e) => isApiError(e) && e.kind === "timeout");
  assert.equal(calls.length, 1);
});

test("apiClient keeps the 15 s default timeout and does not forward timeoutMs to fetch", async () => {
  const { calls, timeouts } = stub(() => Response.json({}));
  await apiClient.get("http://api.test/x");
  assert.deepEqual(timeouts, [15_000]);
  await apiClient.get("http://api.test/x", { timeoutMs: 5_000 });
  assert.deepEqual(timeouts, [15_000, 5_000]);
  assert.equal("timeoutMs" in calls[1].init, false);
});

test("figmaService.importNode POSTs the target once with the 75 s import timeout", async () => {
  const { calls, timeouts } = stub(() => Response.json({ document: {}, assets: {}, warnings: null }));
  await figmaService.importNode("p1", { fileKey: "AbCdEf123456", nodeId: "1:2" });
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/api\/v1\/projects\/p1\/figma\/import$/);
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.body, JSON.stringify({ fileKey: "AbCdEf123456", nodeId: "1:2" }));
  assert.deepEqual(timeouts, [75_000]);
});

test("figmaService.importNode surfaces a 503 once, without resending", async () => {
  const { calls } = stub(serverError);
  await assert.rejects(figmaService.importNode("p1", { fileKey: "k", nodeId: "1:2" }), (e) => isApiError(e) && e.status === 503);
  assert.equal(calls.length, 1);
});
