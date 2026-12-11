import { useCallback, useMemo, useState } from "react";
import { useSiteNavigationOptional } from "../elements/context/SiteNavigationContext";
import { createAppDataClient, type TableResult, type TableRow } from "./appData";

export interface ActionHandle {
  /** Runs the server action with the given JSON payload. Never throws; check `result.ok`. */
  readonly run: (payload: Readonly<Record<string, unknown>>) => Promise<TableResult<TableRow>>;
  readonly loading: boolean;
  readonly error: string | null;
  readonly data: TableRow | null;
}

const INERT_ERROR: { readonly ok: false; readonly error: string } = Object.freeze({
  ok: false,
  error: "Server actions are only available on a published site.",
});

/**
 * Invokes a server-side app-data action (for example `useAction("place-order")`).
 * Runs through the site's `/api/app-data/actions/:action` route so visitor identity is attached
 * and business rules (pricing, stock locking, payments) execute atomically on the server.
 */
export function useAction(action: unknown): ActionHandle {
  const projectId = useSiteNavigationOptional()?.projectId ?? "";
  const name = typeof action === "string" ? action.trim() : "";
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<TableRow | null>(null);

  const client = useMemo(
    () => (projectId !== "" ? createAppDataClient({ projectId }) : null),
    [projectId],
  );

  const run = useCallback(
    async (payload: Readonly<Record<string, unknown>>): Promise<TableResult<TableRow>> => {
      if (!client || name === "" || typeof window === "undefined") {
        setError(INERT_ERROR.error);
        return INERT_ERROR;
      }
      setLoading(true);
      setError(null);
      const res = await client.action(name, payload);
      setLoading(false);
      if (res.ok) {
        setData(res.value);
      } else {
        setError(res.error);
      }
      return res;
    },
    [client, name],
  );

  return useMemo(() => ({ run, loading, error, data }), [run, loading, error, data]);
}
