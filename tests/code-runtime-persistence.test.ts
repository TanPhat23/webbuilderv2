import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "../apps/editor/src/features/pages";
import {
  readPageCodePreamble,
  resolveInitialPreamble,
  runtimeCompileDiagnostic,
  sameCodePreamble,
  toPersistedCodePreamble,
  withPageCodePreamble,
} from "../apps/editor/src/features/editor/lib/code/runtimePersistence";

const stored = { imports: "import { useState } from \"react\";", top: "", body: "const [a] = useState(1);" };
const persisted = { version: 1, imports: "", top: "const x = 1;", body: "", compiledJs: "return function useCompiledPageBindings() { return {}; };" };

function page(id: string, extra: Partial<Page> = {}): Page {
  return {
    Id: id, Name: id, Type: "sp", Styles: null, ProjectId: "p",
    CreatedAt: new Date(0), UpdatedAt: new Date(0), DeletedAt: null, ...extra,
  };
}

test("toPersistedCodePreamble stores version 1 and clears to null when there is nothing to run", () => {
  assert.equal(toPersistedCodePreamble({ imports: " ", top: "", body: "\n" }, ""), null);
  assert.deepEqual(toPersistedCodePreamble(stored, ""), { version: 1, ...stored });
  assert.deepEqual(toPersistedCodePreamble({ imports: "", top: "", body: "" }, "js"), {
    version: 1, imports: "", top: "", body: "", compiledJs: "js",
  });
});

test("the server preamble wins; the browser copy is used only when the server has none", () => {
  const readStored = () => stored;
  assert.deepEqual(resolveInitialPreamble(persisted, readStored), { imports: "", top: "const x = 1;", body: "" });
  assert.deepEqual(resolveInitialPreamble(null, readStored), { imports: "", top: "", body: "" });
  assert.deepEqual(resolveInitialPreamble(undefined, readStored), stored);
});

test("readPageCodePreamble and withPageCodePreamble work on the pages cache", () => {
  const pages = [page("a", { CodePreamble: persisted }), page("b")];
  assert.deepEqual(readPageCodePreamble(pages, "a"), persisted);
  assert.equal(readPageCodePreamble(pages, "b"), undefined);
  assert.equal(readPageCodePreamble(pages, undefined), undefined);
  assert.equal(readPageCodePreamble(undefined, "a"), undefined);
  const next = withPageCodePreamble(pages, "b", null);
  assert.equal(next?.[1].CodePreamble, null);
  assert.equal(next?.[0], pages[0], "other pages are kept as they are");
  assert.equal(withPageCodePreamble(undefined, "a", null), undefined);
});

test("withPageCodePreamble sets CodePreamble to null explicitly when a preamble is cleared", () => {
  const pages = [page("a", { CodePreamble: persisted })];
  const next = withPageCodePreamble(pages, "a", null);
  assert.ok(next);
  assert.equal("CodePreamble" in next[0], true);
  assert.equal(next[0].CodePreamble, null);
  assert.equal(readPageCodePreamble(next, "a"), null);
});

test("sameCodePreamble treats a missing preamble as null", () => {
  assert.equal(sameCodePreamble(undefined, null), true);
  assert.equal(sameCodePreamble({ ...persisted }, persisted), true);
  assert.equal(sameCodePreamble(persisted, { ...persisted, compiledJs: "other" }), false);
  assert.equal(sameCodePreamble(undefined, persisted), false);
});

test("runtimeCompileDiagnostic marks line 1 and keeps the section in the message", () => {
  assert.deepEqual(runtimeCompileDiagnostic("body (line 2): Unexpected token"), {
    message: "This code cannot run live: body (line 2): Unexpected token",
    line: 1, column: 1, endLine: 1, endColumn: 2,
  });
});
