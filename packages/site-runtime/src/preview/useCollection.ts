import { useCollectionQuery } from "./collectionCache";
import { normalizeCollectionQuery } from "./collectionQuery";

export interface CollectionOptions {
  /** Field values the items must match; an array matches any of its values, an empty value is ignored. */
  readonly where?: Readonly<Record<string, unknown>>;
  /** Text some field of the item must contain. */
  readonly search?: string;
  readonly sortBy?: "title" | "createdAt" | "updatedAt";
  readonly sortOrder?: "asc" | "desc";
  readonly limit?: number;
  readonly offset?: number;
}

/**
 * The items of a collection, for page code:
 * `const products = useCollection("<collection id or slug>", { where: { brand }, search: query, limit: 12 })`.
 * The site filters them (ignoring case and accents) and loads them with the page when it can;
 * otherwise the list is empty until they arrive.
 */
export function useCollection(collection: unknown, options?: CollectionOptions): readonly Readonly<Record<string, unknown>>[] {
  return useCollectionQuery(normalizeCollectionQuery(collection, options)).data;
}
