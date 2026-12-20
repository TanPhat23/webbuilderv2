import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import {
  createRuntimeRequire,
  extractRequiredSpecifiers,
  preloadRuntimeModules,
  runtimeCn,
  type RuntimeModule,
  type RuntimeModuleSpecifier,
} from "../packages/site-runtime/src/preview/codeRuntimeModules";
import { compilePageRuntime } from "../apps/editor/src/features/editor/lib/code/compileRuntime";
import { parseCode } from "../apps/editor/src/features/editor/lib/code/parseCode";
import type { Preamble } from "../apps/editor/src/features/editor/lib/code/customCode";

function el(id: string, settings: Record<string, unknown>, elements: EditorElement[] = []): EditorElement {
  return { id, type: "Frame", name: id, content: "", settings, elements } as unknown as EditorElement;
}

function preamble(parts: Partial<Preamble>): Preamble {
  return { imports: "", top: "", body: "", ...parts };
}

function compileOk(p: Preamble, elements: EditorElement[] = []): string {
  const result = compilePageRuntime(p, elements);
  assert.ok(result.ok, result.ok ? "" : result.error);
  return result.ok ? result.compiledJs : "";
}

function compileError(p: Preamble, elements: EditorElement[] = []): { error: string; line?: number } {
  const result = compilePageRuntime(p, elements);
  assert.equal(result.ok, false, "expected a compile error");
  return result.ok ? { error: "" } : result;
}

