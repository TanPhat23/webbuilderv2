import React, { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { RuntimeBindingsMap, RuntimeElementBindings } from "./elementBindings";
import type { PageProgram } from "../program/types";
import { evaluatePageProgram } from "../program/pageProgram";
import { useCollectionCache } from "./collectionCache";
import { collectionQueryKey } from "./collectionQuery";
import { useSiteNavigationOptional } from "../elements/context/SiteNavigationContext";

/**
 * The data-only half of page bindings: a store of element bindings and the page program that
 * computes their first frame. Nothing here executes page code, so the Editor canvas can use it;
 * CodeBindingsContext adds the runner that does, for the sites origin only.
 */

export const EMPTY_BINDINGS: RuntimeBindingsMap = {};

export interface BindingsStore {
  get(): RuntimeBindingsMap;
  /** What the page shows before its code runs: the program's first frame, or nothing. */
  initial(): RuntimeBindingsMap;
  set(next: RuntimeBindingsMap): void;
  /** Back to the initial bindings, e.g. when the code changes or fails. */
  reset(): void;
  setInitial(next: RuntimeBindingsMap): void;
  subscribe(listener: () => void): () => void;
}

export function createBindingsStore(initial: RuntimeBindingsMap): BindingsStore {
  let base = initial;
  let current: RuntimeBindingsMap | null = null;
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of listeners) listener();
  };
  return {
    get: () => current ?? base,
    initial: () => base,
    set(next) {
      if (next === current) return;
      current = next;
      notify();
    },
    reset() {
      if (current === null) return;
      current = null;
      notify();
    },
    setInitial(next) {
      if (next === base) return;
      base = next;
      if (current === null) notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export const CodeBindingsStoreContext = createContext<BindingsStore | null>(null);

const noSubscription = (): (() => void) => () => {};

/**
 * One element's code bindings: the page program's first frame on the server and until the code
 * loads, then the live ones; undefined without page code or when the program cannot compute them.
 */
export function useElementCodeBindings(elementId: string): RuntimeElementBindings | undefined {
  const store = useContext(CodeBindingsStoreContext);
  return useSyncExternalStore(
    store ? store.subscribe : noSubscription,
    () => store?.get()[elementId],
    () => store?.initial()[elementId],
  );
}

export type CanvasAppTables = Readonly<Record<string, readonly Readonly<Record<string, unknown>>[]>>;

/** The bindings a page program computes with the collection items this page has loaded. */
export function useProgramBindings(
  program: PageProgram | undefined,
  theme: Readonly<Record<string, unknown>>,
  tables?: CanvasAppTables,
): RuntimeBindingsMap {
  const cache = useCollectionCache();
  const nav = useSiteNavigationOptional();
  // Recomputed as the page's collections load.
  const version = useSyncExternalStore(cache.subscribe, cache.getVersion, cache.getVersion);
  const route = useMemo(() => {
    if (!nav) return undefined;
    const params =
      nav.itemSlug && (!nav.params || nav.params.slug === undefined)
        ? { ...nav.params, slug: nav.itemSlug }
        : nav.params;
    return { pathname: nav.currentPath, params };
  }, [nav]);
  return useMemo(
    () =>
      program
        ? evaluatePageProgram(program, {
            collection: (query) => cache.read(collectionQueryKey(query))?.data ?? [],
            table: (name) => tables?.[name] ?? [],
            theme,
            route,
          })
        : EMPTY_BINDINGS,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- version stands for the cache's contents
    [program, cache, theme, route, tables, version],
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Flat primitive entries of the project's styles, exposed to page code as `@/theme`. */
export function readThemeTokens(theme: unknown): Readonly<Record<string, string | number | boolean>> {
  const tokens: Record<string, string | number | boolean> = {};
  if (!isRecord(theme)) return tokens;
  for (const [key, value] of Object.entries(theme)) {
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") tokens[key] = value;
  }
  return tokens;
}

export interface ProgramBindingsProviderProps {
  readonly program?: PageProgram;
  readonly theme?: unknown;
  readonly tables?: CanvasAppTables;
  readonly children?: React.ReactNode;
}

/** Feeds the page program's first frame to `useElementCodeBindings`, without running any code. */
export function ProgramBindingsProvider({ program, theme, tables, children }: ProgramBindingsProviderProps): React.JSX.Element {
  // Keyed by content, so an equal but new theme object does not recompute the bindings.
  const themeKey = JSON.stringify(readThemeTokens(theme));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- themeKey stands for the theme's contents
  const tokens = useMemo(() => readThemeTokens(theme), [themeKey]);
  const programBindings = useProgramBindings(program, tokens, tables);
  const [store] = useState(() => createBindingsStore(programBindings));
  useEffect(() => {
    store.setInitial(programBindings);
  }, [store, programBindings]);
  return <CodeBindingsStoreContext.Provider value={store}>{children}</CodeBindingsStoreContext.Provider>;
}
