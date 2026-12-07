import { filterCmsItems } from "./cmsFilter";
import { readRepeat } from "../elements/lib/repeat";

/** The most items one request returns. */
export const MAX_QUERY_LIMIT = 100;
/** The most items a filtering query scans on the server. */
export const MAX_QUERY_SCAN = 1000;

export type CollectionSortField = "title" | "createdAt" | "updatedAt";
type FilterValue = string | number | boolean;

/**
 * One read of a collection, the same for page code (useCollection), list elements and the
 * server: which collection (id or slug), which items (where/search), in which order, which page.
 */
export interface CollectionQuery {
  readonly collection: string;
  readonly where?: Readonly<Record<string, FilterValue | readonly FilterValue[]>>;
  readonly search?: string;
  readonly sortBy: CollectionSortField;
  readonly sortOrder: "asc" | "desc";
  readonly limit: number;
  readonly offset: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isFilterValue = (value: unknown): value is FilterValue =>
  (typeof value === "string" && value.trim() !== "") || typeof value === "number" || typeof value === "boolean";

/** Field filters with empty values dropped and keys sorted, so equal filters compare equal. */
function readWhere(value: unknown): CollectionQuery["where"] {
  if (!isRecord(value)) return undefined;
  const out: Record<string, FilterValue | readonly FilterValue[]> = {};
  for (const key of Object.keys(value).sort()) {
    const raw = value[key];
    if (Array.isArray(raw)) {
      const values = raw.filter(isFilterValue);
      if (values.length > 0) out[key] = values;
    } else if (isFilterValue(raw)) {
      out[key] = raw;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function readCount(value: unknown, fallback: number, max: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? Math.min(n, max) : fallback;
}

/**
 * A query from page code or element settings, or null without a collection. Unknown options are
 * ignored; limit defaults to and is capped at ${MAX_QUERY_LIMIT}.
 */
export function normalizeCollectionQuery(
  collection: unknown,
  options?: unknown,
  defaultLimit: number = MAX_QUERY_LIMIT,
): CollectionQuery | null {
  if (typeof collection !== "string" || collection.trim() === "") return null;
  const o = isRecord(options) ? options : {};
  const where = readWhere(o.where);
  const search = typeof o.search === "string" && o.search.trim() !== "" ? o.search.trim() : undefined;
  const sortBy = o.sortBy === "title" || o.sortBy === "updatedAt" ? o.sortBy : "createdAt";
  const limit = readCount(o.limit, defaultLimit, MAX_QUERY_LIMIT) || defaultLimit;
  return {
    collection: collection.trim(),
    ...(where ? { where } : {}),
    ...(search ? { search } : {}),
    sortBy,
    sortOrder: o.sortOrder === "asc" ? "asc" : "desc",
    limit,
    offset: readCount(o.offset, 0, MAX_QUERY_SCAN),
  };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * The query a Collection List or Grid element makes from its settings and the where/search its
 * page code binds; null for a list that renders a .map() or has no collection.
 */
export function listElementQuery(
  element: { readonly type: string; readonly settings?: unknown },
  boundWhere?: unknown,
  boundSearch?: unknown,
): CollectionQuery | null {
  const settings = isPlainRecord(element.settings) ? element.settings : {};
  if (readRepeat(settings)) return null;
  const where: Record<string, unknown> = {};
  for (const source of [settings.filterBy, settings.where, boundWhere]) {
    if (isPlainRecord(source)) Object.assign(where, source);
  }
  const fallbackLimit = element.type === "CMSContentGrid" ? 6 : 10;
  const limit = settings.limit ?? fallbackLimit;
  return normalizeCollectionQuery(
    settings.contentTypeId,
    {
      where,
      search: typeof boundSearch === "string" ? boundSearch : settings.search,
      sortBy: settings.sortBy,
      sortOrder: settings.sortOrder,
      limit,
    },
    Number(limit) || 10,
  );
}

/** Element types that list a collection's items. */
export const COLLECTION_LIST_TYPES: ReadonlySet<string> = new Set(["CMSContentList", "CMSContentGrid"]);

/** Equal queries give equal keys. */
export function collectionQueryKey(query: CollectionQuery): string {
  return JSON.stringify([
    query.collection, query.where ?? null, query.search ?? null, query.sortBy, query.sortOrder, query.limit, query.offset,
  ]);
}

export function isFilteringQuery(query: CollectionQuery): boolean {
  return query.where !== undefined || query.search !== undefined;
}

/** The site URL that answers a query, for the browser. */
export function collectionQueryUrl(query: CollectionQuery, projectId?: string): string {
  const params = new URLSearchParams();
  params.set("limit", String(query.limit));
  if (query.offset > 0) params.set("offset", String(query.offset));
  params.set("sortBy", query.sortBy);
  params.set("sortOrder", query.sortOrder);
  if (query.where) params.set("where", JSON.stringify(query.where));
  if (query.search) params.set("search", query.search);
  if (projectId) params.set("projectId", projectId);
  return `/api/data/${encodeURIComponent(query.collection)}?${params.toString()}`;
}

/** A query from a request's URL parameters, on the server. */
export function readCollectionQueryParams(collection: string, params: URLSearchParams): CollectionQuery | null {
  let where: unknown;
  const rawWhere = params.get("where");
  if (rawWhere) {
    try {
      where = JSON.parse(rawWhere);
    } catch {
      where = undefined;
    }
  }
  return normalizeCollectionQuery(collection, {
    where,
    search: params.get("search") ?? undefined,
    sortBy: params.get("sortBy") ?? undefined,
    sortOrder: params.get("sortOrder") ?? undefined,
    limit: params.get("limit") ?? undefined,
    offset: params.get("offset") ?? undefined,
  }, 10);
}

/** One page of a collection's items in the query's order, from the API. */
export type CollectionPageFetcher = (limit: number, offset: number) => Promise<readonly Record<string, unknown>[]>;

/**
 * Runs a query against an API that sorts and pages but cannot filter: a filtering query scans up
 * to ${MAX_QUERY_SCAN} items and filters them (ignoring case and accents); others read one page.
 */
export async function runCollectionQuery(
  query: CollectionQuery,
  fetchPage: CollectionPageFetcher,
): Promise<Record<string, unknown>[]> {
  if (!isFilteringQuery(query)) return [...(await fetchPage(query.limit, query.offset))];
  const scanned: Record<string, unknown>[] = [];
  const seen = new Set<unknown>();
  for (let offset = 0; offset < MAX_QUERY_SCAN; offset += MAX_QUERY_LIMIT) {
    const page = await fetchPage(MAX_QUERY_LIMIT, offset);
    // An API that ignores offset sends the same page again: stop rather than repeat items.
    const fresh = page.filter((item) => item.id === undefined || !seen.has(item.id));
    for (const item of fresh) if (item.id !== undefined) seen.add(item.id);
    scanned.push(...fresh);
    if (page.length < MAX_QUERY_LIMIT || fresh.length === 0) break;
  }
  return filterCmsItems(scanned, query.where, query.search).slice(query.offset, query.offset + query.limit);
}
