import { createFileRoute } from "@tanstack/react-router";
import { verifySameOriginRequest } from "@webbuilder/site-runtime/supabase-auth";
import {
  buildCmsResponseHeaders,
  resolveVisitorHeadersForRequest,
  SAFE_CMS_PROJECT_ID,
  submitProjectCmsItem,
} from "@/server/go-api";
import type { CollectionRouteContext } from "@/server/collection-route";

/** Also served at /api/data/<collection>/submit; a collection is named by its id or its slug. */
export const cmsSubmitHandlers = {
  POST: async ({ params, request }: CollectionRouteContext) => {
    if (!verifySameOriginRequest(request)) {
      return Response.json(
        { error: "Cross-site requests are not allowed" },
        { status: 403 },
      );
    }

    const contentTypeId = params.contentTypeId?.trim();
    const url = new URL(request.url);
    const projectId = url.searchParams.get("projectId")?.trim() ?? "";
    if (!contentTypeId || !SAFE_CMS_PROJECT_ID.test(projectId)) {
      return Response.json(
        { error: "Content type ID and valid projectId are required" },
        { status: 400 },
      );
    }

    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return Response.json(
        { error: "Invalid JSON payload" },
        { status: 400 },
      );
    }

    const visitorAuth = await resolveVisitorHeadersForRequest(
      projectId,
      request,
    );
    try {
      const upstream = await submitProjectCmsItem(
        projectId,
        contentTypeId,
        payload,
        visitorAuth.headers,
      );
      return Response.json(upstream.body ?? { error: "Submission failed" }, {
        status: upstream.status,
        headers: buildCmsResponseHeaders({
          isPrivate: true,
          setCookieHeader: visitorAuth.setCookieHeader,
        }),
      });
    } catch (error: unknown) {
      console.error("Error submitting CMS item:", error);
      return Response.json(
        { error: "Failed to submit form" },
        {
          status: 500,
          headers: buildCmsResponseHeaders({
            isPrivate: true,
            setCookieHeader: visitorAuth.setCookieHeader,
          }),
        },
      );
    }
  },
};

export const Route = createFileRoute("/api/cms/$contentTypeId/submit")({
  server: { handlers: cmsSubmitHandlers },
});
