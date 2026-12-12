import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { runtimeCn } from "../preview/runtimeCn";
import type { RuntimeBindingsMap, RuntimeElementBindings } from "../preview/elementBindings";
import { normalizeCollectionQuery, type CollectionQuery } from "../preview/collectionQuery";
import { Evaluator, ProgramError, declareUnknown, getProp, namespace, rootScope, safe, withBudget, type Scope } from "./evaluate";
import type { Expr, PageProgram, ProgramBinding, Prop, Spread } from "./types";

type Records = readonly Readonly<Record<string, unknown>>[];

export interface ProgramEnv {
  /** A collection query's items, or an empty list while they are not loaded. */
  readonly collection: (query: CollectionQuery) => Records;
  /** An App Data table's rows, or an empty list while not loaded. */
  readonly table?: (table: string) => Records;
  /** The project's theme tokens, page code's `@/theme`. */
  readonly theme?: Readonly<Record<string, unknown>>;
  /** Optional route context for `@/route` (`useRoute`). */
  readonly route?: {
    readonly pathname?: string;
    readonly params?: Readonly<Record<string, string>>;
  };
}

const noop = safe((): void => undefined);
const identity = safe((value: unknown): unknown => value);

const NUMBER_STATICS = namespace({
  isFinite: safe((v: unknown) => Number.isFinite(v)),
  isInteger: safe((v: unknown) => Number.isInteger(v)),
  isNaN: safe((v: unknown) => Number.isNaN(v)),
  parseFloat: safe((v: unknown) => Number.parseFloat(String(v))),
  parseInt: safe((v: unknown, radix?: unknown) => Number.parseInt(String(v), radix === undefined ? undefined : Number(radix))),
  MAX_SAFE_INTEGER: Number.MAX_SAFE_INTEGER,
});

const MATH = namespace({
  ...Object.fromEntries(
    (["abs", "ceil", "floor", "round", "trunc", "sign", "sqrt", "cbrt", "log", "log10", "log2", "exp"] as const).map(
      (name) => [name, safe((v: unknown) => Math[name](Number(v)))],
    ),
  ),
  min: safe((...values: unknown[]) => Math.min(...values.map(Number))),
  max: safe((...values: unknown[]) => Math.max(...values.map(Number))),
  pow: safe((a: unknown, b: unknown) => Math.pow(Number(a), Number(b))),
  PI: Math.PI,
  E: Math.E,
});

function plainRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null) throw new ProgramError("expected an object");
  return value as Record<string, unknown>;
}

const OBJECT = namespace({
  keys: safe((v: unknown) => Object.keys(plainRecord(v))),
  values: safe((v: unknown) => Object.keys(plainRecord(v)).map((key) => getProp(v, key))),
  entries: safe((v: unknown) => Object.keys(plainRecord(v)).map((key) => [key, getProp(v, key)])),
  fromEntries: safe((entries: unknown) => {
    if (!Array.isArray(entries)) throw new ProgramError("Object.fromEntries needs an array");
    const out: Record<string, unknown> = {};
    for (const entry of entries) {
      if (!Array.isArray(entry)) continue;
      Object.defineProperty(out, String(entry[0]), { value: entry[1], enumerable: true, writable: true, configurable: true });
    }
    return out;
  }),
});

const REACT = namespace({
  useState: safe((initial: unknown) => [typeof initial === "function" ? (initial as () => unknown)() : initial, noop]),
  useReducer: safe((_reducer: unknown, initial: unknown, init?: unknown) => [
    typeof init === "function" ? (init as (v: unknown) => unknown)(initial) : initial,
    noop,
  ]),
  useMemo: safe((compute: unknown) => {
    if (typeof compute !== "function") throw new ProgramError("useMemo needs a function");
    return (compute as () => unknown)();
  }),
  useCallback: identity,
  useRef: safe((value: unknown) => ({ current: value })),
  useEffect: noop,
  useLayoutEffect: noop,
  useInsertionEffect: noop,
  useDeferredValue: identity,
});

const TEXT = (value: unknown): string =>
  value === null || value === undefined || typeof value === "boolean" ? "" : String(value);

