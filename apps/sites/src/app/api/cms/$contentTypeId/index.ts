import { createFileRoute } from "@tanstack/react-router";
import {
  fetchPreviewCmsList,
  fetchProjectCmsList,
  fetchPublicCmsList,
  serveCmsReadRequest,
} from "@/server/go-api";
import type { CollectionRouteContext } from "@/server/collection-route";

function parseSortBy(
  raw: string | null,
): "title" | "createdAt" | "updatedAt" | undefined {
  switch (raw) {
    case "title":
    case "createdAt":
    case "updatedAt":
      return raw;
    default:
      return undefined;
  }
}

function parseSortOrder(raw: string | null): "asc" | "desc" | undefined {
  switch (raw) {
    case "asc":
    case "desc":
      return raw;
    default:
      return undefined;
  }
}

/** Also served at /api/data/<collection>/; a collection is named by its id or its slug. */
export const cmsListHandlers = {
  GET: async ({ params, request }: CollectionRouteContext) => {
    const contentTypeId = params.contentTypeId?.trim();
    if (!contentTypeId) {
      return Response.json(
        { error: "A collection id or slug is required" },
        { status: 400 },
      );
    }

    const url = new URL(request.url);
    const rawLimit = Number(url.searchParams.get("limit"));
    const limit =
      Number.isInteger(rawLimit) && rawLimit > 0
        ? Math.min(rawLimit, 100)
        : undefined;
    const sortBy = parseSortBy(url.searchParams.get("sortBy"));
    const sortOrder = parseSortOrder(url.searchParams.get("sortOrder"));
    const projectId = url.searchParams.get("projectId")?.trim() ?? "";

    return serveCmsReadRequest({
      request,
      projectId,
      errorLabel: "fetch CMS content",
      fetchDraft: (previewToken) =>
        fetchPreviewCmsList(projectId, contentTypeId, previewToken, {
          limit,
          sortBy,
          sortOrder,
        }),
      fetchScoped: (headers) =>
        fetchProjectCmsList(
          projectId,
          contentTypeId,
          { limit, sortBy, sortOrder },
          headers,
        ),
      fetchPublic: () =>
        fetchPublicCmsList(contentTypeId, { limit, sortBy, sortOrder }),
    });
  },
};

export const Route = createFileRoute("/api/cms/$contentTypeId/")({
  server: { handlers: cmsListHandlers },
});
