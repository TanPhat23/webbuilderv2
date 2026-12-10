import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SiteNavigationProvider, type SiteNavigationContextValue } from "../packages/site-runtime/src/elements/context/SiteNavigationContext";
import { useTable } from "../packages/site-runtime/src/preview/useTable";

const navigation = (projectId?: string): SiteNavigationContextValue => ({
  mode: "subdomain",
  projectId,
  pages: [],
  currentPath: "/",
  navigate: () => undefined,
}) as SiteNavigationContextValue;

function Probe({ table }: { table: unknown }): ReactElement {
  const t = useTable(table, { limit: 5 });
  return createElement("span", null, `${t.loading ? "loading" : "idle"}|${t.rows.length}|${t.error ?? "-"}|${t.total ?? "-"}`);
}

function render(table: unknown, projectId: string | undefined, withWindow: boolean): string {
  const g = globalThis as { window?: unknown };
  const before = g.window;
  if (withWindow) g.window = {};
  try {
    return renderToStaticMarkup(createElement(SiteNavigationProvider, { value: navigation(projectId) }, createElement(Probe, { table })));
  } finally {
    if (before === undefined) delete g.window;
    else g.window = before;
  }
}

test("the server and the browser's first render of a table agree, so hydration matches", () => {
  const onServer = render("orders", "p1", false);
  const inBrowser = render("orders", "p1", true);
  assert.equal(onServer, inBrowser);
  assert.match(onServer, /loading\|0\|-\|-/, "rows are empty and loading until they arrive");
});

test("a table that cannot be read (no project or no name) is idle, the same on both sides", () => {
  for (const [table, project] of [["orders", undefined], [undefined, "p1"], ["", "p1"], [42, "p1"]] as const) {
    const a = render(table, project, false);
    const b = render(table, project, true);
    assert.equal(a, b, `${String(table)} ${String(project)}`);
    assert.match(a, /idle\|0\|-\|-/);
  }
});