/**
 * `useTable` where page code is read but not run (the editor canvas, server-side reads): the table
 * is empty and changes do nothing, so code that uses it still compiles and shows its empty state.
 */
const INERT_TABLE_RESULT = Object.freeze({ ok: false, error: "Tables are not available while editing." });
function makeUseTable(env: ProgramEnv): unknown {
  return safe((table: unknown) => {
    const name = typeof table === "string" ? table.trim() : "";
    const rows = name && env.table ? env.table(name) : Object.freeze([]);
    return Object.freeze({
      rows,
      total: rows.length,
      loading: false,
      error: null,
      insert: safe(() => Promise.resolve(INERT_TABLE_RESULT)),
      update: safe(() => Promise.resolve(INERT_TABLE_RESULT)),
      remove: safe(() => Promise.resolve(INERT_TABLE_RESULT)),
      refresh: noop,
    });
  });
}

const INERT_ACTION_RESULT = Object.freeze({ ok: false, error: "Server actions are not available while editing." });
const useAction = safe(() =>
  Object.freeze({
    run: safe(() => Promise.resolve(INERT_ACTION_RESULT)),
    loading: false,
    error: null,
    data: null,
  }),
);

function moduleTable(env: ProgramEnv, useCollection: unknown, useTable: unknown, useRoute: unknown): Readonly<Record<string, Readonly<Record<string, unknown>>>> {
  const theme = env.theme ?? {};
  const clsxFn = safe((...args: unknown[]) => clsx(...(args as never[])));
  return {
    react: { ...REACT, default: REACT, "*": REACT },
    "@/cms": { useCollection, "*": namespace({ useCollection }) },
    "@/data": { useTable, useAction, "*": namespace({ useTable, useAction }) },
    "@/route": { useRoute, "*": namespace({ useRoute }) },
    clsx: { clsx: clsxFn, default: clsxFn, "*": namespace({ clsx: clsxFn, default: clsxFn }) },
    "tailwind-merge": { twMerge: safe((...args: unknown[]) => twMerge(...(args as never[]))) },
    "@/theme": { theme, default: theme, "*": namespace({ theme, default: theme }) },
  };
}

function globalsFor(env: ProgramEnv): Readonly<Record<string, unknown>> {
  const useCollection = safe((collection: unknown, options?: unknown) => {
    const query = normalizeCollectionQuery(collection, options);
    return query ? env.collection(query) : [];
  });
  const routeValue = Object.freeze({
    pathname: env.route?.pathname ?? "/",
    params: Object.freeze({ ...(env.route?.params ?? {}) }),
    navigate: noop,
  });
  const useTable = makeUseTable(env);
  const useRoute = safe(() => routeValue);
  return {
    __modules: moduleTable(env, useCollection, useTable, useRoute),
    undefined,
    NaN,
    Infinity,
    Math: MATH,
    Object: OBJECT,
    JSON: namespace({ stringify: safe((v: unknown) => JSON.stringify(v)) }),
    Array: namespace({ isArray: safe((v: unknown) => Array.isArray(v)) }),
    Number: safe((v: unknown) => Number(v), NUMBER_STATICS),
    String: safe((v: unknown) => String(v)),
    Boolean: safe((v: unknown) => Boolean(v)),
    parseInt: getProp(NUMBER_STATICS, "parseInt"),
    parseFloat: getProp(NUMBER_STATICS, "parseFloat"),
    isNaN: safe((v: unknown) => Number.isNaN(Number(v))),
    isFinite: safe((v: unknown) => Number.isFinite(Number(v))),
    encodeURIComponent: safe((v: unknown) => encodeURIComponent(String(v))),
    decodeURIComponent: safe((v: unknown) => decodeURIComponent(String(v))),
    console: namespace({ log: noop, warn: noop, error: noop, info: noop }),
    cn: safe((...args: unknown[]) => runtimeCn(...(args as never[]))),
    React: REACT,
    useCollection,
    useTable,
    useAction,
    useRoute,
  };
}