/** Runs the compiled factory and renders its hook once on the server, returning the first bindings. */
function firstBindings(
  compiledJs: string,
  theme: Record<string, unknown> = {},
  preloaded?: ReadonlyMap<RuntimeModuleSpecifier, RuntimeModule>,
): Record<string, unknown> {
  const factory = new Function("__require", "__cn", compiledJs);
  const hook: unknown = factory(createRuntimeRequire(theme, preloaded), runtimeCn);
  assert.equal(typeof hook, "function");
  let captured: unknown = null;
  function Probe(): ReactElement | null {
    if (typeof hook === "function") captured = hook();
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  assert.ok(captured && typeof captured === "object");
  return JSON.parse(JSON.stringify(captured));
}

test("an empty preamble with no bound elements compiles to nothing", () => {
  assert.equal(compileOk(preamble({}), [el("a", {}), el("b", { codeProps: [] })]), "");
  assert.equal(compileOk(preamble({ imports: "  ", top: "\n", body: "" })), "");
});

test("TypeScript-only syntax is stripped from imports, top, body and bindings", () => {
  const js = compileOk(
    preamble({
      imports: 'import type { ReactNode } from "react";\nimport { useState, type FC } from "react";',
      top: [
        "interface Props { label: string }",
        "type Mode = 'a' | 'b';",
        "declare const injected: number;",
        "const LIMIT = 3 as const;",
        "const config = { mode: 'a' } satisfies { mode: Mode };",
        "function clamp<T extends number>(value: T, max?: number): number { return Math.min(value, max ?? LIMIT); }",
        "class Counter { private count: number = 0; readonly step!: number; inc(): number { return ++this.count; } }",
      ].join("\n"),
      body: "const [count] = useState<number>(clamp(5));\nconst label = (count as unknown as number).toString()!;",
    }),
    [el("t", { codeText: ["n=", { expr: "label as string" }, "/", { expr: "config.mode" }] })],
  );
  for (const leftover of ["interface", "type Mode", "satisfies", " as ", "<T", "private", "readonly", "declare", "?:", "!;"]) {
    assert.equal(js.includes(leftover), false, `compiled output still contains ${leftover}:\n${js}`);
  }
  assert.deepEqual(firstBindings(js), { t: { text: "n=3/a" } });
});

test("allowlisted imports are rewritten to __require and resolve at runtime", async () => {
  const js = compileOk(
    preamble({
      imports: [
        'import React, { useMemo as memo } from "react";',
        'import * as Icons from "lucide-react";',
        'import clsx from "clsx";',
        'import { twMerge } from "tailwind-merge";',
        'import { z } from "zod";',
        'import { toast } from "sonner";',
        'import { capitalize } from "lodash-es";',
        'import theme from "@/theme";',
      ].join("\n"),
      body: [
        "const word = memo(() => capitalize('hello'), []);",
        "const ok = z.string().safeParse(word).success && typeof toast === 'function' && typeof Icons.Check === 'object';",
        "const classes = twMerge(clsx('p-2', ok && 'p-4'));",
        "const color = theme.primary;",
        "const version = typeof React.useState;",
      ].join("\n"),
    }),
    [el("x", { codeText: [{ expr: "word" }, " ", { expr: "classes" }, " ", { expr: "color" }, " ", { expr: "version" }] })],
  );
  assert.match(js, /__require\("react"\)/);
  assert.match(js, /__require\("@\/theme"\)/);
  assert.equal(js.includes("import "), false);
  const preloaded = await preloadRuntimeModules(extractRequiredSpecifiers(js));
  assert.deepEqual(firstBindings(js, { primary: "#f00" }, preloaded), { x: { text: "Hello p-4 #f00 function" } });
});

test("imports outside the allowlist are rejected with their line", () => {
  for (const source of ['import fs from "fs";', 'import axios from "axios";', 'import { evil } from "./evil";']) {
    const failure = compileError(preamble({ imports: `import { useState } from "react";\n${source}` }));
    assert.match(failure.error, /is not available at runtime/);
    assert.equal(failure.line, 2);
  }
  assert.match(compileError(preamble({ top: "const x = await import('https://evil.test/x.js');" })).error, /dynamic import/);
  assert.match(compileError(preamble({ imports: "const x = 1;" })).error, /only import statements/);
});

test("JSX in top or body is rejected, and so is JSX as a bound value", () => {
  assert.match(compileError(preamble({ body: "const icon = <span>hi</span>;" })).error, /^body \(line 1\): JSX is not supported/);
  assert.match(compileError(preamble({ top: "const Frag = () => <></>;" })).error, /^top \(line 1\): JSX/);
  assert.match(compileError(preamble({}), [el("a", { codeProps: ["title={<b />}"] })]).error, /JSX/);
});

test("syntax errors report the section and its own line", () => {
  const failure = compileError(preamble({ body: "const a = 1;\nconst = 2;" }));
  assert.match(failure.error, /^body \(line 2\):/);
  assert.equal(failure.line, 2);
});

test("hooks, visibility, text and props compile into a working bindings hook", () => {
  const js = compileOk(
    preamble({
      imports: 'import { useState, useEffect } from "react";',
      body: "const [count, setCount] = useState(2);\nconst [open] = useState(false);\nuseEffect(() => {}, [count]);",
    }),
    [
      el("root", {}, [
        el("btn", {
          codeProps: ["onClick={() => setCount((c: number) => c + 1)}", "disabled", 'title="Add"', "{...{ 'data-count': count }}"],
          codeText: ["Clicked ", { expr: "count" }, " times"],
        }),
        el("panel", { codeVisible: "open && count > 1" }),
        el("blank", { codeText: [{ expr: "null" }, { expr: "false" }, { expr: "undefined" }, { expr: "0" }] }),
      ]),
    ],
  );
  assert.deepEqual(firstBindings(js), {
    btn: { text: "Clicked 2 times", props: { disabled: true, title: "Add", "data-count": 2 } },
    panel: { visible: false },
    blank: { text: "0" },
  });
});

test("a failing binding leaves its siblings bound", () => {
  const warn = console.warn;
  const warnings: unknown[] = [];
  console.warn = (...args: unknown[]) => warnings.push(args);
  try {
    const js = compileOk(preamble({}), [
      el("bad", { codeText: [{ expr: "missing.deep.value" }] }),
      el("good", { codeVisible: "1 + 1 === 2" }),
    ]);
    assert.deepEqual(firstBindings(js), { good: { visible: true } });
    assert.equal(warnings.length, 1);
  } finally {
    console.warn = warn;
  }
});

test("React and cn are bound implicitly unless the page declares them", () => {
  const implicit = compileOk(preamble({ body: "const [v] = React.useState(cn('p-2', 'p-4'));" }), [
    el("v", { codeText: [{ expr: "v" }] }),
  ]);
  assert.deepEqual(firstBindings(implicit), { v: { text: "p-4" } });
  const own = compileOk(preamble({ top: "const cn = (...xs: string[]) => xs.join('+');" }), [
    el("v", { codeText: [{ expr: "cn('a', 'b')" }] }),
  ]);
  assert.deepEqual(firstBindings(own), { v: { text: "a+b" } });
});

test("output larger than 150 KB is rejected", () => {
  const big = `const blob = "${"x".repeat(49_000)}";`;
  const failure = compileError(preamble({ imports: "", top: big, body: big }), [
    el("a", { codeText: [{ expr: `"${"y".repeat(1_900)}"` }] }),
    ...Array.from({ length: 30 }, (_, i) => el(`e${i}`, { codeText: [{ expr: `"${"z".repeat(1_900)}"` }] })),
  ]);
  assert.equal(failure.error, "Compiled runtime exceeds 150 KB limit.");
});

test("code that cannot run as a function body is rejected", () => {
  const awaited = compileError(preamble({ body: "const r = await Promise.resolve(1);" }));
  assert.match(awaited.error, /cannot run|await/i);
  assert.match(compileError(preamble({ top: "const r = await Promise.resolve(1);" })).error, /cannot run|await/i);
  assert.match(compileError(preamble({ top: "const url = import.meta.url;" })).error, /^top \(line 1\): import\.meta is not supported/);
  assert.match(compileError(preamble({ body: "const url = import.meta.env;" })).error, /^body \(line 1\): import\.meta is not supported/);
});

test("a TypeScript this parameter is stripped", () => {
  const js = compileOk(
    preamble({ top: "function describe(this: unknown, a: number): number { return a + 1; }" }),
    [el("n", { codeText: [{ expr: "describe(1)" }] })],
  );
  assert.equal(js.includes("this:"), false);
  assert.deepEqual(firstBindings(js), { n: { text: "2" } });
});

test("return at the top level of top is rejected", () => {
  const failure = compileError(preamble({ top: "const a = 1;\nreturn a;" }));
  assert.match(failure.error, /^top \(line 2\): .*cannot return/);
  assert.equal(failure.line, 2);
});

test("reserved internal identifiers are rejected by name", () => {
  const cases: [Partial<Preamble>, string, string][] = [
    [{ body: "const __wbBindings = 1;" }, "__wbBindings", "body"],
    [{ top: "function __wbText() {}" }, "__wbText", "top"],
    [{ top: "const __wbWarn = 1;" }, "__wbWarn", "top"],
    [{ top: "const __require = 1;" }, "__require", "top"],
    [{ body: "let __cn = 1;" }, "__cn", "body"],
    [{ imports: 'import { z as __cn } from "zod";' }, "__cn", "imports"],
  ];
  for (const [parts, name, section] of cases) {
    const failure = compileError(preamble(parts));
    assert.match(failure.error, new RegExp(`^${section} \\(line 1\\): "${name}" is a reserved identifier`));
    assert.equal(failure.line, 1);
  }
});

test("a code prop that is too long is an error, not silently dropped", () => {
  const long = `title="${"x".repeat(2_001)}"`;
  const failure = compileError(preamble({}), [el("wide", { codeProps: ["disabled", long] })]);
  assert.match(failure.error, /wide/);
  assert.match(failure.error, /2000 characters/);
});

test("a local component waiting to be ported is drawn inline and does not stop the page code from running", () => {
  const code = `
    import React, { useState } from 'react';

    function PriceCard({ plan = "Basic" }: { plan?: string }) {
      return <article className="p-4"><h3>{plan}</h3></article>;
    }

    export default function Page() {
      const [count] = useState(0);
      return (
        <section data-element-id="sec">
          <p>Count: {count}</p>
          <PriceCard plan="Pro" />
        </section>
      );
    }
  `;
  const parsed = parseCode(code, [], "page_rt", { mode: "preview" });
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.diagnostic.message);
  assert.deepEqual(parsed.pendingComponentNames, ["PriceCard"]);
  assert.match(parsed.preamble.top, /function PriceCard/, "the source keeps the component until it is ported");
  const compiled = compilePageRuntime(parsed.runtimePreamble, parsed.elements);
  assert.ok(compiled.ok, compiled.ok ? "" : compiled.error);
  assert.match(compiled.compiledJs, /useState\(0\)/);
});

