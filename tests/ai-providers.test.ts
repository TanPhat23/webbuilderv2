import { test } from "node:test";
import assert from "node:assert/strict";
import {
  detectBridgePlatform,
  discoverBridgeProviders,
  getBridgeLaunchCommand,
  isLoopbackBridgeUrl,
  streamBridgeTurn,
} from "../apps/editor/src/features/ai/providers/localBridgeProvider";
import { streamSSE } from "../apps/editor/src/features/ai/providers/sseClient";
import {
  type ChatStreamEvent,
  parseChatStreamEvent,
  parseProviderDescriptor,
} from "../apps/editor/src/features/ai/providers/types";
import {
  makeSessionKey,
  useProviderStore,
} from "../apps/editor/src/features/ai/providers/providerStore";

function makeReadableSse(chunks: readonly string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller): void {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

test("parseChatStreamEvent narrows valid payloads and rejects invalid ones", () => {
  assert.deepEqual(
    parseChatStreamEvent("session", { sessionId: "s-1" }),
    { type: "session", sessionId: "s-1" },
  );
  assert.deepEqual(
    parseChatStreamEvent("text_delta", { text: "hello" }),
    { type: "text_delta", text: "hello" },
  );
  assert.equal(parseChatStreamEvent("text_delta", { wrong: 123 }), null);
  assert.equal(parseChatStreamEvent("unknown", { text: "x" }), null);
  assert.deepEqual(
    parseChatStreamEvent("error", { code: "not_a_real_code", message: "boom" }),
    { type: "error", code: "provider_error", message: "boom", hint: undefined },
  );
});

test("parseProviderDescriptor validates shape strictly", () => {
  assert.equal(parseProviderDescriptor(null), null);
  assert.equal(parseProviderDescriptor({ id: "x" }), null);
  assert.deepEqual(
    parseProviderDescriptor({
      id: "bridge:agy",
      kind: "local-bridge",
      label: "Antigravity (agy)",
      available: true,
      supportsMcp: true,
      supportsResume: true,
    }),
    {
      id: "bridge:agy",
      kind: "local-bridge",
      label: "Antigravity (agy)",
      available: true,
      reason: undefined,
      defaultModel: undefined,
      supportsMcp: true,
      supportsResume: true,
    },
  );
});

test("isLoopbackBridgeUrl allows only loopback addresses", () => {
  assert.equal(isLoopbackBridgeUrl("http://127.0.0.1:8091"), true);
  assert.equal(isLoopbackBridgeUrl("http://localhost:8091"), true);
  assert.equal(isLoopbackBridgeUrl("http://[::1]:8091"), true);
  assert.equal(isLoopbackBridgeUrl("https://evil.example.com"), false);
  assert.equal(isLoopbackBridgeUrl("http://0.0.0.0:8091"), false);
});

test("streamSSE reassembles split chunks and maps HTTP errors", async () => {
  const events: ChatStreamEvent[] = [];
  const controller = new AbortController();

  await streamSSE({
    url: "http://127.0.0.1:8091/v1/chat/stream",
    headers: { Authorization: "Bearer wbb_test" },
    body: { prompt: "hi" },
    signal: controller.signal,
    onEvent: (ev) => events.push(ev),
    fetchImpl: async (): Promise<Response> =>
      new Response(
        makeReadableSse([
          "event: session\ndata: {\"sessionId\":\"s",
          "-99\"}\n\nevent: text_delta\ndata: {\"text\":\"Hi \"}\n\n",
          "event: done\ndata: {\"sessionId\":\"s-99\"}\n\n",
        ]),
        { status: 200, headers: { "Content-Type": "text/event-stream" } },
      ),
  });

  assert.deepEqual(events, [
    { type: "session", sessionId: "s-99" },
    { type: "text_delta", text: "Hi " },
    { type: "done", sessionId: "s-99" },
  ]);

  const errEvents: ChatStreamEvent[] = [];
  await streamSSE({
    url: "http://127.0.0.1:8091/v1/chat/stream",
    headers: {},
    body: {},
    signal: controller.signal,
    onEvent: (ev) => errEvents.push(ev),
    fetchImpl: async (): Promise<Response> =>
      new Response(JSON.stringify({ error: "invalid pairing token" }), {
        status: 401,
      }),
  });
  assert.equal(errEvents[0]?.type, "error");
  if (errEvents[0]?.type === "error") {
    assert.equal(errEvents[0].code, "unauthorized");
    assert.equal(errEvents[0].message, "invalid pairing token");
  }
});

test("discoverBridgeProviders rejects non-loopback URLs and handles offline bridge", async () => {
  const nonLoop = await discoverBridgeProviders(
    "https://attacker.example.com",
    "wbb_tok",
  );
  assert.equal(nonLoop.ok, false);
  assert.equal(nonLoop.code, "invalid_request");

  const offline = await discoverBridgeProviders(
    "http://127.0.0.1:8091",
    "wbb_tok",
    async (): Promise<Response> => {
      throw new TypeError("Failed to fetch");
    },
  );
  assert.equal(offline.ok, false);
  assert.equal(offline.code, "bridge_offline");
});

test("streamBridgeTurn adds start hint when bridge is offline", async () => {
  const events: ChatStreamEvent[] = [];
  const controller = new AbortController();
  await streamBridgeTurn(
    "http://127.0.0.1:8091",
    "wbb_tok",
    {
      conversationId: "c1",
      providerId: "bridge:agy",
      prompt: "hi",
      signal: controller.signal,
    },
    (ev) => events.push(ev),
    async (): Promise<Response> => {
      throw new TypeError("ECONNREFUSED");
    },
  );
  assert.equal(events.length, 1);
  assert.equal(events[0]?.type, "error");
  if (events[0]?.type === "error") {
    assert.equal(events[0].code, "bridge_offline");
    assert.match(events[0].hint ?? "", /webbuilder-bridge/);
  }
});

test("providerStore separates session IDs per provider", () => {
  const store = useProviderStore.getState();
  const kAgy = makeSessionKey("conv-1", "bridge:agy");
  const kClaude = makeSessionKey("conv-1", "bridge:claude");
  store.setSessionId(kAgy, "agy-sess");
  store.setSessionId(kClaude, "claude-sess");
  assert.equal(useProviderStore.getState().sessionIds[kAgy], "agy-sess");
  assert.equal(useProviderStore.getState().sessionIds[kClaude], "claude-sess");
  store.setSessionId(kAgy, null);
  assert.equal(useProviderStore.getState().sessionIds[kAgy], undefined);
  assert.equal(useProviderStore.getState().sessionIds[kClaude], "claude-sess");
});

test("detectBridgePlatform and getBridgeLaunchCommand generate OS-specific one-liners", () => {
  assert.equal(detectBridgePlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), "windows");
  assert.equal(detectBridgePlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)"), "unix");
  assert.equal(detectBridgePlatform("Mozilla/5.0 (X11; Linux x86_64)"), "unix");
  assert.equal(
    getBridgeLaunchCommand("unix", "https://mcp.example.com/"),
    "curl -fsSL https://mcp.example.com/bridge/install.sh | sh",
  );
  assert.equal(
    getBridgeLaunchCommand("windows", "https://mcp.example.com///"),
    "irm https://mcp.example.com/bridge/install.ps1 | iex",
  );
});
