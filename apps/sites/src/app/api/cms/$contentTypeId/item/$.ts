import { createFileRoute } from "@tanstack/react-router";
import { isApiError } from "@webbuilder/site-runtime/api-error";
import { verifySameOriginRequest } from "@webbuilder/site-runtime/supabase-auth";
import {
  buildCmsResponseHeaders,
  deleteProjectCmsItem,
  fetchPreviewCmsItem,
  fetchProjectCmsItem,
  fetchPublicCmsItem,
  resolveVisitorHeadersForRequest,
  SAFE_CMS_PROJECT_ID,
  serveCmsReadRequest,
} from "@/server/go-api";
import type { CollectionRouteContext } from "@/server/collection-route";
import { coerceOneWith, draftSchema, projectSchema } from "@/server/collection-schema";

function decodeSlugSplat(raw: string | undefined): string {
  if (!raw) return "";
  return raw
    .split("/")
    .filter((segment) => segment.length > 0)
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    })
    .join("/")
    .trim();
}

/** Also served at /api/data/<collection>/item/$; a collection is named by its id or its slug. */
export const cmsItemHandlers = {
  GET: async ({ params, request }: CollectionRouteContext) => {
    const contentTypeId = params.contentTypeId?.trim();
    const slug = decodeSlugSplat(params._splat);
    if (!contentTypeId || !slug) {
      return Response.json(
        { error: "A collection id or slug and an item slug are required" },
        { status: 400 },
      );
    }

    const url = new URL(request.url);
    const projectId = url.searchParams.get("projectId")?.trim() ?? "";

    return serveCmsReadRequest({
      request,
      projectId,
      errorLabel: "fetch CMS item",
      fetchDraft: (previewToken) =>
        coerceOneWith(
          draftSchema(projectId, contentTypeId, previewToken),
          fetchPreviewCmsItem(projectId, contentTypeId, slug, previewToken),
        ),
      fetchScoped: (headers) =>
        coerceOneWith(
          projectSchema(projectId, contentTypeId),
          fetchProjectCmsItem(projectId, contentTypeId, slug, headers),
        ),
      fetchPublic: () => fetchPublicCmsItem(contentTypeId, slug),
    });
  },
  DELETE: async ({ params, request }: CollectionRouteContext) => {
    if (!verifySameOriginRequest(request)) {
      return Response.json(
        { error: "Cross-site requests are not allowed" },
        { status: 403 },
      );
    }
    const contentTypeId = params.contentTypeId?.trim();
    const itemId = decodeSlugSplat(params._splat);
    const url = new URL(request.url);
    const projectId = url.searchParams.get("projectId")?.trim() ?? "";
    if (!contentTypeId || !itemId || !SAFE_CMS_PROJECT_ID.test(projectId)) {
      return Response.json(
        { error: "Content type ID, item ID, and valid projectId are required" },
        { status: 400 },
      );
    }
    const visitorAuth = await resolveVisitorHeadersForRequest(
      projectId,
      request,
    );
    if (!visitorAuth.authenticated) {
      return Response.json(
        { error: "Please sign in to delete this item." },
        {
          status: 401,
          headers: buildCmsResponseHeaders({
            isPrivate: true,
            setCookieHeader: visitorAuth.setCookieHeader,
          }),
        },
      );
    }
    try {
      await deleteProjectCmsItem(
        projectId,
        contentTypeId,
        itemId,
        visitorAuth.headers,
      );
      return new Response(null, {
        status: 204,
        headers: buildCmsResponseHeaders({
          isPrivate: true,
          setCookieHeader: visitorAuth.setCookieHeader,
        }),
      });
    } catch (error: unknown) {
      const headers = buildCmsResponseHeaders({
        isPrivate: true,
        setCookieHeader: visitorAuth.setCookieHeader,
      });
      if (isApiError(error)) {
        return Response.json(
          { error: error.message },
          { status: error.status, headers },
        );
      }
      console.error("Error deleting CMS item:", error);
      return Response.json(
        { error: "Failed to delete CMS item" },
        { status: 500, headers },
      );
    }
  },
};

export const Route = createFileRoute("/api/cms/$contentTypeId/item/$")({
  server: { handlers: cmsItemHandlers },
});
