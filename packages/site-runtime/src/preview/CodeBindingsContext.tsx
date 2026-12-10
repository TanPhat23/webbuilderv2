import React, { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { CompiledBindingsHook } from "./codeRuntime";
import type { RuntimeBindingsMap, RuntimeElementBindings } from "./elementBindings";
import type { PageProgram } from "../program/types";
import { evaluatePageProgram } from "../program/pageProgram";
import { useCollectionCache } from "./collectionCache";
import { collectionQueryKey } from "./collectionQuery";

const EMPTY_BINDINGS: RuntimeBindingsMap = {};

interface BindingsStore {
  get(): RuntimeBindingsMap;
  /** What the page shows before its code runs: the program's first frame, or nothing. */
  initial(): RuntimeBindingsMap;
  set(next: RuntimeBindingsMap): void;
  /** Back to the initial bindings, e.g. when the code changes or fails. */
  reset(): void;
  setInitial(next: RuntimeBindingsMap): void;
  subscribe(listener: () => void): () => void;
}

function createBindingsStore(initial: RuntimeBindingsMap): BindingsStore {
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

const CodeBindingsContext = createContext<BindingsStore | null>(null);

const noSubscription = (): (() => void) => () => {};

/**
 * One element's code bindings: the page program's first frame on the server and until the code
 * loads, then the live ones; undefined without page code or when the program cannot compute them.
 */
export function useElementCodeBindings(elementId: string): RuntimeElementBindings | undefined {
  const store = useContext(CodeBindingsContext);
  return useSyncExternalStore(
    store ? store.subscribe : noSubscription,
    () => store?.get()[elementId],
    () => store?.initial()[elementId],
  );
}

/** The bindings a page program computes with the collection items this page has loaded. */
function useProgramBindings(program: PageProgram | undefined, theme: Readonly<Record<string, unknown>>): RuntimeBindingsMap {
  const cache = useCollectionCache();
  // Recomputed as the page's collections load.
  const version = useSyncExternalStore(cache.subscribe, cache.getVersion, cache.getVersion);
  return useMemo(
    () =>
      program
        ? evaluatePageProgram(program, {
            collection: (query) => cache.read(collectionQueryKey(query))?.data ?? [],
            theme,
          })
        : EMPTY_BINDINGS,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- version stands for the cache's contents
    [program, cache, theme, version],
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

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface BoundaryProps {
  readonly onError: (error: unknown) => void;
  readonly children: React.ReactNode;
}

interface BoundaryState {
  readonly failed: boolean;
}

/** Contains a failure of the page code; the static page keeps rendering beside it. */
export class CodeRuntimeErrorBoundary extends React.Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    this.props.onError(error);
  }

  override render(): React.ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

const bannerStyle: React.CSSProperties = {
  position: "fixed",
  right: 16,
  bottom: 16,
  zIndex: 2147483000,
  maxWidth: 360,
  display: "flex",
  gap: 8,
  alignItems: "flex-start",
  padding: "8px 12px",
  borderRadius: 6,
  border: "1px solid #fca5a5",
  background: "#fef2f2",
  color: "#991b1b",
  font: "12px/1.4 ui-sans-serif, system-ui, sans-serif",
  boxShadow: "0 4px 12px rgba(0,0,0,0.12)",
};

const dismissStyle: React.CSSProperties = {
  border: 0,
  background: "transparent",
  color: "inherit",
  cursor: "pointer",
  font: "inherit",
  padding: 0,
};

function CodeRuntimeErrorBanner({ message, onDismiss }: {
  readonly message: string;
  readonly onDismiss: () => void;
}): React.JSX.Element {
  return (
    <div role="alert" data-code-runtime-error="" style={bannerStyle}>
      <p style={{ margin: 0, flex: 1 }}>
        <strong>Page code error: </strong>
        {message}
      </p>
      <button type="button" aria-label="Dismiss page code error" style={dismissStyle} onClick={onDismiss}>
        ×
      </button>
    </div>
  );
}

function remapBindings(bindings: RuntimeBindingsMap, mapId: (id: string) => string): RuntimeBindingsMap {
  const out: Record<string, RuntimeElementBindings> = {};
  for (const [id, entry] of Object.entries(bindings)) out[mapId(id)] = entry;
  return out;
}

function CodeBindingsRunner({ run, store, props, mapId }: {
  readonly run: CompiledBindingsHook;
  readonly store: BindingsStore;
  readonly props?: Readonly<Record<string, unknown>>;
  readonly mapId?: (id: string) => string;
}): null {
  const produced = run(props);
  const bindings = mapId ? remapBindings(produced, mapId) : produced;
  useEffect(() => {
    store.set(bindings);
  });
  useEffect(() => () => store.reset(), [store]);
  return null;
}

export interface CodeBindingsProviderProps {
  readonly pageId: string;
  readonly compiledJs?: string;
  /** The code's first frame as data, rendered on the server and until the code loads. */
  readonly program?: PageProgram;
  readonly theme?: unknown;
  readonly isPreview: boolean;
  readonly children?: React.ReactNode;
  /** Passed to the compiled hook; a component instance's prop values. */
  readonly props?: Readonly<Record<string, unknown>>;
  /** Rewrites the ids the code binds, e.g. a master's node ids to an instance's copies. */
  readonly mapId?: (id: string) => string;
}

interface LoadedHook {
  readonly key: string;
  readonly run: CompiledBindingsHook;
}

interface RuntimeFailure {
  readonly key: string;
  readonly message: string;
}

/**
 * Runs the page's compiled code on the client and feeds its bindings to
 * PreviewElementLoader. The page tree renders the same on the server and on
 * the first client render; the runner is a sibling, so it never remounts it.
 */
export function CodeBindingsProvider({
  pageId,
  compiledJs,
  program,
  theme,
  isPreview,
  children,
  props,
  mapId,
}: CodeBindingsProviderProps): React.JSX.Element {
  // Keyed by content, so an equal but new theme object does not reload the code or clear its bindings.
  const themeKey = JSON.stringify(readThemeTokens(theme));
  const [stableTheme, setStableTheme] = useState(() => ({ key: themeKey, tokens: readThemeTokens(theme) }));
  let themeTokens = stableTheme.tokens;
  if (stableTheme.key !== themeKey) {
    const next = { key: themeKey, tokens: readThemeTokens(theme) };
    setStableTheme(next);
    themeTokens = next.tokens;
  }
  const programBindings = useProgramBindings(program, themeTokens);
  const [store] = useState(() => createBindingsStore(programBindings));
  useEffect(() => {
    store.setInitial(programBindings);
  }, [store, programBindings]);
  const code = compiledJs?.trim() ? compiledJs : "";
  const runKey = `${pageId}:${code}`;
  const [loaded, setLoaded] = useState<LoadedHook | null>(null);
  const [failure, setFailure] = useState<RuntimeFailure | null>(null);

  const report = useMemo(
    () => (key: string, error: unknown): void => {
      store.reset();
      if (isPreview) setFailure({ key, message: errorMessage(error) });
      else console.error("[code-runtime] page code failed; showing the static page.", error);
    },
    [isPreview, store],
  );

  useEffect(() => {
    store.reset();
    if (!code) return;
    let cancelled = false;
    import("./codeRuntime").then(
      (runtime) => {
        if (cancelled) return;
        try {
          const run = runtime.loadCompiledBindingsHook(code, themeTokens);
          if (run) setLoaded({ key: runKey, run });
        } catch (error) {
          report(runKey, error);
        }
      },
      (error: unknown) => {
        if (!cancelled) report(runKey, error);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [code, runKey, report, store, themeTokens]);

  return (
    <CodeBindingsContext.Provider value={store}>
      {children}
      {loaded && loaded.key === runKey ? (
        <CodeRuntimeErrorBoundary key={runKey} onError={(error) => report(runKey, error)}>
          <CodeBindingsRunner run={loaded.run} store={store} props={props} mapId={mapId} />
        </CodeRuntimeErrorBoundary>
      ) : null}
      {failure && failure.key === runKey ? (
        <CodeRuntimeErrorBanner message={failure.message} onDismiss={() => setFailure(null)} />
      ) : null}
    </CodeBindingsContext.Provider>
  );
}
