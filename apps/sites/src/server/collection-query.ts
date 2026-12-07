import {
  runCollectionQuery,
  type CollectionQuery,
} from "@webbuilder/site-runtime/preview/collectionQuery";
import { prefetchCollections } from "@webbuilder/site-runtime/preview/prefetchCollections";
import { readPersistedCodePreamble } from "@webbuilder/site-runtime/preview/codeRuntimeContract";
import type { LoadedSitePageData } from "@webbuilder/site-runtime/data";
import {
  fetchPreviewCmsList,
  fetchProjectCmsList,
  fetchPublicCmsList,
} from "./go-api";
import { coerceWith, draftSchema, projectSchema } from "./collection-schema";

type Records = Record<string, unknown>[];

/** A query over a project's drafts, for Preview. */
export function runDraftQuery(projectId: string, query: CollectionQuery, previewToken: string): Promise<Records> {
  const schema = draftSchema(projectId, query.collection, previewToken);
  return runCollectionQuery(query, (limit, offset) =>
    coerceWith(schema, fetchPreviewCmsList(projectId, query.collection, previewToken, {
      limit, offset, sortBy: query.sortBy, sortOrder: query.sortOrder,
    })),
  );
}

/** A query over a project's published items, as the visitor whose headers these are. */
export function runProjectQuery(
  projectId: string,
  query: CollectionQuery,
  visitorHeaders: Readonly<Record<string, string>> = {},
): Promise<Records> {
  const schema = projectSchema(projectId, query.collection);
  return runCollectionQuery(query, (limit, offset) =>
    coerceWith(schema, fetchProjectCmsList(projectId, query.collection, {
      limit, offset, sortBy: query.sortBy, sortOrder: query.sortOrder,
    }, visitorHeaders)),
  );
}

/** A query by collection id alone (no project): the public list has no offset, so pages are cut here. */
export function runPublicQuery(query: CollectionQuery): Promise<Records> {
  return runCollectionQuery(query, async (limit, offset) => {
    const items = await fetchPublicCmsList(query.collection, {
      limit: Math.min(limit + offset, 100), sortBy: query.sortBy, sortOrder: query.sortOrder,
    });
    return items.slice(offset, offset + limit);
  });
}

/** The page with the collection items it shows on first render, loaded with `run`. */
export async function withPrefetchedCollections(
  data: LoadedSitePageData,
  run: (query: CollectionQuery) => Promise<Records>,
): Promise<LoadedSitePageData> {
  const collections = await prefetchCollections(
    {
      program: readPersistedCodePreamble(data.page.codePreamble)?.program,
      elements: data.elements,
      theme: data.project.styles,
    },
    run,
  );
  return Object.keys(collections).length > 0 ? { ...data, collections } : data;
}
