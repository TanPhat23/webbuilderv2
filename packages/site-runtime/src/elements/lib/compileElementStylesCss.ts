import type { CSSProperties } from "react";
import type { Breakpoint, EditorElement } from "../../types/elements";
import { getViewChildren } from "../element-children";

const BREAKPOINT_MEDIA: ReadonlyArray<{
  readonly bp: Breakpoint;
  readonly minWidthPx: number | null;
}> = [
  { bp: "default", minWidthPx: null },
  { bp: "sm", minWidthPx: 640 },
  { bp: "md", minWidthPx: 768 },
  { bp: "lg", minWidthPx: 1024 },
  { bp: "xl", minWidthPx: 1280 },
];

const UNITLESS_NUMBER_PROPS: ReadonlySet<string> = new Set([
  "animationIterationCount",
  "aspectRatio",
  "borderImageOutset",
  "borderImageSlice",
  "borderImageWidth",
  "columnCount",
  "columns",
  "flex",
  "flexGrow",
  "flexPositive",
  "flexShrink",
  "flexNegative",
  "flexOrder",
  "gridArea",
  "gridRow",
  "gridRowEnd",
  "gridRowSpan",
  "gridRowStart",
  "gridColumn",
  "gridColumnEnd",
  "gridColumnSpan",
  "gridColumnStart",
  "fontWeight",
  "lineClamp",
  "lineHeight",
  "opacity",
  "order",
  "orphans",
  "tabSize",
  "widows",
  "zIndex",
  "zoom",
  "scale",
]);

const CAMEL_PROP_RE = /^[a-z][a-zA-Z0-9]*$/;
const CUSTOM_PROP_RE = /^--[a-zA-Z0-9_-]+$/;
const UNSAFE_VALUE_RE = /[;{}]|\/\*|\*\/|\\$|<|javascript\s*:|expression\s*\(/i;

const TIME_MS_PROPS: ReadonlySet<string> = new Set([
  "animationDuration",
  "animationDelay",
  "transitionDuration",
  "transitionDelay",
]);

const STATE_BUCKETS: ReadonlyArray<{
  readonly keys: ReadonlyArray<string>;
  readonly pseudo: string;
}> = [
  { keys: [], pseudo: "" },
  { keys: ["hover"], pseudo: ":hover" },
  { keys: ["focus"], pseudo: ":focus" },
  { keys: ["focusVisible", "focus-visible"], pseudo: ":focus-visible" },
  { keys: ["active"], pseudo: ":active" },
  { keys: ["disabled"], pseudo: ":disabled" },
];

export interface ElementStyleEntry {
  readonly id: string;
  readonly css: string;
}

const singleElementCssCache = new WeakMap<object, Map<string, string>>();

function hasBalancedQuotes(value: string): boolean {
  let activeQuote: '"' | "'" | null = null;
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (ch === "\\") {
      i += 1;
      if (i >= value.length) return false;
      continue;
    }
    if (activeQuote === null) {
      if (ch === '"' || ch === "'") {
        activeQuote = ch;
      }
    } else if (ch === activeQuote) {
      activeQuote = null;
    }
  }
  return activeQuote === null;
}

// eslint-disable-next-line no-control-regex -- control characters are exactly what must be escaped
const SELECTOR_STRING_ESCAPE_RE = /["\\<>\x00-\x1f\x7f]/g;

/**
 * Escapes an element ID for use inside the quoted attribute selector
 * `[data-element-id="..."]`. Inside a CSS string only quotes, backslashes and
 * control characters need escaping, so this is pure string work with no
 * `CSS.escape`: the server and the browser must emit identical style text.
 */
export function escapeElementIdSelector(id: string): string {
  return id.replace(SELECTOR_STRING_ESCAPE_RE, (ch) =>
    ch === '"' || ch === "\\"
      ? `\\${ch}`
      : `\\${ch.charCodeAt(0).toString(16)} `,
  );
}

function toCssProperty(prop: string): string | null {
  if (CUSTOM_PROP_RE.test(prop)) return prop;
  if (!CAMEL_PROP_RE.test(prop)) return null;
  return prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
}

function formatCssValue(prop: string, raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return null;
    if (TIME_MS_PROPS.has(prop)) return `${raw}ms`;
    if (raw === 0 || UNITLESS_NUMBER_PROPS.has(prop)) return String(raw);
    return `${raw}px`;
  }
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || UNSAFE_VALUE_RE.test(trimmed)) return null;
  if (/[\r\n]/.test(trimmed)) return null;
  if (!hasBalancedQuotes(trimmed)) return null;
  return trimmed;
}

function forEachCssDeclaration(
  styleMap: CSSProperties | undefined,
  emit: (cssProp: string, formatted: string) => void,
): void {
  if (!styleMap || typeof styleMap !== "object" || Array.isArray(styleMap)) {
    return;
  }
  const entries: ReadonlyArray<readonly [string, unknown]> = Object.entries(styleMap);
  for (const [key, rawVal] of entries) {
    if (!Object.hasOwn(styleMap, key)) continue;
    const cssProp = toCssProperty(key);
    if (!cssProp) continue;
    const formatted = formatCssValue(key, rawVal);
    if (formatted === null) continue;
    emit(cssProp, formatted);
  }
}

