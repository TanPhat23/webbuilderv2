import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { redirectModules } from "./support/test-stub-modules";

redirectModules({
  "@tanstack/react-start": "./test-start-stub.ts",
  "@clerk/tanstack-react-start/server": "./test-clerk-server-stub.ts",
});

const { serverAuth } = await import("./support/test-clerk-server-stub");
const { mapApiPageToPage } = await import("../apps/editor/src/features/projects/services/project.service");
const { updateProjectPage } = await import("../apps/editor/src/features/projects/api/page.api");
const { savePageCodePreamble } = await import("../apps/editor/src/features/editor/services/code-runtime.service");
const { projectKeys } = await import("../apps/editor/src/features/projects/hooks/useProjects");
const { MAX_CODE_PREAMBLE_BYTES, codePreambleByteLength } = await import("../packages/site-runtime/src/preview/codeRuntimeContract");
const { QueryClient } = await import("@tanstack/react-query");

const API_PAGE = {
  id: "pg1",
  projectId: "p1",
  name: "Home",
  type: "sp",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
} as const;

const PREAMBLE = {
  version: 1,
  imports: 'import { useState } from "react";',
  top: "",
  body: "const [n, setN] = useState(0);",
  compiledJs: "return function useCompiledPageBindings() { return {}; };",
};

const realFetch = globalThis.fetch;
let bodies: unknown[] = [];

beforeEach(() => {
  bodies = [];
  serverAuth.userId = "user-1";
  serverAuth.token = "tok-1";
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    bodies.push(typeof init?.body === "string" ? JSON.parse(init.body) : undefined);
    return Response.json({ ...API_PAGE, codePreamble: PREAMBLE });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

test("mapApiPageToPage reads codePreamble and leaves it out when the API sends none", () => {
  assert.deepEqual(mapApiPageToPage({ ...API_PAGE, codePreamble: PREAMBLE }).CodePreamble, PREAMBLE);
  assert.equal(mapApiPageToPage({ ...API_PAGE, codePreamble: null }).CodePreamble, null);
  assert.equal(mapApiPageToPage({ ...API_PAGE, codePreamble: { imports: 1 } }).CodePreamble, null);
  assert.equal("CodePreamble" in mapApiPageToPage(API_PAGE), false);
});

test("updateProjectPage sends codePreamble, including null to clear it", async () => {
  const page = await updateProjectPage({ data: { projectId: "p1", pageId: "pg1", codePreamble: PREAMBLE } });
  assert.deepEqual(page.CodePreamble, PREAMBLE);
  await updateProjectPage({ data: { projectId: "p1", pageId: "pg1", codePreamble: null } });
  await updateProjectPage({ data: { projectId: "p1", pageId: "pg1", name: "Home" } });
  assert.deepEqual(bodies, [{ codePreamble: PREAMBLE }, { codePreamble: null }, { name: "Home" }]);
});

test("updateProjectPage rejects a malformed codePreamble before calling the API", async () => {
  const bad: unknown[] = [
    { ...PREAMBLE, script: "x" },
    { ...PREAMBLE, body: 1 },
    { imports: "", top: "" },
    { ...PREAMBLE, top: "x".repeat(50_001) },
    { ...PREAMBLE, compiledJs: "x".repeat(150_001) },
    // Each part is within its own limit but the whole is over the 250,000-byte total.
    { ...PREAMBLE, imports: "x".repeat(50_000), top: "x".repeat(50_000), body: "x".repeat(50_000), compiledJs: "x".repeat(100_001) },
  ];
  for (const codePreamble of bad) {
    await assert.rejects(
      updateProjectPage({ data: { projectId: "p1", pageId: "pg1", codePreamble } as never }),
      (error: unknown) => error instanceof Error,
      JSON.stringify(codePreamble).slice(0, 60),
    );
  }
  assert.deepEqual(bodies, []);
});

test("the total payload cap counts UTF-8 bytes of the JSON, like the API", async () => {
  assert.equal(codePreambleByteLength({ a: "é" }), 10);
  const fill = (compiledJs: string) => ({ ...PREAMBLE, imports: "", top: "", body: "", compiledJs });
  const overhead = codePreambleByteLength(fill(""));
  const atLimit = fill("x".repeat(MAX_CODE_PREAMBLE_BYTES - overhead));
  assert.equal(codePreambleByteLength(atLimit), MAX_CODE_PREAMBLE_BYTES);
  assert.equal(codePreambleByteLength(fill("x".repeat(MAX_CODE_PREAMBLE_BYTES - overhead + 1))), MAX_CODE_PREAMBLE_BYTES + 1);
  // 3-byte characters: within the per-field length limit, over the byte total.
  const wide = { ...PREAMBLE, imports: "€".repeat(50_000), top: "€".repeat(20_000), body: "", compiledJs: "€".repeat(30_000) };
  await assert.rejects(updateProjectPage({ data: { projectId: "p1", pageId: "pg1", codePreamble: wide } }));
  assert.deepEqual(bodies, []);
});

interface Gate {
  readonly opened: Promise<void>;
  open(): void;
}

function gate(): Gate {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
}

async function until(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !condition(); i++) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(condition(), true, "condition was not met in time");
}

const settle = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

test("savePageCodePreamble updates the pages cache at once and sends saves for a page in order", async () => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(projectKeys.pages("p1"), [mapApiPageToPage(API_PAGE)]);
  const first = { ...PREAMBLE, body: "first" };
  const second = { ...PREAMBLE, body: "second" };
  const firstReply = gate();
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    const index = bodies.length;
    bodies.push(typeof init?.body === "string" ? JSON.parse(init.body) : undefined);
    if (index === 0) await firstReply.opened;
    return Response.json(API_PAGE);
  }) as typeof fetch;
  const saving = [
    savePageCodePreamble(queryClient, "p1", "pg1", first),
    savePageCodePreamble(queryClient, "p1", "pg1", second),
  ];
  const pages = queryClient.getQueryData<{ CodePreamble?: unknown }[]>(projectKeys.pages("p1"));
  assert.deepEqual(pages?.[0].CodePreamble, second);
  await until(() => bodies.length >= 1);
  await settle(50);
  assert.deepEqual(bodies, [{ codePreamble: first }], "the second save waits for the first reply");
  firstReply.open();
  await Promise.all(saving);
  assert.deepEqual(bodies, [{ codePreamble: first }, { codePreamble: second }]);
  assert.equal(queryClient.getQueryState(projectKeys.pages("p1"))?.isInvalidated, false);
});

