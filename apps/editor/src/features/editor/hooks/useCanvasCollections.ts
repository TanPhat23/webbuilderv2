import { useEffect, useState } from "react";
import type { PageProgram } from "@webbuilder/site-runtime/program/types";
import type { CollectionSeed } from "@webbuilder/site-runtime/preview/collectionCache";
import { isFilteringQuery, type CollectionQuery } from "@webbuilder/site-runtime/preview/collectionQuery";
import { filterCmsItems } from "@webbuilder/site-runtime/preview/cmsFilter";
import { coerceRecord } from "@webbuilder/site-runtime/preview/collectionSchema";
import { prefetchCollections } from "@webbuilder/site-runtime/preview/prefetchCollections";
import { listPublicContent } from "@/features/cms/api/cms.api";
import { getFieldValues, useCMSContentTypes } from "@/features/cms/hooks/useCMSContent";
import { contentTypesToSchemas } from "@/features/editor/lib/code/collectionTypes";

const EMPTY_SEED: CollectionSeed = {};

/**
 * The collection items the page's code reads on first render, loaded through the editor's CMS
 * API, so the canvas shows the values the site will (counts, lists, filtered results).
 */
export function useCanvasCollections(
  projectId: string | null | undefined,
  program: PageProgram | undefined,
  theme: unknown,
): CollectionSeed {
  const { data: types } = useCMSContentTypes(projectId ?? undefined);
  const [seed, setSeed] = useState<CollectionSeed>(EMPTY_SEED);
  useEffect(() => {
    if (!program || !types) return;
    let cancelled = false;
    const schemas = contentTypesToSchemas(types);
    const run = async (query: CollectionQuery) => {
      const schema = schemas.find((s) => s.id === query.collection || (s.slug !== "" && s.slug === query.collection));
      if (!schema) return [];
      // The editor's list has no offset or filters: read the first 100 and filter and page here.
      const items = (await listPublicContent({
        data: { contentTypeId: schema.id, limit: 100, sortBy: query.sortBy, sortOrder: query.sortOrder },
      })).map((item) => coerceRecord(getFieldValues(item), schema));
      const matched = isFilteringQuery(query) ? filterCmsItems(items, query.where, query.search) : items;
      return matched.slice(query.offset, query.offset + query.limit);
    };
    // Lists on the canvas load their own items; only the code's queries are read here.
    void prefetchCollections({ program, elements: [], theme }, run).then(
      (next) => {
        if (!cancelled) setSeed(next);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [program, types, theme]);
  return seed;
}
