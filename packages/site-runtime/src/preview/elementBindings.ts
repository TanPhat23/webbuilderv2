import { LEGACY_SCOPE_ENTRIES, type CmsScope } from "./cmsItemScope";

export interface RuntimeElementBindings {
  readonly visible?: boolean;
  readonly text?: string;
  readonly props?: Readonly<Record<string, unknown>>;
  /**
   * Set instead of the fields above when the code reads a name a list provides (`item`, or a
   * `.map()` parameter): computes them from the scope of the list value being rendered.
   */
  readonly scoped?: (scope: CmsScope) => unknown;
}
export type RuntimeBindingsMap = Readonly<Record<string, RuntimeElementBindings>>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function toElementBindings(value: unknown): RuntimeElementBindings | null {
  if (!isRecord(value)) return null;
  if (typeof value.item === "function") {
    // Compiled before scopes were named: (the list's record, the lists' values outermost first).
    const legacy = value.item;
    return {
      scoped: (scope) => legacy(scope.item ?? {}, Array.isArray(scope[LEGACY_SCOPE_ENTRIES]) ? scope[LEGACY_SCOPE_ENTRIES] : []),
    };
  }
  if (typeof value.scoped === "function") {
    const scoped = value.scoped;
    return { scoped: (scope) => scoped(scope) };
  }
  return {
    ...(typeof value.visible === "boolean" ? { visible: value.visible } : {}),
    ...(typeof value.text === "string" ? { text: value.text } : {}),
    ...(isRecord(value.props) ? { props: value.props } : {}),
  };
}


/**
 * An element's bindings for the values it renders: bindings that read `item` or a `.map()`
 * parameter are computed from the scope of the lists around it, where `item` falls back to the
 * page's own record (a dynamic page) or an empty one. A binding that throws is skipped.
 */
export function resolveElementBindings(
  raw: RuntimeElementBindings | undefined,
  data: Readonly<Record<string, unknown>> | undefined,
  scope: CmsScope = {},
): RuntimeElementBindings | undefined {
  if (!raw?.scoped) return raw;
  try {
    return toElementBindings(raw.scoped({ item: data ?? {}, ...scope })) ?? undefined;
  } catch (error) {
    if (typeof console !== "undefined") console.warn("[code-runtime] binding for a list value failed", error);
    return undefined;
  }
}
