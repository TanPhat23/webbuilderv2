import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  PreviewElementLoader,
  SitePageView,
  compileElementStyleEntries,
  compileElementStylesCss as compileFromIndex,
  compileSingleElementStylesCss,
  type EditorElement,
  type LoadedSitePageData,
} from "@webbuilder/site-runtime";
import { compileElementStylesCss } from "@webbuilder/site-runtime/elements/lib/compileElementStylesCss";
import { elementUtils } from "@webbuilder/site-runtime/elements/lib/elementhelper";

function makeElement(
  id: string,
  styles: EditorElement["styles"],
  children?: EditorElement[],
): EditorElement {
  if (children) {
    return {
      id,
      type: "Frame",
      content: "",
      pageId: "p1",
      styles,
      elements: children,
    };
  }
  return {
    id,
    type: "Text",
    content: "Hi",
    pageId: "p1",
    styles,
  };
}

test("emits base and mobile-first min-width media queries in order", () => {
  const css = compileElementStylesCss([
    makeElement("hero-1", {
      default: { width: 320, opacity: 0.8, boxShadow: "0 2px 8px rgba(0,0,0,0.12)" },
      sm: { width: "600px" },
      md: { paddingTop: 24, zIndex: 10 },
      lg: { width: "960px" },
      xl: { width: "1200px" },
    }),
  ]);

  const defaultIdx = css.indexOf('[data-element-id="hero-1"]{width:320px;opacity:0.8;box-shadow:0 2px 8px rgba(0,0,0,0.12);}');
  const smIdx = css.indexOf('@media (min-width: 640px){[data-element-id="hero-1"]{width:600px;}}');
  const mdIdx = css.indexOf('@media (min-width: 768px){[data-element-id="hero-1"]{padding-top:24px;z-index:10;}}');
  const lgIdx = css.indexOf('@media (min-width: 1024px){[data-element-id="hero-1"]{width:960px;}}');
  const xlIdx = css.indexOf('@media (min-width: 1280px){[data-element-id="hero-1"]{width:1200px;}}');

  assert.ok(defaultIdx >= 0, `missing default rule in: ${css}`);
  assert.ok(defaultIdx < smIdx && smIdx < mdIdx && mdIdx < lgIdx && lgIdx < xlIdx);
});

test("walks nested container children and deduplicates repeated ids", () => {
  const child = makeElement("btn:1", { default: { height: 44 } });
  const duplicateChild = makeElement("btn:1", { default: { height: 99 } });
  const root = makeElement("sec-1", { default: { gap: 16 } }, [child, duplicateChild]);
  const css = compileElementStylesCss([root]);

  assert.ok(css.includes('[data-element-id="sec-1"]{gap:16px;}'));
  assert.ok(css.includes('[data-element-id="btn:1"]{height:44px;}'));
  assert.ok(!css.includes("99px"));
});

test("rejects CSS breakout, style-tag breakout, javascript urls, and prototype keys", () => {
  const protoStyles = Object.create({ injected: "999px" }) as Record<string, unknown>;
  protoStyles.color = "red; } body { display: none } /*";
  protoStyles.backgroundImage = "url(javascript:alert(1))";
  protoStyles.content = "</style><script>alert(1)</script>";
  protoStyles.paddingLeft = "12px";

  const css = compileElementStylesCss([
    makeElement("safe-1", {
      default: protoStyles as NonNullable<EditorElement["styles"]>["default"],
    }),
  ]);

  assert.equal(css, '[data-element-id="safe-1"]{padding-left:12px;}');
  assert.ok(!css.includes("display: none"));
  assert.ok(!css.includes("javascript:"));
  assert.ok(!css.includes("</style"));
  assert.ok(!css.includes("injected"));
});

