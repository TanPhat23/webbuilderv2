import {
  runCollectionQuery,
  type CollectionQuery,
} from "@webbuilder/site-runtime/preview/collectionQuery";
import {
  fetchPreviewCmsList,
  fetchProjectCmsList,
  fetchPublicCmsList,
} from "./go-api";

type Records = Record<string, unknown>[];

/** A query over a project's drafts, for Preview. */
export function runDraftQuery(projectId: string, query: CollectionQuery, previewToken: string): Promise<Records> {
  return runCollectionQuery(query, (limit, offset) =>
    fetchPreviewCmsList(projectId, query.collection, previewToken, {
      limit, offset, sortBy: query.sortBy, sortOrder: query.sortOrder,
    }),
  );
}

/** A query over a project's published items, as the visitor whose headers these are. */
export function runProjectQuery(
  projectId: string,
  query: CollectionQuery,
  visitorHeaders: Readonly<Record<string, string>> = {},
): Promise<Records> {
  return runCollectionQuery(query, (limit, offset) =>
    fetchProjectCmsList(projectId, query.collection, {
      limit, offset, sortBy: query.sortBy, sortOrder: query.sortOrder,
    }, visitorHeaders),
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
