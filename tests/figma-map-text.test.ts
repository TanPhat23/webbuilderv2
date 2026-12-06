import assert from "node:assert/strict";
import { test } from "node:test";
import { headingLevel, mapText, richContent, typographyStyles } from "../apps/editor/src/features/editor/lib/figma/mapText";
import type { FigmaNode } from "../apps/editor/src/features/editor/lib/figma/figmaTypes";
import { computeTailwindFromStylesSingle } from "@webbuilder/site-runtime/elements/lib/computeTailwindFromStyles";

const text = (extra: Partial<FigmaNode>): FigmaNode => ({
  id: "t", name: "Body", type: "TEXT", characters: "Hello", style: { fontFamily: "Inter", fontSize: 16, fontWeight: 400 }, ...extra,
});
const overridesFor = (chars: string, from: number, to: number) => Array.from(chars, (_, i) => (i >= from && i < to ? 1 : 0));

test("headingLevel uses the layer name, then font size bands", () => {
  assert.equal(headingLevel(text({ name: "H2 Section title" })), 2);
  assert.equal(headingLevel(text({ style: { fontSize: 48 } })), 1);
  assert.equal(headingLevel(text({ style: { fontSize: 34 } })), 2);
  assert.equal(headingLevel(text({ style: { fontSize: 30 } })), 3);
  assert.equal(headingLevel(text({ style: { fontSize: 16 } })), null);
});

test("richContent escapes HTML and converts newlines", () => {
  assert.equal(richContent(text({ characters: "<b>&\nnext" })).html, "&lt;b&gt;&amp;<br>next");
});

test("richContent wraps bold, italic, underline and strike runs", () => {
  const chars = "Hello bold world";
  const r = richContent(text({ characters: chars, characterStyleOverrides: overridesFor(chars, 6, 10), styleOverrideTable: { 1: { fontWeight: 700 } } }));
  assert.equal(r.html, "Hello <strong>bold</strong> world");
  assert.equal(r.flattenedRuns, 0);
  const em = richContent(text({ characters: "ab", characterStyleOverrides: [1], styleOverrideTable: { 1: { italic: true, textDecoration: "UNDERLINE" } } }));
  assert.equal(em.html, "<em><u>a</u></em>b");
});

test("richContent counts runs whose style can't be expressed", () => {
  const r = richContent(text({ characters: "ab", characterStyleOverrides: [1, 0], styleOverrideTable: { 1: { fills: [{ type: "SOLID", color: { r: 1, g: 0, b: 0, a: 1 } }] } } }));
  assert.equal(r.html, "ab");
  assert.equal(r.flattenedRuns, 1);
});

// "👋" is two UTF-16 units (index 1 and 2 of "a👋b"); each override boundary below falls inside it.
const emojiRich = (overrides: number[]) =>
  richContent(text({ characters: "a👋b", characterStyleOverrides: overrides, styleOverrideTable: { 1: { fontWeight: 700 } } }));

test("richContent keeps a surrogate pair whole when the override starts on its high unit", () => {
  assert.equal(emojiRich([0, 1, 0, 0]).html, "a<strong>👋</strong>b");
});

test("richContent keeps a surrogate pair whole when the override starts on its low unit", () => {
  const r = emojiRich([0, 0, 1, 1]);
  assert.equal(r.html, "a👋<strong>b</strong>");
  assert.equal(r.html.replace(/<\/?strong>/g, ""), "a👋b");
});

test("typographyStyles maps font, size, line height, case and color", () => {
  assert.deepEqual(
    typographyStyles(text({
      style: { fontFamily: "JetBrains Mono", fontSize: 14, fontWeight: 500, lineHeightUnit: "PIXELS", lineHeightPx: 20, letterSpacing: 0.5, textAlignHorizontal: "CENTER", textCase: "UPPER", textDecoration: "UNDERLINE" },
      fills: [{ type: "SOLID", color: { r: 0, g: 0, b: 0, a: 1 } }],
    })),
    {
      margin: "0px", fontFamily: "JetBrains Mono", fontSize: "14px", fontWeight: "500", lineHeight: "20px",
      letterSpacing: "0.5px", textAlign: "center", textTransform: "uppercase", textDecoration: "underline", color: "#000000",
    },
  );
  assert.equal(typographyStyles(text({ style: { lineHeightUnit: "FONT_SIZE_%", lineHeightPercentFontSize: 150 } })).lineHeight, "1.5");
});

test("imported font names reach the renderer as font-[Name] classes", () => {
  const classesFor = (fontFamily: string) => computeTailwindFromStylesSingle(typographyStyles(text({ style: { fontFamily } }))).split(" ");
  assert.ok(classesFor("Open Sans").includes("font-[Open_Sans]"));
  assert.ok(classesFor("Inter").includes("font-[Inter]"));
  assert.ok(!classesFor("Open Sans").includes("sans"));
});

test("typographyStyles sanitizes the bare family name", () => {
  assert.equal(typographyStyles(text({ style: { fontFamily: "Evil\n; } body{x:y}" } })).fontFamily, "Evil bodyx:y");
  assert.equal(typographyStyles(text({ style: { fontFamily: '  "Open   Sans" ' } })).fontFamily, "Open Sans");
  assert.equal(typographyStyles(text({ style: { fontFamily: ';{}"\\[],' } })).fontFamily, undefined);
});

test("mapText builds a Heading with level and reports fonts", () => {
  const r = mapText(text({ name: "Title", characters: "Big", style: { fontFamily: "Inter", fontSize: 48 } }));
  assert.equal(r.template.type, "Heading");
  assert.deepEqual((r.template as { settings?: unknown }).settings, { level: 1 });
  assert.equal(r.template.content, "Big");
  assert.deepEqual(r.fonts, ["Inter"]);
  assert.equal(mapText(text({})).template.type, "Text");
});
