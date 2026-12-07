import { createRuntimeRequire, runtimeCn } from "./codeRuntimeModules";
import type { CmsScopeEntry } from "./cmsItemScope";

export interface RuntimeElementBindings {
  readonly visible?: boolean;
  readonly text?: string;
  readonly props?: Readonly<Record<string, unknown>>;
  /**
   * Set instead of the fields above when the code reads a list's current value (`item`, or a
   * `.map()` parameter): computes them from the CMS item and the values of the enclosing lists.
   */
  readonly item?: (item: Readonly<Record<string, unknown>>, scope: readonly CmsScopeEntry[]) => unknown;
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
  if (typeof value.item === "function") {
    const item = value.item;
    return { item: (data, scope) => item(data, scope) };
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
 * parameter are computed from the CMS item (empty outside a CMS list or page) and the values of
 * the lists the element is inside. A binding that throws is skipped.
 */
export function resolveElementBindings(
  raw: RuntimeElementBindings | undefined,
  data: Readonly<Record<string, unknown>> | undefined,
  scope: readonly CmsScopeEntry[] = [],
): RuntimeElementBindings | undefined {
  if (!raw?.item) return raw;
  try {
    return toElementBindings(raw.item(data ?? {}, scope)) ?? undefined;
  } catch (error) {
    if (typeof console !== "undefined") console.warn("[code-runtime] binding for a CMS item failed", error);
    return undefined;
  }
}
