import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_APP_DATA_BODY_BYTES,
  handleAppDataRequest,
  upstreamPath,
  type AppDataRouteDeps,
  type AppDataTarget,
} from "../apps/sites/src/server/app-data-route";

interface Forwarded {
  method: string;
  path: string;
  body: string | undefined;
  headers: Record<string, string>;
}

function setup(overrides: Partial<AppDataRouteDeps> = {}, upstream: { status: number; body: unknown } = { status: 200, body: { rows: [] } }) {
  const forwarded: Forwarded[] = [];
  const deps: AppDataRouteDeps = {
    isSameOrigin: () => true,
    resolveVisitor: async () => ({ headers: { "X-Site-User-Assertion": "signed" }, setCookieHeader: "sb=refreshed; Path=/" }),
    forward: async (call) => {
      forwarded.push({ method: call.method, path: call.path, body: call.body, headers: { ...call.headers } });
      return upstream;
    },
    ...overrides,
  };
  return { deps, forwarded };
}

const req = (method: string, qs: string, body?: string, headers: Record<string, string> = {}): Request =>
  new Request(`https://shop.example.com/api/app-data/x?${qs}`, { method, body, headers });

const QUERY: AppDataTarget = { kind: "query" };

test("a table read is forwarded with the visitor's identity, privately, with any refreshed cookie", async () => {
  const { deps, forwarded } = setup();
  const res = await handleAppDataRequest(req("POST", "projectId=p1", '{"table":"orders"}'), QUERY, deps);
  assert.equal(res.status, 200);
  assert.deepEqual(forwarded, [
    { method: "POST", path: "/api/v1/public/projects/p1/app-data/query", body: '{"table":"orders"}', headers: { "X-Site-User-Assertion": "signed" } },
  ]);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.equal(res.headers.get("set-cookie"), "sb=refreshed; Path=/");
});

test("each kind of request goes to its own API route and method", async () => {
  const cases: Array<[AppDataTarget, string, string, string]> = [
    [{ kind: "action", action: "place-order" }, "POST", "/api/v1/public/projects/p1/app-data/actions/place-order", "{}"],
    [{ kind: "insert", table: "orders" }, "POST", "/api/v1/public/projects/p1/app-data/tables/orders/rows", "{}"],
    [{ kind: "update", table: "orders", id: "abc-123" }, "PATCH", "/api/v1/public/projects/p1/app-data/tables/orders/rows/abc-123", "{}"],
    [{ kind: "delete", table: "orders", id: "abc-123" }, "DELETE", "/api/v1/public/projects/p1/app-data/tables/orders/rows/abc-123", ""],
  ];
  for (const [target, method, path, body] of cases) {
    const { deps, forwarded } = setup({}, { status: method === "DELETE" ? 204 : 200, body: {} });
    const res = await handleAppDataRequest(req(method, "projectId=p1", body === "" ? undefined : body), target, deps);
    assert.equal(res.status, method === "DELETE" ? 204 : 200, method);
    assert.equal(forwarded[0]?.path, path, method);
    assert.equal(forwarded[0]?.body, body === "" ? undefined : body, method);
  }
});

test("only the expected method is accepted for each route", async () => {
  const { deps, forwarded } = setup();
  assert.equal((await handleAppDataRequest(req("GET", "projectId=p1"), QUERY, deps)).status, 405);
  assert.equal((await handleAppDataRequest(req("DELETE", "projectId=p1"), { kind: "insert", table: "t" }, deps)).status, 405);
  assert.equal(forwarded.length, 0);
});

test("cross-site requests never reach the API or the visitor's credentials", async () => {
  let resolved = false;
  const { deps, forwarded } = setup({
    isSameOrigin: () => false,
    resolveVisitor: async () => {
      resolved = true;
      return { headers: {} };
    },
  });
  const res = await handleAppDataRequest(req("POST", "projectId=p1", "{}"), QUERY, deps);
  assert.equal(res.status, 403);
  assert.equal(forwarded.length, 0);
  assert.equal(resolved, false, "identity must not even be looked up for a cross-site request");
});

