import { createContext, useContext } from "react";
import { getViewChildren } from "@webbuilder/site-runtime/elements/element-children";
import { readRepeat } from "@webbuilder/site-runtime/elements/lib/repeat";
import { isRecord } from "@webbuilder/site-runtime/lib/guards";
import { useCmsItemScope, type CmsScope } from "@webbuilder/site-runtime/preview/cmsItemScope";
import {
  resolveElementBindings,
  type RuntimeElementBindings,
} from "@webbuilder/site-runtime/preview/elementBindings";
import { useElementCodeBindings } from "@webbuilder/site-runtime/preview/ProgramBindings";
import { applyRuntimeText } from "@webbuilder/site-runtime/preview/runtimeElementProps";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { readCodeText } from "@/features/editor/lib/code/customCode";
import { getAncestorChain } from "@/features/editor/utils/element/ancestors";

const JS_METHOD_NAMES: ReadonlySet<string> = new Set([
  "toFixed",
  "toUpperCase",
  "toLowerCase",
  "toLocaleString",
  "toString",
  "trim",
  "join",
  "map",
  "filter",
  "reduce",
  "find",
  "some",
  "every",
  "length",
  "slice",
  "replace",
  "split",
  "includes",
  "startsWith",
  "endsWith",
  "concat",
]);

const JS_GLOBAL_NAMES: ReadonlySet<string> = new Set([
  "String",
  "Number",
  "Boolean",
  "Array",
  "Object",
  "Math",
  "JSON",
  "Date",
  "Intl",
  "undefined",
  "null",
  "true",
  "false",
]);

