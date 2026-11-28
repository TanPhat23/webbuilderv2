import "./support/app-dom-harness";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act, createElement, type ReactElement } from "react";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { mount, type Mounted } from "./support/app-dom-harness";
import { CodeBindingsProvider, useElementCodeBindings } from "../packages/site-runtime/src/preview/CodeBindingsContext";
import { compiledFactoryCacheSize, loadCompiledBindingsHook } from "../packages/site-runtime/src/preview/codeRuntime";
import PreviewElementLoader from "../packages/site-runtime/src/preview/PreviewElementLoader";
import { parseCode } from "../apps/editor/src/features/editor/lib/code/parseCode";
import { compilePageRuntime } from "../apps/editor/src/features/editor/lib/code/compileRuntime";

const mounted: Mounted[] = [];
afterEach(async () => {
  while (mounted.length > 0) await mounted.pop()?.unmount();
});

async function settle(check: () => boolean, label: string): Promise<void> {
  for (let i = 0; i < 50; i += 1) {
    if (check()) return;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
  assert.fail(`timed out waiting for ${label}`);
}

function page(compiledJs: string, elements: EditorElement[], isPreview = true): ReactElement {
  return createElement(
    CodeBindingsProvider,
    { pageId: "page", compiledJs, isPreview },
    createElement(PreviewElementLoader, { elements }),
  );
}

const counterSource = `
import { useState } from "react";

export default function Page() {
  const [count, setCount] = useState(0);
  return (
    <section>
      <button onClick={() => setCount((c) => c + 1)}>Clicked {count} times</button>
      {count > 1 && <p>Two or more</p>}
    </section>
  );
}
`;

function compileCounter(): { compiledJs: string; elements: EditorElement[] } {
  const parsed = parseCode(counterSource, [], "page");
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.diagnostic.message);
  if (!parsed.ok) throw new Error("parse failed");
  const compiled = compilePageRuntime(parsed.preamble, parsed.elements);
  assert.ok(compiled.ok, compiled.ok ? "" : compiled.error);
  if (!compiled.ok) throw new Error("compile failed");
  return { compiledJs: compiled.compiledJs, elements: parsed.elements };
}

test("code from the code view runs live: useState, codeText, codeVisible and onClick", async () => {
  const { compiledJs, elements } = compileCounter();
  const view = await mount(page(compiledJs, elements));
  mounted.push(view);
  const button = (): HTMLButtonElement | null => view.container.querySelector("button");
  await settle(() => button()?.textContent === "Clicked 0 times", "bindings to load");
  assert.equal(view.container.textContent?.includes("Two or more"), false);

  const staticButton = button();
  for (let i = 0; i < 2; i += 1) {
    await act(async () => {
      button()?.click();
    });
  }
  assert.equal(button()?.textContent, "Clicked 2 times");
  assert.equal(view.container.textContent?.includes("Two or more"), true);
  assert.equal(button(), staticButton, "the hydrated tree is not remounted");
});

test("re-rendering with an equal but new theme object keeps the bindings", async () => {
  const { elements } = compileCounter();
  const ids = [...JSON.stringify(elements).matchAll(/"id":"([^"]+)"/g)].map((match) => match[1]);
  const bound = Object.fromEntries(ids.map((id) => [id, { text: "BOUND" }]));
  const compiledJs = `return function useCompiledPageBindings() { return ${JSON.stringify(bound)}; };`;
  const seen: Array<string | undefined> = [];
  const Probe = (): null => {
    seen.push(useElementCodeBindings(ids[0] ?? "")?.text);
    return null;
  };
  const withTheme = (theme: unknown): ReactElement =>
    createElement(
      CodeBindingsProvider,
      { pageId: "page", compiledJs, isPreview: true, theme },
      createElement(Probe),
      createElement(PreviewElementLoader, { elements }),
    );
  const view = await mount(withTheme({ primary: "#111", radius: 4 }));
  mounted.push(view);
  const isBound = (): boolean => view.container.textContent?.includes("BOUND") === true;
  await settle(isBound, "bindings to load");

  seen.length = 0;
  // Outside act, React commits each update on its own, so a transient clear shows up as an undefined render.
  const actEnvironment = Reflect.get(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", false);
  try {
    view.root.render(withTheme({ primary: "#111", radius: 4 }));
    await new Promise((resolve) => setTimeout(resolve, 50));
  } finally {
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", actEnvironment);
  }
  assert.ok(seen.length > 0, "the provider re-rendered");
  assert.deepEqual(seen.filter((text) => text !== "BOUND"), [], "an equal theme does not clear the bindings for a frame");
  assert.equal(isBound(), true);

  await view.render(withTheme({ primary: "#222", radius: 4 }));
  await settle(isBound, "bindings to reload for a changed theme");
});

test("a throwing hook falls back to the static page with a preview banner", async (t) => {
  const { elements } = compileCounter();
  const original = console.error;
  console.error = () => {};
  t.after(() => {
    console.error = original;
  });
  const failing = 'return function useCompiledPageBindings() { throw new Error("boom"); };';
  const view = await mount(page(failing, elements));
  mounted.push(view);
  await settle(() => view.container.querySelector("[data-code-runtime-error]") !== null, "the banner");
  assert.match(view.container.querySelector("[role=alert]")?.textContent ?? "", /boom/);
  assert.ok(view.container.querySelector("button"), "the static page still renders");
  await act(async () => {
    view.container.querySelector<HTMLButtonElement>("[aria-label='Dismiss page code error']")?.click();
  });
  assert.equal(view.container.querySelector("[data-code-runtime-error]"), null);
});

test("on a live site a broken factory logs to the console and shows no banner", async () => {
  const { elements } = compileCounter();
  const errors: unknown[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => errors.push(args);
  try {
    const view = await mount(page("this is not javascript", elements, false));
    mounted.push(view);
    await settle(() => errors.length > 0, "console.error");
    assert.equal(view.container.querySelector("[data-code-runtime-error]"), null);
    assert.ok(view.container.querySelector("button"));
  } finally {
    console.error = original;
  }
});

test("loaded factories are cached by code with at most 32 entries", () => {
  const first = loadCompiledBindingsHook("return function useCompiledPageBindings() { return {}; };", {});
  assert.equal(loadCompiledBindingsHook("return function useCompiledPageBindings() { return {}; };", {}), first);
  for (let i = 0; i < 40; i += 1) {
    loadCompiledBindingsHook(`return function useCompiledPageBindings() { return { n: { text: "${i}" } }; };`, {});
  }
  assert.equal(compiledFactoryCacheSize(), 32);
  assert.throws(() => loadCompiledBindingsHook("return 42;", {}), /did not produce a bindings hook/);
});

test("a factory that returns early without a hook throws a descriptive error", () => {
  const early = "if (true) return;\nreturn function useCompiledPageBindings() { return {}; };";
  assert.throws(() => loadCompiledBindingsHook(early, {}), /did not produce a bindings hook/);
  assert.throws(() => loadCompiledBindingsHook("return;", {}), /did not produce a bindings hook/);
});
