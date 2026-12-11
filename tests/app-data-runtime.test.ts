import assert from "node:assert/strict";
import { test } from "node:test";
import {
  TableStore,
  buildFilter,
  buildQuery,
  createAppDataClient,
} from "../packages/site-runtime/src/preview/appData";

interface Call {
  method: string;
  url: string;
  body: unknown;
}

function fakeFetch(handler: (call: Call) => { status?: number; body?: unknown } | Promise<{ status?: number; body?: unknown }>) {
  const calls: Call[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const call: Call = {
      method: init?.method ?? "GET",
      url: String(input),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    const { status = 200, body } = await handler(call);
    return new Response(status === 204 ? null : JSON.stringify(body ?? {}), { status });
  }) as typeof fetch;
  return { impl, calls };
}

test("where becomes the API's filter: equality, lists, null, and nothing for blanks", () => {
  assert.equal(buildFilter(undefined), undefined);
  assert.equal(buildFilter({}), undefined);
  assert.equal(buildFilter({ a: "", b: "  ", c: undefined, d: [] }), undefined);
  assert.deepEqual(buildFilter({ status: "open" }), { column: "status", op: "eq", value: "open" });
  assert.deepEqual(buildFilter({ stock: 0 }), { column: "stock", op: "eq", value: 0 });
  assert.deepEqual(buildFilter({ active: false }), { column: "active", op: "eq", value: false });
  assert.deepEqual(buildFilter({ tag: ["a", "", "b"] }), { column: "tag", op: "in", value: ["a", "b"] });
  assert.deepEqual(buildFilter({ gone: null }), { column: "gone", op: "is_null", value: true });
  assert.deepEqual(buildFilter({ b: 1, a: 2 }), { and: [{ column: "a", op: "eq", value: 2 }, { column: "b", op: "eq", value: 1 }] });
});

test("equal reads give equal requests, whatever order the options are written in", () => {
  assert.equal(
    TableStore.key("orders", { where: { b: 1, a: 2 }, limit: 5 }),
    TableStore.key("orders", { limit: 5, where: { a: 2, b: 1 } }),
  );
  assert.notEqual(TableStore.key("orders", { limit: 5 }), TableStore.key("orders", { limit: 6 }));
  assert.notEqual(TableStore.key("orders", {}), TableStore.key("products", {}));
});

test("a read asks for a bounded page, newest-first sorting, and a count", () => {
  assert.deepEqual(buildQuery("orders", { sort: "-created_at", expand: ["customer"] }), {
    table: "orders",
    sort: [{ column: "created_at", desc: true }],
    limit: 50,
    expand: ["customer"],
    countTotal: true,
  });
  assert.equal(buildQuery("t", { limit: 100000 }).limit, 200);
  assert.equal(buildQuery("t", { limit: -3 }).limit, 50);
  assert.equal(buildQuery("t", { limit: 0 }).limit, 50);
  assert.equal(buildQuery("t", { offset: 20 }).offset, 20);
  assert.equal("offset" in buildQuery("t", {}), false);
  assert.deepEqual(buildQuery("t", { sort: ["a", "-b"] }).sort, [{ column: "a" }, { column: "b", desc: true }]);
});

test("the client sends each call to the site's routes with the project and encodes names", async () => {
  const { impl, calls } = fakeFetch(({ method }) => (method === "DELETE" ? { status: 204 } : { body: { id: "r1" } }));
  const client = createAppDataClient({ projectId: "p 1", fetchImpl: impl });
  await client.insert("my table", { a: 1 });
  await client.update("orders", "id/1", { a: 2 });
  await client.remove("orders", "id/1");
  assert.deepEqual(
    calls.map((c) => `${c.method} ${c.url}`),
    [
      "POST /api/app-data/rows/my%20table?projectId=p%201",
      "PATCH /api/app-data/rows/orders/id%2F1?projectId=p%201",
      "DELETE /api/app-data/rows/orders/id%2F1?projectId=p%201",
    ],
  );
  assert.deepEqual(calls[0]?.body, { a: 1 });
  assert.equal(calls[2]?.body, undefined);
});