test("anything that becomes part of the upstream URL is validated first", async () => {
  const bad: Array<[string, AppDataTarget]> = [
    ["projectId=", QUERY],
    ["", QUERY],
    ["projectId=../../admin", QUERY],
    ["projectId=p1/../x", QUERY],
    ["projectId=p%2F1", QUERY],
    ["projectId=p1", { kind: "action", action: "../admin" }],
    ["projectId=p1", { kind: "action", action: "PlaceOrder" }],
    ["projectId=p1", { kind: "action", action: "" }],
    ["projectId=p1", { kind: "insert", table: "../secrets" }],
    ["projectId=p1", { kind: "insert", table: "Orders" }],
    ["projectId=p1", { kind: "insert", table: "a/b" }],
    ["projectId=p1", { kind: "insert", table: "orders?x=1" }],
    ["projectId=p1", { kind: "update", table: "orders", id: "../1" }],
    ["projectId=p1", { kind: "delete", table: "orders", id: "1?all=1" }],
    ["projectId=p1", { kind: "delete", table: "orders", id: "" }],
  ];
  for (const [qs, target] of bad) {
    const { deps, forwarded } = setup();
    const method = target.kind === "update" ? "PATCH" : target.kind === "delete" ? "DELETE" : "POST";
    const res = await handleAppDataRequest(req(method, qs, method === "DELETE" ? undefined : "{}"), target, deps);
    assert.equal(res.status, 400, `${qs} ${JSON.stringify(target)}`);
    assert.equal(forwarded.length, 0, `${qs} ${JSON.stringify(target)} was forwarded`);
  }
  assert.equal(upstreamPath("p1", { kind: "insert", table: "orders" }), "/api/v1/public/projects/p1/app-data/tables/orders/rows");
  assert.equal(upstreamPath("p 1", QUERY), null);
});

test("bodies must be JSON and small", async () => {
  const { deps, forwarded } = setup();
  assert.equal((await handleAppDataRequest(req("POST", "projectId=p1", "{not json"), QUERY, deps)).status, 400);
  assert.equal((await handleAppDataRequest(req("POST", "projectId=p1", ""), QUERY, deps)).status, 400);
  const big = JSON.stringify({ note: "x".repeat(MAX_APP_DATA_BODY_BYTES) });
  assert.equal((await handleAppDataRequest(req("POST", "projectId=p1", big), QUERY, deps)).status, 413);
  assert.equal(forwarded.length, 0);
});

test("the API's visitor-facing errors pass through, server errors do not", async () => {
  const visitorError = setup({}, { status: 403, body: { error: "You are not allowed to do that" } });
  const forbidden = await handleAppDataRequest(req("POST", "projectId=p1", "{}"), QUERY, visitorError.deps);
  assert.equal(forbidden.status, 403);
  assert.deepEqual(await forbidden.json(), { error: "You are not allowed to do that" });

  const leaking = setup({}, { status: 500, body: { error: 'ERROR: relation "app_x.orders" does not exist' } });
  const failed = await handleAppDataRequest(req("POST", "projectId=p1", "{}"), QUERY, leaking.deps);
  assert.equal(failed.status, 502);
  assert.doesNotMatch(await failed.text(), /relation|app_x/);

  const down = setup({
    forward: async () => {
      throw new Error("connect ECONNREFUSED 10.0.0.5:8080");
    },
  });
  const unreachable = await handleAppDataRequest(req("POST", "projectId=p1", "{}"), QUERY, down.deps);
  assert.equal(unreachable.status, 502);
  assert.doesNotMatch(await unreachable.text(), /10\.0\.0\.5|ECONNREFUSED/);
});

test("an anonymous visitor is forwarded without credentials", async () => {
  const { deps, forwarded } = setup({ resolveVisitor: async () => ({ headers: {} }) });
  await handleAppDataRequest(req("POST", "projectId=p1", "{}"), QUERY, deps);
  assert.deepEqual(forwarded[0]?.headers, {});
});