function humanizeIdentifier(raw: string): string {
  const spaced = raw
    .replace(/[_-]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .trim();
  if (!spaced) return "Dynamic text";
  return spaced
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

/**
 * Turns a raw JS expression from `settings.codeText` (e.g. `String(cat.name || "")`)
 * into a concise, end-user-friendly label (e.g. `Name`) for unresolved canvas previews.
 */
export function humanizeCodeExpression(expr: string): string {
  const trimmed = expr.trim();
  if (!trimmed) return "Dynamic text";

  const propMatches = [...trimmed.matchAll(/\.([a-zA-Z_$][a-zA-Z0-9_$]*)/g)];
  for (let i = propMatches.length - 1; i >= 0; i -= 1) {
    const prop = propMatches[i]?.[1];
    if (prop && !JS_METHOD_NAMES.has(prop)) {
      return humanizeIdentifier(prop);
    }
  }

  const identMatches = [...trimmed.matchAll(/\b([a-zA-Z_$][a-zA-Z0-9_$]*)\b/g)];
  for (const match of identMatches) {
    const ident = match[1];
    if (ident && !JS_GLOBAL_NAMES.has(ident) && !JS_METHOD_NAMES.has(ident)) {
      return humanizeIdentifier(ident);
    }
  }

  return "Dynamic text";
}

/**
 * Returns a human-readable fallback string when an element has `settings.codeText`
 * that could not be evaluated on the design canvas.
 */
export function formatFriendlyCodeText(settings: unknown): string | undefined {
  const segments = readCodeText(settings);
  if (!segments) return undefined;
  return segments
    .map((segment) => (typeof segment === "string" ? segment : humanizeCodeExpression(segment.expr)))
    .join("");
}

/**
 * Extracts unique property names accessed via `.field` in `settings.codeText`
 * (excluding JS method names and `id`), preserving source order.
 */
export function extractCodeTextFieldNames(settings: unknown): readonly string[] {
  const segments = readCodeText(settings);
  if (!segments) return [];
  const fields: string[] = [];
  const seen = new Set<string>();
  for (const segment of segments) {
    if (typeof segment === "string") continue;
    for (const match of segment.expr.matchAll(/\.([a-zA-Z_$][a-zA-Z0-9_$]*)/g)) {
      const prop = match[1];
      if (!prop || prop === "id" || JS_METHOD_NAMES.has(prop) || seen.has(prop)) continue;
      seen.add(prop);
      fields.push(prop);
    }
  }
  return fields;
}

/** Reads a non-empty stringified `item.id` from a `CmsItemScopeProvider` scope. */
export function readScopeItemId(scope: Readonly<Record<string, unknown>>): string | undefined {
  const item = scope.item;
  if (!isRecord(item)) return undefined;
  const id = item.id;
  if (typeof id === "string") {
    const trimmed = id.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof id === "number" && Number.isFinite(id)) {
    return String(id);
  }
  return undefined;
}

/** Returns true when `settings.codeText` binds the element's text to a code expression. */
export function hasCodeTextBinding(settings: unknown): boolean {
  return readCodeText(settings) !== undefined;
}

/** Returns a shallow copy of `settings` with `codeText` removed, preserving other keys. */
export function stripCodeTextSetting(settings: unknown): Record<string, unknown> | undefined {
  if (!isRecord(settings)) return undefined;
  const next: Record<string, unknown> = { ...settings };
  delete next.codeText;
  return Object.keys(next).length > 0 ? next : undefined;
}

/** Returns true when `elementId` sits inside a repeating list or CMS collection container. */
export function isInsideRepeatingElement(
  elements: EditorElement[],
  elementId: string,
): boolean {
  const chain = getAncestorChain(elements, elementId);
  return chain.slice(1).some(isRepeatingContainer);
}

export type DataBindingSourceKind = "cms" | "appData" | "api" | "code" | "none";

export interface DataBindingInfo {
  readonly isDynamicText: boolean;
  readonly isInsideRepeat: boolean;
  readonly sourceKind: DataBindingSourceKind;
  readonly sourceLabel: string | undefined;
  readonly friendlyText: string | undefined;
  readonly repeatAncestorId: string | undefined;
  readonly contentTypeId: string | undefined;
  readonly appTable: string | undefined;
}

function isRepeatingContainer(element: EditorElement): boolean {
  return (
    element.type === "CMSContentList" ||
    element.type === "CMSContentGrid" ||
    readRepeat(element.settings) !== undefined
  );
}

function readNonEmptyString(
  record: Readonly<Record<string, unknown>>,
  key: string,
): string | undefined {
  const value = record[key];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Summarizes whether an element is driven by `settings.codeText` and/or sits
 * inside a repeating CMS/data/code container, so canvas pills, banners, and
 * inspector controls give users clear, accurate guidance on where to edit.
 */
export function describeDataBinding(
  elements: EditorElement[],
  element: EditorElement,
): DataBindingInfo {
  const isDynamicText = hasCodeTextBinding(element.settings);
  const friendlyText = isDynamicText ? formatFriendlyCodeText(element.settings) : undefined;
  const ancestor = getAncestorChain(elements, element.id)
    .slice(1)
    .find(isRepeatingContainer);

  if (!ancestor) {
    return {
      isDynamicText,
      isInsideRepeat: false,
      sourceKind: isDynamicText ? "code" : "none",
      sourceLabel: isDynamicText ? "Dynamic binding" : undefined,
      friendlyText,
      repeatAncestorId: undefined,
      contentTypeId: undefined,
      appTable: undefined,
    };
  }

  const settings = isRecord(ancestor.settings) ? ancestor.settings : {};
  const sourceType = readNonEmptyString(settings, "sourceType");
  const contentTypeId = readNonEmptyString(settings, "contentTypeId");
  const appTable = readNonEmptyString(settings, "appTable");

  if (sourceType === "api") {
    return {
      isDynamicText,
      isInsideRepeat: true,
      sourceKind: "api",
      sourceLabel: "API feed",
      friendlyText,
      repeatAncestorId: ancestor.id,
      contentTypeId: undefined,
      appTable: undefined,
    };
  }

  if (contentTypeId !== undefined) {
    return {
      isDynamicText,
      isInsideRepeat: true,
      sourceKind: "cms",
      sourceLabel: "CMS collection",
      friendlyText,
      repeatAncestorId: ancestor.id,
      contentTypeId,
      appTable: undefined,
    };
  }

  if (appTable !== undefined) {
    return {
      isDynamicText,
      isInsideRepeat: true,
      sourceKind: "appData",
      sourceLabel: `Table "${appTable}"`,
      friendlyText,
      repeatAncestorId: ancestor.id,
      contentTypeId: undefined,
      appTable,
    };
  }

  if (ancestor.type === "CMSContentList" || ancestor.type === "CMSContentGrid") {
    return {
      isDynamicText,
      isInsideRepeat: true,
      sourceKind: "cms",
      sourceLabel: "CMS collection",
      friendlyText,
      repeatAncestorId: ancestor.id,
      contentTypeId: undefined,
      appTable: undefined,
    };
  }

  return {
    isDynamicText,
    isInsideRepeat: true,
    sourceKind: "code",
    sourceLabel: "Card data",
    friendlyText,
    repeatAncestorId: ancestor.id,
    contentTypeId: undefined,
    appTable: undefined,
  };
}

/** Returns true when `settings.codeProps` defines a dynamic binding for `propName`. */
export function hasDynamicCodeProp(settings: unknown, propName: string): boolean {
  if (typeof settings !== "object" || settings === null || Array.isArray(settings)) return false;
  const codeProps = (settings as Readonly<Record<string, unknown>>).codeProps;
  if (!Array.isArray(codeProps)) return false;
  const prefix = `${propName}=`;
  return codeProps.some(
    (entry) => typeof entry === "string" && entry.trimStart().startsWith(prefix),
  );
}

/** Resolves an element's runtime code bindings using the current canvas list scope. */
export function useResolvedCanvasBinding(
  elementId: string,
  data: Readonly<Record<string, unknown>> | undefined,
): RuntimeElementBindings | undefined {
  return resolveElementBindings(useElementCodeBindings(elementId), data, useCmsItemScope());
}

/**
 * Applies resolved `binding.text` on the canvas, or replaces raw `{expr}` placeholders
 * with a friendly label so JS syntax never leaks onto the visual design canvas.
 */
export function applyCanvasBindingText<T extends EditorElement>(
  element: T,
  binding: RuntimeElementBindings | undefined,
  showsCode: boolean,
): T {
  if (!showsCode) return element;
  if (binding?.text !== undefined) {
    return applyRuntimeText(element, binding.text) as T;
  }
  const friendly = formatFriendlyCodeText(element.settings);
  if (friendly !== undefined) {
    return applyRuntimeText(element, friendly) as T;
  }
  return element;
}

export function containsElementId(element: EditorElement, targetId: string): boolean {
  if (element.id === targetId) return true;
  const children = getViewChildren(element);
  if (!children?.length) return false;
  for (const child of children) {
    if (containsElementId(child, targetId)) return true;
  }
  return false;
}

export interface RepeatScopesValue {
  readonly scopes: readonly CmsScope[];
  readonly index: number;
}

const RepeatScopesContext = createContext<RepeatScopesValue | null>(null);

export const RepeatScopesProvider = RepeatScopesContext.Provider;

export interface RepeatVisibilityInfo {
  readonly index: number;
  readonly hasVisibleSibling: boolean;
}

export function shouldHideCanvasElement(
  element: EditorElement,
  binding: RuntimeElementBindings | undefined,
  eventsActive: boolean,
  selectedElementId: string | undefined,
  repeat?: RepeatVisibilityInfo,
): boolean {
  if (binding?.visible !== false) return false;
  if (eventsActive) return true;
  if (selectedElementId === undefined || !containsElementId(element, selectedElementId)) {
    return true;
  }
  if (repeat !== undefined) {
    return repeat.hasVisibleSibling ? true : repeat.index !== 0;
  }
  return false;
}

/**
 * Determines whether a canvas element should be hidden by `codeVisible`.
 * Inside a repeating list (`.map()`), selecting an element does not force
 * non-matching sibling copies open when at least one sibling is visible,
 * and reveals only the first copy when every sibling is hidden.
 */
export function useShouldHideCanvasElement(
  element: EditorElement,
  binding: RuntimeElementBindings | undefined,
  eventsActive: boolean,
  selectedElementId: string | undefined,
): boolean {
  const repeatCtx = useContext(RepeatScopesContext);
  const rawBinding = useElementCodeBindings(element.id);

  if (binding?.visible !== false) return false;
  if (eventsActive) return true;
  if (selectedElementId === undefined || !containsElementId(element, selectedElementId)) {
    return true;
  }
  if (!repeatCtx) return false;

  const hasVisibleSibling = repeatCtx.scopes.some(
    (itemScope, siblingIndex) =>
      siblingIndex !== repeatCtx.index &&
      resolveElementBindings(rawBinding, undefined, itemScope)?.visible !== false,
  );
  return shouldHideCanvasElement(element, binding, eventsActive, selectedElementId, {
    index: repeatCtx.index,
    hasVisibleSibling,
  });
}
