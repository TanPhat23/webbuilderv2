import { createFileRoute } from "@tanstack/react-router";
import { readCollectionQueryParams } from "@webbuilder/site-runtime/preview/collectionQuery";
import { serveCmsReadRequest } from "@/server/go-api";
import { runDraftQuery, runProjectQuery, runPublicQuery } from "@/server/collection-query";
import type { CollectionRouteContext } from "@/server/collection-route";

/**
 * Also served at /api/data/<collection>/; a collection is named by its id or its slug (the slug
 * needs projectId). Takes limit, offset, sortBy, sortOrder, where (JSON of field: value or
 * [values]) and search, and filters ignoring case and accents.
 */
export const cmsListHandlers = {
  GET: async ({ params, request }: CollectionRouteContext) => {
    const url = new URL(request.url);
    const query = readCollectionQueryParams(params.contentTypeId ?? "", url.searchParams);
    if (!query) {
      return Response.json(
        { error: "A collection id or slug is required" },
        { status: 400 },
      );
    }
    const projectId = url.searchParams.get("projectId")?.trim() ?? "";

    return serveCmsReadRequest({
      request,
      projectId,
      errorLabel: "fetch CMS content",
      fetchDraft: (previewToken) => runDraftQuery(projectId, query, previewToken),
      fetchScoped: (headers) => runProjectQuery(projectId, query, headers),
      fetchPublic: () => runPublicQuery(query),
    });
  },
};

export const Route = createFileRoute("/api/cms/$contentTypeId/")({
  server: { handlers: cmsListHandlers },
});
