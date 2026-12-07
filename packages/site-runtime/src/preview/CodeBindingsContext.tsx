import React, { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { CompiledBindingsHook, RuntimeBindingsMap, RuntimeElementBindings } from "./codeRuntime";

const EMPTY_BINDINGS: RuntimeBindingsMap = {};

interface BindingsStore {
  get(): RuntimeBindingsMap;
  set(next: RuntimeBindingsMap): void;
  subscribe(listener: () => void): () => void;
}

function createBindingsStore(): BindingsStore {
  let current = EMPTY_BINDINGS;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set(next) {
      if (next === current) return;
      current = next;
      for (const listener of listeners) listener();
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

/** The live code bindings for one element; undefined during SSR, before the runtime loads, or without page code. */
export function useElementCodeBindings(elementId: string): RuntimeElementBindings | undefined {
  const store = useContext(CodeBindingsContext);
  return useSyncExternalStore(
    store ? store.subscribe : noSubscription,
    () => store?.get()[elementId],
    () => undefined,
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
  useEffect(() => () => store.set(EMPTY_BINDINGS), [store]);
  return null;
}

export interface CodeBindingsProviderProps {
  readonly pageId: string;
  readonly compiledJs?: string;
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
  theme,
  isPreview,
  children,
  props,
  mapId,
}: CodeBindingsProviderProps): React.JSX.Element {
  const store = useMemo(() => createBindingsStore(), []);
  // Keyed by content, so an equal but new theme object does not reload the code or clear its bindings.
  const themeKey = JSON.stringify(readThemeTokens(theme));
  const [stableTheme, setStableTheme] = useState(() => ({ key: themeKey, tokens: readThemeTokens(theme) }));
  let themeTokens = stableTheme.tokens;
  if (stableTheme.key !== themeKey) {
    const next = { key: themeKey, tokens: readThemeTokens(theme) };
    setStableTheme(next);
    themeTokens = next.tokens;
  }
  const code = compiledJs?.trim() ? compiledJs : "";
  const runKey = `${pageId}:${code}`;
  const [loaded, setLoaded] = useState<LoadedHook | null>(null);
  const [failure, setFailure] = useState<RuntimeFailure | null>(null);

  const report = useMemo(
    () => (key: string, error: unknown): void => {
      store.set(EMPTY_BINDINGS);
      if (isPreview) setFailure({ key, message: errorMessage(error) });
      else console.error("[code-runtime] page code failed; showing the static page.", error);
    },
    [isPreview, store],
  );

  useEffect(() => {
    store.set(EMPTY_BINDINGS);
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