test("rejects unclosed comments, unbalanced quotes, and trailing backslashes while preserving valid quoted values", () => {
  const css = compileElementStylesCss([
    makeElement("quote-1", {
      default: {
        color: "red /*",
        borderColor: "*/",
        content: '"unclosed',
        backgroundColor: "'unclosed",
        outlineColor: "red\\",
        fontFamily: '"Inter", sans-serif',
        backgroundImage: 'url("https://example.com/bg.jpg")',
      },
    }),
  ]);

  assert.equal(
    css,
    '[data-element-id="quote-1"]{font-family:"Inter", sans-serif;background-image:url("https://example.com/bg.jpg");}',
  );
  assert.ok(!css.includes("/*"));
  assert.ok(!css.includes("*/"));
  assert.ok(!css.includes("unclosed"));
  assert.ok(!css.includes("red\\"));
});

test("handles unitless properties, zero, non-finite numbers, empty input, and runtime exports", () => {
  assert.equal(compileElementStylesCss(undefined), "");
  assert.equal(compileElementStylesCss([]), "");
  assert.equal(compileFromIndex, compileElementStylesCss);
  assert.equal(elementUtils.compileElementStylesCss, compileElementStylesCss);

  const css = compileElementStylesCss([
    makeElement("num-1", {
      default: {
        margin: 0,
        fontWeight: 600,
        lineHeight: 1.5,
        width: Number.NaN,
        height: Number.POSITIVE_INFINITY,
      },
    }),
  ]);

  assert.equal(css, '[data-element-id="num-1"]{margin:0;font-weight:600;line-height:1.5;}');
});

test("getSafeStyles returns {} and PreviewElementLoader omits inline style while SitePageView emits @media CSS", () => {
  const el = makeElement("box-1", {
    default: { width: 300 },
    md: { width: 700 },
  });

  assert.deepEqual(elementUtils.getSafeStyles(el), {});

  const loaderHtml = renderToStaticMarkup(
    createElement(PreviewElementLoader, { elements: [el] }),
  );
  assert.ok(loaderHtml.includes('data-element-id="box-1"'));
  assert.ok(!loaderHtml.includes("style="), `unexpected inline style in: ${loaderHtml}`);

  const page = {
    id: "pg-1",
    projectId: "proj-1",
    name: "Home",
    slug: "",
    type: "sp" as const,
    createdAt: "2026-11-26T00:00:00Z",
    updatedAt: "2026-11-26T00:00:00Z",
  };
  const data: LoadedSitePageData = {
    project: {
      id: "proj-1",
      name: "Demo",
      ownerId: "owner-1",
      published: true,
      createdAt: "2026-11-26T00:00:00Z",
      updatedAt: "2026-11-26T00:00:00Z",
      views: 0,
    },
    page,
    pages: [page],
    elements: [el],
    generatedCss: "",
  };

  const pageHtml = renderToStaticMarkup(
    createElement(SitePageView, {
      data,
      mode: { kind: "domain", subdomain: "demo" },
    }),
  );
  assert.ok(pageHtml.includes('[data-element-id="box-1"]{width:300px;}'));
  assert.ok(pageHtml.includes('@media (min-width: 768px){[data-element-id="box-1"]{width:700px;}}'));
});

test("element id selectors escape only quotes, backslashes and control chars, identically with or without CSS.escape", () => {
  const elements = [
    makeElement('a"b\\c]d e.f:g', { default: { color: "red" } }),
    makeElement("line\nbreak", { default: { color: "blue" } }),
  ];
  const expected = [
    '[data-element-id="a\\"b\\\\c]d e.f:g"]{color:red;}',
    '[data-element-id="line\\a break"]{color:blue;}',
  ].join("");

  const withoutCss = compileElementStylesCss(elements);
  assert.equal(withoutCss, expected);

  const globals = globalThis as { CSS?: unknown };
  const hadCss = Object.hasOwn(globals, "CSS");
  const previous = globals.CSS;
  globals.CSS = { escape: (value: string): string => `ESCAPED(${value})` };
  try {
    assert.equal(compileElementStylesCss(elements), withoutCss, "browser CSS.escape must not change the output");
  } finally {
    if (hadCss) globals.CSS = previous;
    else delete globals.CSS;
  }

  const plain = compileElementStylesCss([makeElement("el-1_ok", { default: { color: "red" } })]);
  assert.equal(plain, '[data-element-id="el-1_ok"]{color:red;}');
});

