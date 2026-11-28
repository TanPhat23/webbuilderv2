import assert from "node:assert/strict";
import { test } from "node:test";
import {
  VIRTUAL_CSS_PATH,
  VIRTUAL_INTERACTIONS_PATH,
  VIRTUAL_THEME_PATH,
  buildVirtualFileTree,
  findVirtualFileByPageId,
  findVirtualFileByPath,
  parseNewVirtualFilePath,
} from "../apps/editor/src/features/editor/lib/workspace/virtualFs";
import {
  generateThemeFile,
  parseThemeFile,
} from "../apps/editor/src/features/editor/lib/workspace/themeFile";

test("buildVirtualFileTree maps sp, dp, catch-all, duplicate slugs, cp components, and styles deterministically", () => {
  const files = buildVirtualFileTree(
    [
      { id: "p_home", name: "Home", slug: "", type: "sp" },
      { id: "p_about_1", name: "About", slug: "about", type: "sp" },
      { id: "p_about_2", name: "About Copy", slug: "about", type: "sp" },
      { id: "p_blog", name: "Blog Post", slug: "blog/:slug", type: "dp" },
      { id: "p_docs", name: "Docs", slug: "docs/*path", type: "dp" },
      { id: "p_root_catch", name: "Fallback", slug: "*", type: "dp" },
      { id: "cp_card", name: "Feature Card", slug: "", type: "cp" },
      { id: "p_deleted", name: "Gone", slug: "gone", type: "sp", deletedAt: "2026-01-01" },
    ],
    { canEditElements: true, canEditProject: true, hasInteractions: true },
  );

  const paths = files.map((f) => f.path);
  assert.ok(paths.includes("src/pages/index.tsx"));
  assert.ok(paths.includes("src/pages/about.tsx"));
  assert.ok(paths.includes("src/pages/about-p_abou.tsx"));
  assert.ok(paths.includes("src/pages/blog/[slug].tsx"));
  assert.ok(paths.includes("src/pages/docs/[...path].tsx"));
  assert.ok(paths.includes("src/pages/[...slug].tsx"));
  assert.ok(paths.includes("src/components/FeatureCard.tsx"));
  assert.ok(paths.includes(VIRTUAL_CSS_PATH));
  assert.ok(paths.includes(VIRTUAL_THEME_PATH));
  assert.ok(paths.includes(VIRTUAL_INTERACTIONS_PATH));
  assert.equal(paths.some((p) => p.includes("gone")), false);
  assert.equal(findVirtualFileByPageId(files, "cp_card")?.path, "src/components/FeatureCard.tsx");
  assert.equal(findVirtualFileByPath(files, "src/pages/blog/[slug].tsx")?.pageId, "p_blog");
});

test("parseNewVirtualFilePath parses valid pages/components and rejects traversal, bad extensions, and reserved names", () => {
  assert.deepEqual(parseNewVirtualFilePath("src/pages/pricing.tsx"), {
    ok: true,
    kind: "page",
    pageType: "sp",
    slug: "pricing",
    name: "Pricing",
  });
  assert.deepEqual(parseNewVirtualFilePath("src/pages/blog/[slug].tsx"), {
    ok: true,
    kind: "page",
    pageType: "dp",
    slug: "blog/:slug",
    name: "Blog",
  });
  assert.deepEqual(parseNewVirtualFilePath("src/pages/docs/[...path].tsx"), {
    ok: true,
    kind: "page",
    pageType: "dp",
    slug: "docs/*path",
    name: "Docs",
  });
  assert.deepEqual(parseNewVirtualFilePath("src/components/PricingCard.tsx"), {
    ok: true,
    kind: "component",
    name: "PricingCard",
    pascalName: "PricingCard",
  });

  for (const bad of [
    "../secret.tsx",
    "src/pages/../../evil.tsx",
    "/src/pages/abs.tsx",
    "src/pages/bad\0.tsx",
    "src/pages/ .tsx",
    "src/pages/about/ .tsx",
    "src/pages/About.tsx",
    `src/pages/${"a".repeat(250)}.tsx`,
    `src/components/A${"a".repeat(250)}.tsx`,
    "src/pages/pricing.ts",
    "src/components/lowercase.tsx",
    "src/components/nested/Card.tsx",
    "src/components/React.tsx",
    "src/styles/globals.css",
    "src/theme.ts",
    "src/utils/helper.ts",
  ]) {
    const r = parseNewVirtualFilePath(bad);
    assert.equal(r.ok, false, `expected rejection for ${bad}`);
  }
});