test("failures come back as messages a visitor can read, and never throw", async () => {
  const cases: Array<[number, unknown, RegExp]> = [
    [400, { error: "column title cannot be null" }, /title cannot be null/],
    [401, { error: "x" }, /x/],
    [403, {}, /not allowed/],
    [429, {}, /busy/],
    [500, { error: 'ERROR: relation "t" does not exist', message: "secret" }, /Something went wrong/],
    [502, "<html>bad gateway</html>", /Something went wrong/],
  ];
  for (const [status, body, expected] of cases) {
    const { impl } = fakeFetch(() => ({ status, body }));
    const result = await createAppDataClient({ projectId: "p", fetchImpl: impl }).insert("t", {});
    assert.equal(result.ok, false, String(status));
    if (!result.ok) {
      assert.match(result.error, expected, String(status));
      assert.doesNotMatch(result.error, /relation|secret|html/i, String(status));
    }
  }
  const offline = createAppDataClient({
    projectId: "p",
    fetchImpl: (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch,
  });
  const result = await offline.remove("t", "1");
  assert.equal(result.ok, false);
});

test("the store shares one request between equal reads and fills in the rows", async () => {
  const { impl, calls } = fakeFetch(() => ({ body: { rows: [{ id: "1" }, { id: "2" }], total: 7 } }));
  const store = new TableStore(createAppDataClient({ projectId: "p", fetchImpl: impl }));
  const key = TableStore.key("orders", { limit: 2 });
  store.load("orders", { limit: 2 });
  store.load("orders", { limit: 2 });
  assert.equal(store.read(key)?.loading, true);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(calls.length, 1);
  assert.deepEqual(store.read(key), { rows: [{ id: "1" }, { id: "2" }], total: 7, loading: false, error: null });
});

test("a change reloads the lists of that table only, keeping rows on screen while it loads", async () => {
  let version = 1;
  const { impl, calls } = fakeFetch(({ method, body }) => {
    if (method === "POST" && (body as { table?: string })?.table) return { body: { rows: [{ id: `v${version}` }], total: 1 } };
    return { body: { id: "new" } };
  });
  const store = new TableStore(createAppDataClient({ projectId: "p", fetchImpl: impl }));
  store.load("orders", {});
  store.load("products", {});
  await new Promise((r) => setTimeout(r, 0));
  const ordersKey = TableStore.key("orders", {});
  const productsKey = TableStore.key("products", {});
  assert.equal(store.read(ordersKey)?.rows[0]?.id, "v1");

  version = 2;
  const inserted = store.insert("orders", { note: "x" });
  await inserted;
  assert.equal(store.read(ordersKey)?.loading, true);
  assert.equal(store.read(ordersKey)?.rows[0]?.id, "v1", "rows stay while the new ones load");
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(store.read(ordersKey)?.rows[0]?.id, "v2");
  assert.equal(store.read(productsKey)?.rows[0]?.id, "v1", "another table is not reloaded");
  assert.equal(calls.filter((c) => (c.body as { table?: string })?.table === "products").length, 1);
});

test("a failed change does not reload anything, and says why", async () => {
  const { impl, calls } = fakeFetch(({ method }) => (method === "POST" && calls.length > 1 ? { status: 403, body: {} } : { body: { rows: [], total: 0 } }));
  const store = new TableStore(createAppDataClient({ projectId: "p", fetchImpl: impl }));
  store.load("orders", {});
  await new Promise((r) => setTimeout(r, 0));
  const before = calls.length;
  const result = await store.insert("orders", {});
  assert.equal(result.ok, false);
  assert.equal(calls.length, before + 1, "only the insert itself was sent");
});

test("a slow answer to an old read cannot overwrite a newer one", async () => {
  const releases: Array<() => void> = [];
  let n = 0;
  const { impl } = fakeFetch(
    () =>
      new Promise((resolve) => {
        const mine = ++n;
        releases.push(() => resolve({ body: { rows: [{ id: `read${mine}` }], total: 1 } }));
      }),
  );
  const store = new TableStore(createAppDataClient({ projectId: "p", fetchImpl: impl }));
  const key = TableStore.key("orders", {});
  store.load("orders", {}); // read 1 starts
  store.refresh("orders"); // read 2 starts while read 1 is slow
  releases[1]?.();
  await new Promise((r) => setTimeout(r, 0));
  releases[0]?.(); // the old read answers last
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(store.read(key)?.rows[0]?.id, "read2");
});

test("a failed read keeps the rows it had and reports the error", async () => {
  let fail = false;
  const { impl } = fakeFetch(() => (fail ? { status: 500, body: {} } : { body: { rows: [{ id: "1" }], total: 1 } }));
  const store = new TableStore(createAppDataClient({ projectId: "p", fetchImpl: impl }));
  store.load("orders", {});
  await new Promise((r) => setTimeout(r, 0));
  fail = true;
  store.refresh("orders");
  await new Promise((r) => setTimeout(r, 0));
  const state = store.read(TableStore.key("orders", {}));
  assert.equal(state?.rows.length, 1);
  assert.match(state?.error ?? "", /Something went wrong/);
  assert.equal(state?.loading, false);
});
