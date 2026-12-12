import {
  createRuntimeRequire,
  extractRequiredSpecifiers,
  preloadRuntimeModules,
  runtimeCn,
  type RuntimeModule,
} from "./codeRuntimeModules";
import type { RuntimeModuleSpecifier } from "./codeRuntimeContract";

import {
  resolveElementBindings,
  toElementBindings,
  type RuntimeBindingsMap,
  type RuntimeElementBindings,
} from "./elementBindings";

export { resolveElementBindings };
export type { RuntimeBindingsMap, RuntimeElementBindings };
export type CompiledBindingsHook = (props?: Readonly<Record<string, unknown>>) => RuntimeBindingsMap;

const CACHE_LIMIT = 32;
const factoryCache = new Map<string, CompiledBindingsHook>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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
  preloaded?: ReadonlyMap<RuntimeModuleSpecifier, RuntimeModule>,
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
  const produced: unknown = factory(
    createRuntimeRequire(themeTokens, preloaded),
    runtimeCn,
  );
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
 * Preloads only the optional heavy runtime modules referenced by `compiledJs`
 * and then instantiates the compiled bindings hook.
 */
export async function loadCompiledBindingsHookAsync(
  compiledJs: string,
  themeTokens: Readonly<Record<string, unknown>>,
): Promise<CompiledBindingsHook | null> {
  if (typeof window === "undefined" || !compiledJs.trim()) return null;
  const preloaded = await preloadRuntimeModules(
    extractRequiredSpecifiers(compiledJs),
  );
  return loadCompiledBindingsHook(compiledJs, themeTokens, preloaded);
}
