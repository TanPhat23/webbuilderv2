import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { useSiteNavigationOptional } from "../elements/context/SiteNavigationContext";
import {
  TABLE_LOADING,
  TableStore,
  createAppDataClient,
  type TableOptions,
  type TableResult,
  type TableRow,
} from "./appData";

export interface TableHandle {
  /** The rows read so far; empty until they arrive. */
  readonly rows: readonly TableRow[];
  /** How many rows match, ignoring `limit`; null until known. */
  readonly total: number | null;
  readonly loading: boolean;
  readonly error: string | null;
  /** Adds a row. Lists of this table on the page update by themselves. Never throws. */
  insert(values: Readonly<Record<string, unknown>>): Promise<TableResult<TableRow>>;
  update(id: string, values: Readonly<Record<string, unknown>>): Promise<TableResult<TableRow>>;
  remove(id: string): Promise<TableResult<null>>;
  /** Reads the table again. */
  refresh(): void;
}

const stores = new Map<string, TableStore>();

/** One store per project in the browser tab, so every list of a table shares its reads. */
function storeFor(projectId: string): TableStore {
  let store = stores.get(projectId);
  if (!store) {
    store = new TableStore(createAppDataClient({ projectId }));
    stores.set(projectId, store);
  }
  return store;
}

const IDLE_STORE = new TableStore(createAppDataClient({ projectId: "" }));

/**
 * A table of the site's own database, for page code:
 * `const orders = useTable("orders", { where: { status: "open" }, sort: "-created_at", limit: 20 })`.
 * Rows are empty until they load. Changes made through the handle reload every list of the table.
 * What a visitor can see or change is decided by the table's access rules, not by the page.
 */
export function useTable(table: unknown, options?: TableOptions): TableHandle {
  const projectId = useSiteNavigationOptional()?.projectId ?? "";
  const name = typeof table === "string" ? table : "";
  // Whether the table can be read depends only on what the page says, never on `window`: the
  // server and the browser's first render must agree (both loading), or hydration would mismatch.
  const active = projectId !== "" && name !== "";
  const store = active && typeof window !== "undefined" ? storeFor(projectId) : IDLE_STORE;
  const key = active ? TableStore.key(name, options) : null;
  // Options arrive as a new object every render; the key says whether they changed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableOptions = useMemo(() => options, [key]);

  const state = useSyncExternalStore(
    store.subscribe,
    () => (key ? store.read(key) : undefined),
    () => undefined,
  );
  useEffect(() => {
    if (active) store.load(name, stableOptions);
  }, [active, store, name, stableOptions]);

  const insert = useCallback((values: Readonly<Record<string, unknown>>) => store.insert(name, values), [store, name]);
  const update = useCallback((id: string, values: Readonly<Record<string, unknown>>) => store.update(name, id, values), [store, name]);
  const remove = useCallback((id: string) => store.remove(name, id), [store, name]);
  const refresh = useCallback(() => store.refresh(name), [store, name]);

  const current = !active ? { ...TABLE_LOADING, loading: false } : (state ?? TABLE_LOADING);
  return { rows: current.rows, total: current.total, loading: current.loading, error: current.error, insert, update, remove, refresh };
}
