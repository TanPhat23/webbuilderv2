import React, { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { useSiteNavigationOptional } from "../elements/context/SiteNavigationContext";
import { collectionQueryKey, collectionQueryUrl, type CollectionQuery } from "./collectionQuery";

type Records = readonly Readonly<Record<string, unknown>>[];

export interface CollectionResult {
  readonly data: Records;
  readonly loading: boolean;
  readonly error: string | null;
}

/** Items the server already loaded for a page, by query key. */
export type CollectionSeed = Readonly<Record<string, Records>>;

const NO_RECORDS: Records = Object.freeze([]);
const LOADING: CollectionResult = Object.freeze({ data: NO_RECORDS, loading: true, error: null });
const IDLE: CollectionResult = Object.freeze({ data: NO_RECORDS, loading: false, error: null });

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Collection reads shared by every list on a page: one request per query, kept until reload. */
export class CollectionCache {
  private readonly entries = new Map<string, CollectionResult>();
  private readonly pending = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private version = 0;

  constructor(seed?: CollectionSeed) {
    this.prime(seed);
  }

  /** Changes whenever an entry does, for readers that derive values from several entries. */
  readonly getVersion = (): number => this.version;

  /**
   * Adds items loaded elsewhere (the server, the editor); queries already loaded or loading here
   * keep theirs. Does not notify, so it can run while rendering; call notify() after.
   */
  prime(seed: CollectionSeed | undefined): void {
    for (const [key, data] of Object.entries(seed ?? {})) {
      if (!this.entries.has(key) && Array.isArray(data)) {
        this.entries.set(key, { data, loading: false, error: null });
        this.version++;
      }
    }
  }

  notify(): void {
    for (const listener of this.listeners) listener();
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  read(key: string): CollectionResult | undefined {
    return this.entries.get(key);
  }

  private set(key: string, result: CollectionResult): void {
    this.entries.set(key, result);
    this.version++;
    this.notify();
  }

  /** Starts loading a query unless it is loaded or loading. Browser only. */
  load(key: string, url: string): void {
    if (this.entries.has(key) || this.pending.has(key)) return;
    this.pending.add(key);
    this.set(key, LOADING);
    void fetch(url)
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        const body: unknown = await response.json();
        this.set(key, { data: Array.isArray(body) ? body.filter(isRecord) : NO_RECORDS, loading: false, error: null });
      })
      .catch((error: unknown) => {
        this.set(key, { data: NO_RECORDS, loading: false, error: error instanceof Error ? error.message : "An error occurred" });
      })
      .finally(() => {
        this.pending.delete(key);
      });
  }
}

const CollectionCacheContext = createContext<CollectionCache | null>(null);

/** Gives a page its own cache, seeded with what the server loaded (the same on both sides). */
export function CollectionCacheProvider({ seed, children }: {
  readonly seed?: CollectionSeed;
  readonly children?: React.ReactNode;
}): React.JSX.Element {
  const [cache] = useState(() => new CollectionCache(seed));
  // A page navigated to in the app brings its own seed: added while rendering so this render
  // reads it, and announced after, for readers that already rendered.
  cache.prime(seed);
  useEffect(() => {
    cache.notify();
  }, [cache, seed]);
  return <CollectionCacheContext.Provider value={cache}>{children}</CollectionCacheContext.Provider>;
}

let browserCache: CollectionCache | null = null;
const serverCache = new CollectionCache();

/** Without a provider: one cache for the browser tab; on the server, an empty one that never loads. */
function fallbackCache(): CollectionCache {
  if (typeof window === "undefined") return serverCache;
  browserCache ??= new CollectionCache();
  return browserCache;
}

/** The page's collection cache. */
export function useCollectionCache(): CollectionCache {
  return useContext(CollectionCacheContext) ?? fallbackCache();
}

/** The items of a collection query, loading them on first use; empty and idle for a null query. */
export function useCollectionQuery(query: CollectionQuery | null): CollectionResult {
  const cache = useCollectionCache();
  const projectId = useSiteNavigationOptional()?.projectId;
  const key = query ? collectionQueryKey(query) : null;
  const url = query ? collectionQueryUrl(query, projectId) : null;
  const result = useSyncExternalStore(
    cache.subscribe,
    () => (key ? cache.read(key) : undefined),
    () => (key ? cache.read(key) : undefined),
  );
  useEffect(() => {
    if (key && url) cache.load(key, url);
  }, [cache, key, url]);
  if (!key) return IDLE;
  return result ?? LOADING;
}
