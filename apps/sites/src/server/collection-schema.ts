import {
  coerceRecord,
  readCollectionSchema,
  type CollectionSchema,
} from "@webbuilder/site-runtime/preview/collectionSchema";
import { fetchPreviewCollectionSchema, fetchProjectCollectionSchema } from "./go-api";

const TTL_MS = 30_000;
const MAX_ENTRIES = 500;
const cache = new Map<string, { readonly at: number; readonly schema: Promise<CollectionSchema | null> }>();

/** Schemas change rarely and every list and item read needs one: keep each briefly. */
function cached(key: string, load: () => Promise<unknown>): Promise<CollectionSchema | null> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.schema;
  const schema = load().then(readCollectionSchema, () => null);
  cache.set(key, { at: Date.now(), schema });
  if (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next();
    if (!oldest.done) cache.delete(oldest.value);
  }
  return schema;
}

/** A published collection's schema, or null when it has none visitors may see. */
export function projectSchema(projectId: string, collection: string): Promise<CollectionSchema | null> {
  return cached(`live:${projectId}:${collection}`, () => fetchProjectCollectionSchema(projectId, collection));
}

/** A collection's schema in Preview. */
export function draftSchema(projectId: string, collection: string, previewToken: string): Promise<CollectionSchema | null> {
  return cached(`draft:${projectId}:${collection}`, () => fetchPreviewCollectionSchema(projectId, collection, previewToken));
}

export async function coerceWith<T extends Record<string, unknown>>(
  schema: Promise<CollectionSchema | null>,
  records: Promise<T[]>,
): Promise<T[]> {
  const [resolved, items] = await Promise.all([schema, records]);
  return items.map((item) => coerceRecord(item, resolved));
}

export async function coerceOneWith<T extends Record<string, unknown>>(
  schema: Promise<CollectionSchema | null>,
  record: Promise<T>,
): Promise<T> {
  const [resolved, item] = await Promise.all([schema, record]);
  return coerceRecord(item, resolved);
}