test("clearing a preamble sets CodePreamble to null in the cache and sends null", async () => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(projectKeys.pages("p1"), [mapApiPageToPage({ ...API_PAGE, codePreamble: PREAMBLE })]);
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    bodies.push(typeof init?.body === "string" ? JSON.parse(init.body) : undefined);
    // An old API that leaves the cleared field out must not bring the old code back.
    return Response.json(API_PAGE);
  }) as typeof fetch;
  const saving = savePageCodePreamble(queryClient, "p1", "pg1", null);
  const pages = queryClient.getQueryData<{ CodePreamble?: unknown }[]>(projectKeys.pages("p1"));
  assert.equal(pages?.[0].CodePreamble, null);
  assert.equal(pages !== undefined && "CodePreamble" in pages[0], true);
  await saving;
  assert.deepEqual(bodies, [{ codePreamble: null }]);
  const after = queryClient.getQueryData<{ CodePreamble?: unknown }[]>(projectKeys.pages("p1"));
  assert.equal(after?.[0].CodePreamble, null);
});

test("a failed save refetches the pages so the cache does not claim it was saved", async () => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(projectKeys.pages("p1"), [mapApiPageToPage(API_PAGE)]);
  globalThis.fetch = (async () => Response.json({ error: "nope" }, { status: 500 })) as typeof fetch;
  const realError = console.error;
  console.error = () => {};
  try {
    await assert.rejects(savePageCodePreamble(queryClient, "p1", "pg1", PREAMBLE));
  } finally {
    console.error = realError;
  }
  assert.equal(queryClient.getQueryState(projectKeys.pages("p1"))?.isInvalidated, true);
});

test("a failed save waits for a later queued save before refetching, so the refetch cannot overwrite it", async () => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(projectKeys.pages("p1"), [mapApiPageToPage(API_PAGE)]);
  const first = { ...PREAMBLE, body: "first" };
  const second = { ...PREAMBLE, body: "second" };
  const firstReply = gate();
  const secondReply = gate();
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    const index = bodies.length;
    bodies.push(typeof init?.body === "string" ? JSON.parse(init.body) : undefined);
    if (index === 0) {
      await firstReply.opened;
      return Response.json({ error: "nope" }, { status: 500 });
    }
    await secondReply.opened;
    return Response.json(API_PAGE);
  }) as typeof fetch;
  const realError = console.error;
  console.error = () => {};
  try {
    const firstSave = savePageCodePreamble(queryClient, "p1", "pg1", first);
    const secondSave = savePageCodePreamble(queryClient, "p1", "pg1", second);
    await until(() => bodies.length === 1);
    firstReply.open();
    await assert.rejects(firstSave);
    await until(() => bodies.length === 2);
    assert.equal(
      queryClient.getQueryState(projectKeys.pages("p1"))?.isInvalidated,
      false,
      "no refetch while a later save is still pending",
    );
    secondReply.open();
    await secondSave;
    assert.equal(
      queryClient.getQueryState(projectKeys.pages("p1"))?.isInvalidated,
      true,
      "the earlier failure invalidates once the last save has settled",
    );
  } finally {
    console.error = realError;
  }
});