function makeRawStyleElement(
  id: string,
  styles: Record<string, Record<string, unknown>>,
): EditorElement {
  return JSON.parse(
    JSON.stringify({
      id,
      type: "Text",
      content: "Hi",
      pageId: "p1",
      styles,
    }),
  ) as EditorElement;
}

test("supports pseudo-states, responsive state variants, CSS custom properties, and ms time units", () => {
  const el = makeRawStyleElement("btn-anim", {
    default: {
      "--btn-bg": "#111827",
      animationDuration: 350,
      transitionDuration: 200,
      transitionDelay: 0,
    },
    hover: { opacity: 0.9, transform: "translateY(-2px)" },
    focusVisible: { outlineOffset: 2 },
    "md:hover": { transform: "translateY(-4px)" },
  });

  const single = compileSingleElementStylesCss(el);
  assert.ok(
    single.includes(
      '[data-element-id="btn-anim"]{--btn-bg:#111827;animation-duration:350ms;transition-duration:200ms;transition-delay:0ms;}',
    ),
    single,
  );
  assert.ok(
    single.includes('[data-element-id="btn-anim"]:hover{opacity:0.9;transform:translateY(-2px);}'),
    single,
  );
  assert.ok(
    single.includes('[data-element-id="btn-anim"]:focus-visible{outline-offset:2px;}'),
    single,
  );
  assert.ok(
    single.includes('@media (min-width: 768px){[data-element-id="btn-anim"]:hover{transform:translateY(-4px);}}'),
    single,
  );

  const sharedStyles = { default: { color: "green" } };
  const a = makeElement("a", sharedStyles);
  const b = makeElement("b", sharedStyles);
  assert.equal(compileSingleElementStylesCss(a), '[data-element-id="a"]{color:green;}');
  assert.equal(compileSingleElementStylesCss(b), '[data-element-id="b"]{color:green;}');
});

test("SitePageView splits tailwind, per-element, project, and reveal styles into dedicated style tags", () => {
  const el1: EditorElement = {
    id: "card-1",
    type: "Text",
    content: "Hi",
    pageId: "p1",
    styles: { default: { width: 320 }, md: { width: 640 } },
    settings: { reveal: "fade-up", revealDelay: 100 },
  };
  const el2 = makeElement("card-2", { default: { padding: 12 } });
  const unstyled = makeElement("plain-3", {});

  const entries = compileElementStyleEntries([el1, unstyled, el2]);
  assert.deepEqual(
    entries.map((e) => e.id),
    ["card-1", "card-2"],
  );

  const page = {
    id: "pg-1",
    projectId: "proj-1",
    name: "Home",
    slug: "",
    type: "sp" as const,
    createdAt: "2026-11-26T00:00:00Z",
    updatedAt: "2026-11-26T00:00:00Z",
  };
  const data: LoadedSitePageData = {
    project: {
      id: "proj-1",
      name: "Demo",
      ownerId: "owner-1",
      published: true,
      createdAt: "2026-11-26T00:00:00Z",
      updatedAt: "2026-11-26T00:00:00Z",
      views: 0,
      header: { cssStyles: ".custom-badge { color: teal; }" },
    },
    page,
    pages: [page],
    elements: [el1, unstyled, el2],
    generatedCss: ".p-4{padding:1rem}",
  };

  const pageHtml = renderToStaticMarkup(
    createElement(SitePageView, {
      data,
      mode: { kind: "domain", subdomain: "demo" },
    }),
  );
  assert.match(pageHtml, /<style id="wb-tailwind-css">\.p-4\{padding:1rem\}<\/style>/);
  assert.match(pageHtml, /<style data-element-style-id="card-1">[\s\S]*width:320px;[\s\S]*<\/style>/);
  assert.match(pageHtml, /<style data-element-style-id="card-2">\[data-element-id="card-2"\]\{padding:12px;\}<\/style>/);
  assert.ok(!pageHtml.includes('data-element-style-id="plain-3"'));
  assert.match(pageHtml, /<style id="wb-project-css">\.custom-badge \{ color: teal; \}<\/style>/);
  assert.match(pageHtml, /<style id="wb-reveal-css">[\s\S]*\[data-element-id="card-1"\][\s\S]*<\/style>/);
});
