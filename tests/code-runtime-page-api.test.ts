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

