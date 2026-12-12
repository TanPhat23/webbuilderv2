import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import {
  RUNTIME_ALLOWED_MODULES,
  createRuntimeRequire,
  preloadRuntimeModules,
  runtimeCn,
} from "../packages/site-runtime/src/preview/codeRuntimeModules";
import { loadCompiledBindingsHook } from "../packages/site-runtime/src/preview/codeRuntime";
import { applyRuntimeText, mergeRuntimeElementProps } from "../packages/site-runtime/src/preview/runtimeElementProps";
import { CodeBindingsProvider, readThemeTokens } from "../packages/site-runtime/src/preview/CodeBindingsContext";
import PreviewElementLoader from "../packages/site-runtime/src/preview/PreviewElementLoader";

test("createRuntimeRequire resolves every allowlisted module and nothing else", async () => {
  const preloaded = await preloadRuntimeModules(RUNTIME_ALLOWED_MODULES);
  const require = createRuntimeRequire({ primary: "#111" }, preloaded);
  for (const specifier of RUNTIME_ALLOWED_MODULES) assert.equal(typeof require(specifier), "object", specifier);
  assert.equal(typeof require("react").useState, "function");
  assert.equal(require("react").default, require("react").default);
  assert.equal(typeof require("clsx").default, "function");
  assert.equal(typeof require("lodash-es").default, "object");
  assert.deepEqual(require("@/theme"), { theme: { primary: "#111" }, default: { primary: "#111" } });
  assert.equal(require("zod"), require("zod"), "modules are built once per require");
  for (const specifier of ["fs", "axios", "./evil", "react-dom", "@/theme/extra"]) {
    assert.throws(() => require(specifier), new RegExp(`Disallowed runtime module: "${specifier.replace(/[./]/g, "\\$&")}"`));
  }
  assert.equal(runtimeCn("p-2", false, "p-4"), "p-4");
});

test("mergeRuntimeElementProps keeps safe props and drops the rest", () => {
  const onClick = (): void => {};
  const merged = mergeRuntimeElementProps(
    { id: "a", "data-element-id": "a", className: "p-2 text-sm", style: { color: "red" } },
    {
      className: "p-4",
      style: { fontWeight: 700 },
      onClick,
      onMouseOver: () => {},
      disabled: true,
      title: "Hi",
      "aria-label": "Add",
      "data-count": 3,
      "data-obj": { no: true },
      dangerouslySetInnerHTML: { __html: "<img onerror=alert(1)>" },
      innerHTML: "x",
      constructor: "x",
      id: "hijack",
      "data-element-id": "hijack",
      href: " java\tscript:alert(1)",
      src: "JAVASCRIPT:alert(1)",
      onKeyDown: "alert(1)",
      unknownProp: 1,
    },
  );
  assert.deepEqual(merged, {
    id: "a",
    "data-element-id": "a",
    className: "text-sm p-4",
    style: { color: "red", fontWeight: 700 },
    onClick,
    disabled: true,
    title: "Hi",
    "aria-label": "Add",
    "data-count": 3,
  });
  assert.equal(
    mergeRuntimeElementProps({ id: "b" }, { href: "https://example.com", src: "/img.png" }).href,
    "https://example.com",
  );
  assert.equal(
    mergeRuntimeElementProps({ id: "b" }, { href: "vbscript:msgbox(1)", src: "data:image/svg+xml,<svg/>" }).href,
    undefined,
  );
  assert.equal(
    mergeRuntimeElementProps({ id: "b" }, { href: "data:text/html,<script>alert(1)</script>" }).href,
    undefined,
  );
  assert.equal(
    mergeRuntimeElementProps({ id: "b" }, { src: "data:image/png;base64,iVBOR==" }).src,
    "data:image/png;base64,iVBOR==",
  );
  const root = { id: "c" };
  assert.equal(mergeRuntimeElementProps(root, undefined), root);
});

test("bound text is escaped for views that render content as HTML", () => {
  const text = { id: "t", type: "Text", content: "", settings: {} } as unknown as EditorElement;
  const input = { id: "i", type: "Input", content: "", settings: {} } as unknown as EditorElement;
  assert.equal(applyRuntimeText(text, "<b>1 & 2</b>").content, "&lt;b&gt;1 &amp; 2&lt;/b&gt;");
  assert.equal(applyRuntimeText(input, "<b>").content, "<b>");
});

test("readThemeTokens keeps flat primitive entries only", () => {
  assert.deepEqual(readThemeTokens({ primary: "#000", radius: 4, dark: false, nested: { a: 1 }, list: [1] }), {
    primary: "#000",
    radius: 4,
    dark: false,
  });
  assert.deepEqual(readThemeTokens(null), {});
});

test("compiled code never runs on the server", () => {
  assert.equal(typeof window, "undefined");
  assert.equal(loadCompiledBindingsHook('throw new Error("ran on the server")', {}), null);
  const element = { id: "t", type: "Text", content: "Static", settings: {}, tailwindStyles: "" } as unknown as EditorElement;
  const html = renderToStaticMarkup(
    createElement(
      CodeBindingsProvider,
      { pageId: "p", compiledJs: 'throw new Error("ran on the server")', isPreview: true },
      createElement(PreviewElementLoader, { elements: [element] }),
    ),
  );
  assert.equal(html, '<div id="t" data-element-id="t">Static</div>');
});
