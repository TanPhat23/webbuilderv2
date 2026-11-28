import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "../apps/editor/src/features/pages";
import {
  adoptServerPreamble,
  buildPersistOnCompileFailure,
  nextSaveFailureStreak,
  readPageCodePreamble,
  resolveInitialPreamble,
  resolvePagePreamble,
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
  assert.deepEqual(resolveInitialPreamble(null, readStored), stored, "the server has none: keep the browser copy");
  assert.deepEqual(resolveInitialPreamble(undefined, readStored), stored);
  assert.deepEqual(resolveInitialPreamble({ version: 1, imports: "", top: " ", body: "" }, readStored), stored);
});

test("resolvePagePreamble reads the pages cache first and the browser copy otherwise", () => {
  const pages = [page("a", { CodePreamble: persisted }), page("b", { CodePreamble: null }), page("c")];
  const readStored = (): typeof stored => stored;
  assert.deepEqual(resolvePagePreamble(pages, "a", readStored), { imports: "", top: "const x = 1;", body: "" });
  assert.deepEqual(resolvePagePreamble(pages, "b", readStored), stored);
  assert.deepEqual(resolvePagePreamble(pages, "c", readStored), stored);
  assert.deepEqual(resolvePagePreamble(undefined, "a", readStored), stored);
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

test("buildPersistOnCompileFailure keeps the new source and the last good compiledJs", () => {
  const source = { imports: "", top: "", body: "const [n] = useState(;" };
  assert.deepEqual(buildPersistOnCompileFailure(persisted, source), {
    version: 1, ...source, compiledJs: persisted.compiledJs,
  });
  const withoutJs = { version: 1, imports: "", top: "", body: "" };
  assert.deepEqual(buildPersistOnCompileFailure(withoutJs, source), { version: 1, ...source });
  assert.deepEqual(buildPersistOnCompileFailure(null, source), { version: 1, ...source });
  assert.deepEqual(buildPersistOnCompileFailure(undefined, source), { version: 1, ...source });
  assert.equal(buildPersistOnCompileFailure(null, { imports: "", top: "", body: "" }), null, "nothing to store");
  assert.deepEqual(
    buildPersistOnCompileFailure(persisted, { imports: "", top: "", body: "" }),
    { version: 1, imports: "", top: "", body: "", compiledJs: persisted.compiledJs },
    "the last good code keeps running even when the source is emptied",
  );
});

test("adoptServerPreamble adopts only for an unedited browser-copy fallback once the server copy arrives", () => {
  const fallback = { fromStorage: true, edited: false };
  assert.deepEqual(adoptServerPreamble(fallback, persisted, stored), { imports: "", top: "const x = 1;", body: "" });
  assert.equal(adoptServerPreamble(fallback, null, stored), null, "a server with no code never replaces the browser copy");
  assert.equal(adoptServerPreamble(fallback, { version: 1, imports: "", top: "", body: "" }, stored), null);
  assert.equal(adoptServerPreamble(fallback, undefined, stored), null, "server copy not here yet");
  assert.equal(adoptServerPreamble({ fromStorage: true, edited: true }, persisted, stored), null, "never clobber edits");
  assert.equal(adoptServerPreamble({ fromStorage: false, edited: false }, persisted, stored), null, "already from the server");
  assert.equal(
    adoptServerPreamble(fallback, { version: 1, ...stored }, stored),
    null,
    "nothing to change when the copies already match",
  );
});

test("adoptServerPreamble never lets an empty fallback overwrite a non-empty server copy", () => {
  const empty = { imports: "", top: "", body: "" };
  const adopted = adoptServerPreamble({ fromStorage: true, edited: false }, persisted, empty);
  assert.deepEqual(adopted, { imports: "", top: "const x = 1;", body: "" });
});

test("nextSaveFailureStreak notifies once per streak and resets on success", () => {
  assert.deepEqual(nextSaveFailureStreak(false, "failed"), { notify: true, failing: true });
  assert.deepEqual(nextSaveFailureStreak(true, "failed"), { notify: false, failing: true });
  assert.deepEqual(nextSaveFailureStreak(true, "saved"), { notify: false, failing: false });
  assert.deepEqual(nextSaveFailureStreak(false, "saved"), { notify: false, failing: false });
});
