import type { CSSProperties } from "react";
import type { ViewRootProps } from "../elements/view-props";
import type { EditorElement } from "../types/global.type";
import { runtimeCn } from "./runtimeCn";

const EVENT_KEYS: ReadonlySet<string> = new Set([
  "onClick", "onDoubleClick", "onChange", "onInput", "onSubmit", "onFocus", "onBlur",
  "onKeyDown", "onKeyUp", "onMouseEnter", "onMouseLeave", "onPointerDown", "onPointerUp",
  "onClose", "onOpenChange", "onIndexChange",
]);

const ATTRIBUTE_KEYS: ReadonlySet<string> = new Set([
  "disabled", "value", "defaultValue", "checked", "defaultChecked", "placeholder", "href", "target",
  "rel", "src", "alt", "title", "type", "name", "role", "tabIndex", "readOnly", "required",
  "min", "max", "step", "rows", "cols", "open", "index",
]);

const BLOCKED_KEYS: ReadonlySet<string> = new Set([
  "dangerouslySetInnerHTML", "innerHTML", "outerHTML", "__proto__", "constructor", "prototype",
  "id", "data-element-id",
]);

const URL_KEYS: ReadonlySet<string> = new Set(["href", "src"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStyle(value: unknown): value is CSSProperties {
  return isRecord(value) && Object.values(value).every((v) => typeof v === "string" || typeof v === "number" || v === undefined);
}

function isPrimitiveAttribute(value: unknown): value is string | number | boolean {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

/** Browsers drop ASCII whitespace and control characters before reading a URL scheme. */
function isUnsafeUrl(key: string, value: string): boolean {
  // oxlint-disable-next-line no-control-regex -- stripping control characters is the point
  const compact = value.replace(/[\x00-\x20]/g, "");
  if (/^(?:javascript|vbscript):/i.test(compact)) return true;
  if (/^data:/i.test(compact)) {
    return key !== "src" || !/^data:image\/(?:png|jpeg|jpg|gif|webp|avif);/i.test(compact);
  }
  return false;
}

const HTML_CONTENT_TYPES: ReadonlySet<string> = new Set([
  "Text", "Span", "Label", "Heading", "Blockquote", "Button", "Link",
]);

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * The element with code-bound text as its content. Views that render content
 * as HTML get it escaped, so the text shows as written, like a JSX text child.
 */
export function applyRuntimeText(element: EditorElement, text: string): EditorElement {
  return { ...element, content: HTML_CONTENT_TYPES.has(element.type) ? escapeHtml(text) : text };
}

/** Applies code-bound props to an element's root props, keeping only safe keys and values. */
export function mergeRuntimeElementProps(
  rootProps: ViewRootProps,
  bindingProps: Readonly<Record<string, unknown>> | undefined,
): ViewRootProps {
  if (!bindingProps) return rootProps;
  const out: ViewRootProps = { ...rootProps };
  for (const [key, value] of Object.entries(bindingProps)) {
    if (BLOCKED_KEYS.has(key)) continue;
    if (key === "className") {
      if (typeof value === "string") out.className = runtimeCn(rootProps.className, value);
    } else if (key === "style") {
      if (isStyle(value)) out.style = { ...(isStyle(rootProps.style) ? rootProps.style : {}), ...value };
    } else if (EVENT_KEYS.has(key)) {
      if (typeof value === "function") out[key] = value;
    } else if (ATTRIBUTE_KEYS.has(key) || key.startsWith("aria-") || key.startsWith("data-")) {
      if (!isPrimitiveAttribute(value)) continue;
      if (URL_KEYS.has(key) && typeof value === "string" && isUnsafeUrl(key, value)) continue;
      out[key] = value;
    }
  }
  return out;
}
