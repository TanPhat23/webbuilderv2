import type { EditorElement } from "../types/global.type";
import type { PageProgram } from "../program/types";
import { evaluatePageProgram } from "../program/pageProgram";
import type { CollectionSeed } from "./collectionCache";
import { readThemeTokens } from "./CodeBindingsContext";
import {
  COLLECTION_LIST_TYPES,
  collectionQueryKey,
  listElementQuery,
  type CollectionQuery,
} from "./collectionQuery";

type Records = readonly Readonly<Record<string, unknown>>[];

/** The most collection queries one page load runs on the server. */
export const MAX_PREFETCH_QUERIES = 12;
const MAX_ROUNDS = 3;

export interface PrefetchInput {
  readonly program?: PageProgram;
  readonly elements: readonly EditorElement[];
  /** The project's styles, read as page code's theme tokens. */
  readonly theme?: unknown;
}

function* listElements(elements: readonly EditorElement[]): Generator<EditorElement> {
  for (const element of elements) {
    if (COLLECTION_LIST_TYPES.has(element.type)) yield element;
    if ("elements" in element && Array.isArray(element.elements)) yield* listElements(element.elements);
  }
}

/**
 * The collection items a page shows on first render, by query key, so the server can render
 * them and the browser starts with them: the queries of its list elements and of its code's
 * useCollection calls with initial state. A query can depend on another's items, so this runs
 * in rounds. Queries that fail are left out; the browser loads them itself.
 */
export async function prefetchCollections(
  input: PrefetchInput,
  run: (query: CollectionQuery) => Promise<Records>,
): Promise<CollectionSeed> {
  const seed: Record<string, Records> = {};
  const tried = new Set<string>();
  const theme = readThemeTokens(input.theme);
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const wanted = new Map<string, CollectionQuery>();
    const want = (query: CollectionQuery | null): Records => {
      if (!query) return [];
      const key = collectionQueryKey(query);
      const found = seed[key];
      if (found) return found;
      if (!tried.has(key) && tried.size + wanted.size < MAX_PREFETCH_QUERIES) wanted.set(key, query);
      return [];
    };
    const bindings = input.program ? evaluatePageProgram(input.program, { collection: want, theme }) : {};
    for (const element of listElements(input.elements)) {
      const bound = bindings[element.id];
      const props = bound && !bound.scoped ? bound.props : undefined;
      want(listElementQuery(element, props?.where, props?.search));
    }
    if (wanted.size === 0) break;
    await Promise.all(
      [...wanted].map(async ([key, query]) => {
        tried.add(key);
        try {
          seed[key] = await run(query);
        } catch {
          // Loaded by the browser instead.
        }
      }),
    );
  }
  return seed;
}