test("themeFile generateThemeFile and parseThemeFile round-trip valid tokens and reject invalid ones", () => {
  const src = generateThemeFile({
    primary: "#2563eb",
    fontFamily: "Inter",
    borderRadius: 12,
    shadowStyle: "lg",
  });
  assert.match(src, /export const theme = \{/);
  const parsed = parseThemeFile(src);
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.diagnostic.message);
  if (parsed.ok) {
    assert.deepEqual(parsed.theme, {
      primary: "#2563eb",
      fontFamily: "Inter",
      borderRadius: 12,
      shadowStyle: "lg",
    });
  }

  const badToken = parseThemeFile(
    `export const theme = {\n  primary: "#2563eb",\n  borderRadius: 999,\n} as const;`,
  );
  assert.equal(badToken.ok, false);
  if (!badToken.ok) {
    assert.equal(badToken.diagnostic.line, 3);
    assert.equal(badToken.diagnostic.column, 17);
  }

  const badExpr = parseThemeFile(`export const theme = { primary: getColor() } as const;`);
  assert.equal(badExpr.ok, false);
  if (!badExpr.ok) {
    assert.equal(badExpr.diagnostic.line, 1);
    assert.equal(badExpr.diagnostic.column, 33);
  }

  const protoKey = parseThemeFile(`export const theme = { ["__proto__"]: "#fff" } as const;`);
  assert.equal(protoKey.ok, false);

  const literalProtoKey = parseThemeFile(`export const theme = { "__proto__": "#fff" } as const;`);
  assert.equal(literalProtoKey.ok, false);

  const unknownKey = parseThemeFile(`export const theme = { unknownToken: "#fff" } as const;`);
  assert.equal(unknownKey.ok, false);
  if (!unknownKey.ok) {
    assert.equal(unknownKey.diagnostic.line, 1);
    assert.equal(unknownKey.diagnostic.column, 24);
  }

  const syntaxErr = parseThemeFile(`export const theme = { primary: "#fff" `);
  assert.equal(syntaxErr.ok, false);
  if (!syntaxErr.ok) {
    assert.ok(syntaxErr.diagnostic.line >= 1);
    assert.ok(syntaxErr.diagnostic.column >= 1);
  }

  assert.equal(generateThemeFile(null), "export const theme = {} as const;\n\nexport type ProjectTheme = typeof theme;\n");
});

test("virtualFs handles normalizeVirtualPath, index page creation, readOnly flags, and file:/// lookup", () => {
  assert.deepEqual(parseNewVirtualFilePath("src/pages/index.tsx"), {
    ok: true,
    kind: "page",
    pageType: "sp",
    slug: "",
    name: "Home",
  });

  const readOnlyFiles = buildVirtualFileTree(
    [{ id: "p_1", name: "Home", slug: "", type: "sp" }],
    { canEditElements: false, canEditProject: false, hasInteractions: false },
  );
  assert.equal(findVirtualFileByPath(readOnlyFiles, "file:///src/pages/index.tsx")?.readOnly, true);
  assert.equal(findVirtualFileByPath(readOnlyFiles, VIRTUAL_CSS_PATH)?.readOnly, true);
  assert.equal(findVirtualFileByPath(readOnlyFiles, VIRTUAL_THEME_PATH)?.readOnly, true);
  assert.equal(findVirtualFileByPath(readOnlyFiles, VIRTUAL_INTERACTIONS_PATH), undefined);
});