test("useTable is available without an import, and from @/data, and is the runtime hook", () => {
  const ambient = compileOk(
    preamble({ body: "const orders = useTable('orders', { limit: 5 });" }),
    [el("t", { codeText: [{ expr: "typeof orders.insert + ':' + orders.rows.length + ':' + orders.loading" }] })],
  );
  assert.ok(ambient.includes('__require("@/data").useTable'), ambient);
  // Without a project or a browser, a table is empty and idle, and its changes are functions.
  assert.deepEqual(firstBindings(ambient), { t: { text: "function:0:false" } });

  const imported = compileOk(
    preamble({ imports: 'import { useTable } from "@/data";', body: "const t = useTable('orders');" }),
    [el("t", { codeText: [{ expr: "t.rows.length" }] })],
  );
  assert.deepEqual(firstBindings(imported), { t: { text: "0" } });
});

test("a module that is not allowlisted is still refused next to @/data", () => {
  const require = createRuntimeRequire({});
  assert.equal(typeof require("@/data").useTable, "function");
  assert.equal(typeof require("@/route").useRoute, "function");
  assert.throws(() => require("@/data/extra"), /Disallowed/);
  assert.throws(() => require("@/database"), /Disallowed/);
  assert.throws(() => require("@/route/extra"), /Disallowed/);
});

test("useRoute is available without an import, and from @/route, and returns route defaults outside navigation", () => {
  const ambient = compileOk(
    preamble({ body: "const route = useRoute();" }),
    [el("r", { codeText: [{ expr: "route.pathname + ':' + (route.params.slug ?? 'none') + ':' + typeof route.navigate" }] })],
  );
  assert.ok(ambient.includes('__require("@/route").useRoute'), ambient);
  assert.deepEqual(firstBindings(ambient), { r: { text: "/:none:function" } });

  const imported = compileOk(
    preamble({ imports: 'import { useRoute } from "@/route";', body: "const route = useRoute();" }),
    [el("r", { codeText: [{ expr: "route.pathname" }] })],
  );
  assert.deepEqual(firstBindings(imported), { r: { text: "/" } });
});