function compileDeclarationBlocks(
  styleMaps: ReadonlyArray<CSSProperties>,
): string {
  if (styleMaps.length === 0) return "";
  if (styleMaps.length === 1) {
    const decls: string[] = [];
    forEachCssDeclaration(styleMaps[0], (cssProp, formatted) => {
      decls.push(`${cssProp}:${formatted};`);
    });
    return decls.join("");
  }
  const merged = new Map<string, string>();
  for (const styleMap of styleMaps) {
    forEachCssDeclaration(styleMap, (cssProp, formatted) => {
      merged.set(cssProp, formatted);
    });
  }
  const decls: string[] = [];
  for (const [cssProp, formatted] of merged) {
    decls.push(`${cssProp}:${formatted};`);
  }
  return decls.join("");
}

function readBucketStyleMaps(
  styles: EditorElement["styles"],
  bp: Breakpoint,
  keys: ReadonlyArray<string>,
): ReadonlyArray<CSSProperties> {
  if (!styles || typeof styles !== "object") return [];
  if (keys.length === 0) {
    const base = styles[bp];
    return base ? [base] : [];
  }
  const out: CSSProperties[] = [];
  for (const stateKey of keys) {
    const candidates =
      bp === "default" ? [stateKey, `default:${stateKey}`] : [`${bp}:${stateKey}`];
    for (const candidate of candidates) {
      if (!Object.hasOwn(styles, candidate)) continue;
      const value = styles[candidate];
      if (value && typeof value === "object" && !Array.isArray(value)) {
        out.push(value);
      }
    }
  }
  return out;
}

function compileElementBreakpointRules(
  el: EditorElement,
  bp: Breakpoint,
  selector: string,
  out: string[],
): void {
  for (const { keys, pseudo } of STATE_BUCKETS) {
    const block = compileDeclarationBlocks(readBucketStyleMaps(el.styles, bp, keys));
    if (!block) continue;
    out.push(`${selector}${pseudo}{${block}}`);
  }
}

function collectElementsPreOrder(
  elements: readonly EditorElement[],
  out: EditorElement[],
  seenIds: Set<string>,
): void {
  for (const el of elements) {
    if (!seenIds.has(el.id)) {
      seenIds.add(el.id);
      out.push(el);
    }
    const children = getViewChildren(el);
    if (children && children.length > 0) {
      collectElementsPreOrder(children, out, seenIds);
    }
  }
}

function compileElementsAcrossBreakpoints(
  elements: ReadonlyArray<EditorElement>,
): string {
  const chunks: string[] = [];
  for (const { bp, minWidthPx } of BREAKPOINT_MEDIA) {
    const rules: string[] = [];
    for (const el of elements) {
      const selector = `[data-element-id="${escapeElementIdSelector(el.id)}"]`;
      compileElementBreakpointRules(el, bp, selector, rules);
    }
    if (rules.length === 0) continue;
    if (minWidthPx === null) {
      chunks.push(rules.join(""));
    } else {
      chunks.push(`@media (min-width: ${minWidthPx}px){${rules.join("")}}`);
    }
  }
  return chunks.join("\n");
}

/** Compiles a single element's responsive and pseudo-state styles into scoped CSS. */
export function compileSingleElementStylesCss(el: EditorElement): string {
  const styles = el.styles;
  if (!styles || typeof styles !== "object") return "";

  let byId = singleElementCssCache.get(styles);
  const cached = byId?.get(el.id);
  if (cached !== undefined) return cached;

  const compiled = compileElementsAcrossBreakpoints([el]);
  if (!byId) {
    byId = new Map<string, string>();
    singleElementCssCache.set(styles, byId);
  }
  byId.set(el.id, compiled);
  return compiled;
}

/** Compiles each styled element into its own `{ id, css }` entry for split `<style>` injection. */
export function compileElementStyleEntries(
  elements: readonly EditorElement[] | undefined,
): ReadonlyArray<ElementStyleEntry> {
  if (!elements || elements.length === 0) return [];
  const flat: EditorElement[] = [];
  collectElementsPreOrder(elements, flat, new Set<string>());
  const entries: ElementStyleEntry[] = [];
  for (const el of flat) {
    const css = compileSingleElementStylesCss(el);
    if (css) entries.push({ id: el.id, css });
  }
  return entries;
}

/** Compiles element responsive styles into base and mobile-first `@media (min-width: ...)` CSS rules. */
export function compileElementStylesCss(
  elements: readonly EditorElement[] | undefined,
): string {
  if (!elements || elements.length === 0) return "";
  const flat: EditorElement[] = [];
  collectElementsPreOrder(elements, flat, new Set<string>());
  return compileElementsAcrossBreakpoints(flat);
}