function importScope(program: PageProgram, globals: Readonly<Record<string, unknown>>, scope: Scope): void {
  const modules = globals.__modules as Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  for (const [local, entry] of Object.entries(program.imports)) {
    const [specifier, imported] = Array.isArray(entry) ? entry : [];
    const table = typeof specifier === "string" ? modules[specifier] : undefined;
    if (table && typeof imported === "string" && Object.prototype.hasOwnProperty.call(table, imported)) {
      scope.declare(local, table[imported]);
    } else {
      // A module (or member) the program cannot provide, e.g. icons or zod: reading it fails.
      declareUnknown(scope, local);
    }
  }
}

function bindingFields(evaluator: Evaluator, binding: ProgramBinding, scope: Scope): RuntimeElementBindings {
  const out: { visible?: boolean; text?: string; props?: Record<string, unknown> } = {};
  if (binding.v) out.visible = Boolean(evaluator.ev(binding.v, scope));
  if (binding.x) {
    out.text = binding.x.map((part) => (typeof part === "string" ? part : TEXT(evaluator.ev(part, scope)))).join("");
  }
  if (binding.p) {
    const props = evaluator.ev({ k: "obj", p: binding.p as readonly (Prop | Spread)[] } satisfies Expr, scope) as Record<string, unknown>;
    // Event handlers only run once the page's own code has loaded and replaced these bindings.
    for (const key of Object.keys(props)) if (typeof props[key] === "function") delete props[key];
    out.props = props;
  }
  return out;
}

function elementBindings(evaluator: Evaluator, binding: ProgramBinding, scope: Scope): RuntimeElementBindings | null {
  const names = Array.isArray(binding.s) ? binding.s.filter((name): name is string => typeof name === "string") : [];
  if (names.length > 0) {
    return {
      // A list value the program cannot compute for renders as if unbound; not an error.
      scoped: (listScope) => {
        try {
          return withBudget(() => {
            const inner = scope.child();
            for (const name of names) inner.declare(name, listScope[name]);
            return bindingFields(evaluator, binding, inner);
          });
        } catch {
          return null;
        }
      },
    };
  }
  try {
    return withBudget(() => bindingFields(evaluator, binding, scope));
  } catch {
    return null;
  }
}

/**
 * The element bindings a page's code computes on first render, with initial state and the
 * collection items the env has, computed without running the code. Bindings that need
 * something the program cannot compute are left out, so those elements render as saved.
 */
export function evaluatePageProgram(program: PageProgram, env: ProgramEnv): RuntimeBindingsMap {
  const globals = globalsFor(env);
  const moduleScope = rootScope(globals);
  const evaluator = new Evaluator();
  const out: Record<string, RuntimeElementBindings> = {};
  try {
    withBudget(() => {
      importScope(program, globals, moduleScope);
      evaluator.declarations(program.top, moduleScope);
    });
    const bodyScope = moduleScope.child();
    withBudget(() => evaluator.declarations(program.body, bodyScope));
    for (const [id, binding] of Object.entries(program.bindings)) {
      if (typeof binding !== "object" || binding === null) continue;
      const bindings = elementBindings(evaluator, binding, bodyScope);
      if (bindings) out[id] = bindings;
    }
  } catch {
    // A malformed program renders as if it had no code.
  }
  return out;
}

/** Extracts string-literal table names passed to `useTable("...")` in a PageProgram. */
export function programTableNames(program: PageProgram | undefined): readonly string[] {
  if (!program) return [];
  const tableLocals = new Set<string>(["useTable"]);
  for (const [local, entry] of Object.entries(program.imports)) {
    const [specifier, imported] = Array.isArray(entry) ? entry : [];
    if (specifier === "@/data" && imported === "useTable") {
      tableLocals.add(local);
    }
  }
  const found = new Set<string>();
  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const rec = node as Record<string, unknown>;
    if (rec.k === "call" && rec.f && typeof rec.f === "object") {
      const fn = rec.f as Record<string, unknown>;
      const args = Array.isArray(rec.a) ? rec.a : [];
      const first = args[0] as Record<string, unknown> | undefined;
      if (fn.k === "id" && typeof fn.n === "string" && tableLocals.has(fn.n) && first?.k === "lit" && typeof first.v === "string" && first.v.trim()) {
        found.add(first.v.trim());
      }
    }
    for (const val of Object.values(rec)) walk(val);
  };
  walk(program.top);
  walk(program.body);
  return [...found];
}
