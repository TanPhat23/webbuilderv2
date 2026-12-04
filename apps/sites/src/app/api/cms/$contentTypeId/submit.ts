import { createFileRoute } from "@tanstack/react-router";
import { verifySameOriginRequest } from "@webbuilder/site-runtime/supabase-auth";
import {
  resolveVisitorHeadersForRequest,
  submitProjectCmsItem,
} from "@/server/go-api";

const SAFE_PROJECT_ID = /^[A-Za-z0-9_-]{1,128}$/;

export const Route = createFileRoute("/api/cms/$contentTypeId/submit")({
  server: {
    handlers: {
      POST: async ({ params, request }) => {
        if (!verifySameOriginRequest(request)) {
          return Response.json(
            { error: "Cross-site requests are not allowed" },
            { status: 403 },
          );
        }

        const contentTypeId = params.contentTypeId?.trim();
        const url = new URL(request.url);
        const projectId = url.searchParams.get("projectId")?.trim() ?? "";
        if (!contentTypeId || !SAFE_PROJECT_ID.test(projectId)) {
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
          const headers = new Headers({
            "Cache-Control": "private, no-store",
          });
          if (visitorAuth.setCookieHeader) {
            headers.append("Set-Cookie", visitorAuth.setCookieHeader);
          }
          return Response.json(upstream.body ?? { error: "Submission failed" }, {
            status: upstream.status,
            headers,
          });
        } catch (error: unknown) {
          console.error("Error submitting CMS item:", error);
          return Response.json(
            { error: "Failed to submit form" },
            { status: 500, headers: { "Cache-Control": "private, no-store" } },
          );
        }
      },
    },
  },
});
