import { createRuntimeRequire, runtimeCn } from "./codeRuntimeModules";
import type { CmsScope } from "./cmsItemScope";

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
export type CompiledBindingsHook = (props?: Readonly<Record<string, unknown>>) => RuntimeBindingsMap;

const CACHE_LIMIT = 32;
const factoryCache = new Map<string, CompiledBindingsHook>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toElementBindings(value: unknown): RuntimeElementBindings | null {
  if (!isRecord(value)) return null;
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

function toBindingsMap(value: unknown): RuntimeBindingsMap {
  if (!isRecord(value)) throw new Error("Compiled page code did not return a bindings object.");
  const out: Record<string, RuntimeElementBindings> = {};
  for (const [id, entry] of Object.entries(value)) {
    const bindings = toElementBindings(entry);
    if (bindings) out[id] = bindings;
  }
  return out;
}

function cacheKey(compiledJs: string, themeTokens: Readonly<Record<string, unknown>>): string {
  return `${JSON.stringify(themeTokens)}\x00${compiledJs}`;
}

/** Number of loaded factories kept; exported for tests. */
export function compiledFactoryCacheSize(): number {
  return factoryCache.size;
}

/**
 * Turns compiled page code into the hook that computes element bindings.
 * Returns null on the server or for empty code; throws when the code fails to load.
 */
export function loadCompiledBindingsHook(
  compiledJs: string,
  themeTokens: Readonly<Record<string, unknown>>,
): CompiledBindingsHook | null {
  if (typeof window === "undefined" || !compiledJs.trim()) return null;
  const key = cacheKey(compiledJs, themeTokens);
  const cached = factoryCache.get(key);
  if (cached) {
    factoryCache.delete(key);
    factoryCache.set(key, cached);
    return cached;
  }
  const factory = new Function("__require", "__cn", compiledJs);
  const produced: unknown = factory(createRuntimeRequire(themeTokens), runtimeCn);
  if (typeof produced !== "function") {
    throw new Error("Compiled page code did not produce a bindings hook.");
  }
  const hook: CompiledBindingsHook = (props) => toBindingsMap(produced(props));
  factoryCache.set(key, hook);
  if (factoryCache.size > CACHE_LIMIT) {
    const oldest = factoryCache.keys().next();
    if (!oldest.done) factoryCache.delete(oldest.value);
  }
  return hook;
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
