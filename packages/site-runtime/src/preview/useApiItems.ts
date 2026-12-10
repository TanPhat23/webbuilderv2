import { useEffect, useState } from "react";

export function extractItemsAtPath(
  payload: unknown,
  path?: string,
): Record<string, unknown>[] {
  let cur: unknown = payload;
  if (path && path.trim().length > 0) {
    for (const part of path.trim().split(".")) {
      if (
        cur !== null &&
        typeof cur === "object" &&
        !Array.isArray(cur) &&
        part in (cur as Record<string, unknown>)
      ) {
        cur = (cur as Record<string, unknown>)[part];
      } else {
        return [];
      }
    }
  } else if (cur !== null && typeof cur === "object" && !Array.isArray(cur)) {
    const obj = cur as Record<string, unknown>;
    if (Array.isArray(obj.items)) cur = obj.items;
    else if (Array.isArray(obj.data)) cur = obj.data;
    else if (Array.isArray(obj.results)) cur = obj.results;
  }

  if (!Array.isArray(cur)) {
    return [];
  }
  return cur.filter(
    (entry): entry is Record<string, unknown> =>
      entry !== null && typeof entry === "object" && !Array.isArray(entry),
  );
}

export interface ApiDataSourceResult {
  readonly items: Record<string, unknown>[];
  readonly loading: boolean;
  readonly error: string | null;
}

export function useApiDataSource(options: {
  readonly enabled: boolean;
  readonly url?: string;
  readonly dataPath?: string;
  readonly limit?: number;
}): ApiDataSourceResult {
  const { enabled, url, dataPath, limit } = options;
  const [items, setItems] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = url?.trim() ?? "";
    if (!enabled || !trimmed) {
      setItems([]);
      setLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetch(trimmed, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json: unknown = await res.json();
        const extracted = extractItemsAtPath(json, dataPath);
        setItems(
          typeof limit === "number" && limit > 0
            ? extracted.slice(0, limit)
            : extracted,
        );
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setItems([]);
        setError(err instanceof Error ? err.message : "Failed to fetch API");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [enabled, url, dataPath, limit]);

  return { items, loading, error };
}
