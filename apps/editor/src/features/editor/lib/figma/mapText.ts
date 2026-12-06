import type { CSSProperties } from "react";
import type { LeafElementTemplate } from "@webbuilder/site-runtime/types/global.type";
import type { FigmaNode, FigmaTypeStyle } from "./figmaTypes";
import { isVisible } from "./isVectorLike";
import { cssColor, px, round } from "./mapPaint";

type Level = 1 | 2 | 3 | 4 | 5 | 6;

export function headingLevel(node: FigmaNode): Level | null {
  const named = /^h([1-6])\b/i.exec(node.name.trim());
  if (named) return Number(named[1]) as Level;
  const size = node.style?.fontSize ?? 0;
  if (size >= 40) return 1;
  if (size >= 32) return 2;
  if (size >= 28) return 3;
  return null;
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const textHtml = (s: string) => escapeHtml(s).replace(/\r\n|\r|\n|\u2028/g, "<br>");

interface Marks { strong: boolean; em: boolean; u: boolean; s: boolean }
const NO_MARKS: Marks = { strong: false, em: false, u: false, s: false };
/** Overrides the sanitizer can't render (it forbids `style`); counted, not shown. */
const FLATTENED_KEYS = ["fontFamily", "fontSize", "fills", "letterSpacing", "lineHeightPx", "textCase"] as const;

function marksFor(base: FigmaTypeStyle, o: FigmaTypeStyle | undefined): { marks: Marks; flattened: boolean } {
  if (!o) return { marks: NO_MARKS, flattened: false };
  const baseWeight = base.fontWeight ?? 400;
  const weight = o.fontWeight ?? baseWeight;
  const decoration = o.textDecoration ?? base.textDecoration;
  const marks: Marks = {
    strong: weight >= 600 && baseWeight < 600,
    em: (o.italic ?? base.italic ?? false) && !base.italic,
    u: decoration === "UNDERLINE" && base.textDecoration !== "UNDERLINE",
    s: decoration === "STRIKETHROUGH" && base.textDecoration !== "STRIKETHROUGH",
  };
  const lostWeight = o.fontWeight !== undefined && o.fontWeight !== baseWeight && !marks.strong;
  const flattened = lostWeight || FLATTENED_KEYS.some((k) => o[k] !== undefined && JSON.stringify(o[k]) !== JSON.stringify(base[k]));
  return { marks, flattened };
}

function wrap(html: string, m: Marks): string {
  let out = html;
  if (m.s) out = `<s>${out}</s>`;
  if (m.u) out = `<u>${out}</u>`;
  if (m.em) out = `<em>${out}</em>`;
  if (m.strong) out = `<strong>${out}</strong>`;
  return out;
}

/** Override indexes are UTF-16 offsets (JS string indexes), as Figma's own runtime uses. */
export function richContent(node: FigmaNode): { html: string; flattenedRuns: number } {
  const chars = node.characters ?? "";
  const overrides = node.characterStyleOverrides ?? [];
  const table = node.styleOverrideTable ?? {};
  const base = node.style ?? {};
  let html = "";
  let flattenedRuns = 0;
  let i = 0;
  while (i < chars.length) {
    const id = overrides[i] ?? 0;
    let j = i + 1;
    while (j < chars.length && (overrides[j] ?? 0) === id) j++;
    // Don't split a surrogate pair across runs.
    if (j < chars.length && /[\uD800-\uDBFF]/.test(chars[j - 1])) j++;
    const { marks, flattened } = marksFor(base, id ? table[String(id)] : undefined);
    if (flattened) flattenedRuns++;
    html += wrap(textHtml(chars.slice(i, j)), marks);
    i = j;
  }
  return { html, flattenedRuns };
}

/**
 * Quoted family name for a CSS font-family value, with no generic fallback: the
 * renderer maps any value containing "sans", "serif" or "monospace" to a generic
 * class and drops the name. Characters that could end the CSS string or the
 * declaration are removed; returns null when nothing printable remains.
 */
const cssFontFamily = (family: string): string | null => {
  const safe = Array.from(family)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 0x20 && code !== 0x7f && !'"\\;{}'.includes(ch);
    })
    .join("");
  return safe ? `"${safe}"` : null;
};
const ALIGN = { LEFT: undefined, CENTER: "center", RIGHT: "right", JUSTIFIED: "justify" } as const;
const CASE = { UPPER: "uppercase", LOWER: "lowercase", TITLE: "capitalize" } as const;

export function typographyStyles(node: FigmaNode): CSSProperties {
  const s = node.style ?? {};
  const out: CSSProperties = { margin: "0px" };
  const family = s.fontFamily ? cssFontFamily(s.fontFamily) : null;
  if (family) out.fontFamily = family;
  if (s.fontSize) out.fontSize = px(s.fontSize);
  if (s.fontWeight) out.fontWeight = String(s.fontWeight);
  if (s.italic) out.fontStyle = "italic";
  if (s.lineHeightUnit === "PIXELS" && s.lineHeightPx) out.lineHeight = px(s.lineHeightPx);
  else if (s.lineHeightUnit === "FONT_SIZE_%" && s.lineHeightPercentFontSize) out.lineHeight = String(round(s.lineHeightPercentFontSize / 100));
  if (s.letterSpacing) out.letterSpacing = px(s.letterSpacing);
  const align = ALIGN[s.textAlignHorizontal ?? "LEFT"];
  if (align) out.textAlign = align;
  if (s.textCase === "SMALL_CAPS" || s.textCase === "SMALL_CAPS_FORCED") out.fontVariant = "small-caps";
  else if (s.textCase && s.textCase !== "ORIGINAL") out.textTransform = CASE[s.textCase];
  if (s.textDecoration === "UNDERLINE") out.textDecoration = "underline";
  else if (s.textDecoration === "STRIKETHROUGH") out.textDecoration = "line-through";
  const fill = (node.fills ?? []).filter(isVisible).find((p) => p.type === "SOLID" && p.color);
  if (fill?.color) out.color = cssColor(fill.color, fill.opacity ?? 1);
  const shadows = (node.effects ?? []).filter((e) => isVisible(e) && e.type === "DROP_SHADOW");
  if (shadows.length > 0) {
    out.textShadow = shadows
      .map((e) => `${px(e.offset?.x ?? 0)} ${px(e.offset?.y ?? 0)} ${px(e.radius)} ${e.color ? cssColor(e.color) : "rgba(0, 0, 0, 0.25)"}`)
      .join(", ");
  }
  return out;
}

export function mapText(node: FigmaNode): { template: LeafElementTemplate; fonts: string[]; flattenedRuns: number } {
  const { html, flattenedRuns } = richContent(node);
  const fonts = new Set<string>();
  if (node.style?.fontFamily) fonts.add(node.style.fontFamily);
  for (const o of Object.values(node.styleOverrideTable ?? {})) if (o.fontFamily) fonts.add(o.fontFamily);
  const level = headingLevel(node);
  const base = { name: node.name, content: html, styles: { default: typographyStyles(node) } };
  const template = (level ? { ...base, type: "Heading", settings: { level } } : { ...base, type: "Text" }) as LeafElementTemplate;
  return { template, fonts: [...fonts], flattenedRuns };
}
