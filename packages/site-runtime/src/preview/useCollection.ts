import { useMemo } from "react";
import { useSiteNavigationOptional } from "../elements/context/SiteNavigationContext";
import { useCMSItemList } from "./useCMSFetch";
import { filterCmsItems, hasCmsFilter } from "./cmsFilter";

/** The most items the CMS API returns at once. */
const MAX_FETCH = 100;
const SORT_FIELDS: ReadonlySet<string> = new Set(["title", "createdAt", "updatedAt"]);
const NO_RECORDS: readonly Record<string, unknown>[] = [];

export interface CollectionQuery {
  /** Field values the records must match; an array matches any of its values, an empty value is ignored. */
  readonly where?: Readonly<Record<string, unknown>>;
  /** Text some field of the record must contain. */
  readonly search?: string;
  readonly sortBy?: string;
  readonly sortOrder?: "asc" | "desc";
  readonly limit?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The records of a CMS collection, for page code:
 * `const products = useCollection("<collection id or slug>", { where: { brand }, search: query, limit: 12 })`.
 * Empty until they load. Matching ignores case and accents. A slug is resolved within the site's project.
 */
export function useCollection(collectionId: unknown, query?: CollectionQuery): readonly Record<string, unknown>[] {
  const siteNav = useSiteNavigationOptional();
  const options = isRecord(query) ? query : {};
  const where = isRecord(options.where) ? options.where : {};
  const search = typeof options.search === "string" ? options.search : undefined;
  const rawLimit = Number(options.limit);
  const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, MAX_FETCH) : MAX_FETCH;
  const sortBy = typeof options.sortBy === "string" && SORT_FIELDS.has(options.sortBy) ? options.sortBy : "createdAt";
  const sortOrder = options.sortOrder === "asc" ? "asc" : "desc";
  const filtering = hasCmsFilter(where, search);
  const { data } = useCMSItemList({
    contentTypeId: typeof collectionId === "string" && collectionId.trim() ? collectionId.trim() : undefined,
    limit: filtering ? MAX_FETCH : limit,
    sortBy,
    sortOrder,
    projectId: siteNav?.projectId,
  });
  const whereKey = JSON.stringify(where);
  return useMemo(() => {
    if (data.length === 0) return NO_RECORDS;
    const records = data.filter(isRecord);
    return (filtering ? filterCmsItems(records, where, search) : records).slice(0, limit);
    // where is compared by its JSON, so a new but equal object each render does not refilter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, whereKey, search, limit, filtering]);
}
