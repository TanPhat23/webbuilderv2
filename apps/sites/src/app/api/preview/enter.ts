import { createFileRoute } from "@tanstack/react-router";
import { sanitizeRedirectPath } from "@webbuilder/site-runtime/auth";
import {
  buildPreviewSessionCookie,
  isSecureRequest,
} from "@webbuilder/site-runtime/supabase-auth";
import { isApiError } from "@webbuilder/site-runtime/api-error";
import { exchangePreviewTicket } from "@/server/go-api";

const SAFE_PROJECT_ID = /^[A-Za-z0-9_-]{1,128}$/;

function previewTextResponse(
  message: string,
  status: number,
): Response {
  return new Response(message, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export const Route = createFileRoute("/api/preview/enter")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const ticket = url.searchParams.get("ticket")?.trim() ?? "";
        const projectId = url.searchParams.get("projectId")?.trim() ?? "";
        const rawNext = url.searchParams.get("next");
        const safeNext = sanitizeRedirectPath(rawNext, "/");
        const clean = url.searchParams.get("clean") === "1";

        if (!ticket || ticket.length > 256 || !SAFE_PROJECT_ID.test(projectId)) {
          return previewTextResponse("Invalid preview launch parameters", 400);
        }

        try {
          const exchanged = await exchangePreviewTicket(ticket);
          if (exchanged.projectId !== projectId) {
            return previewTextResponse("Preview ticket does not match project", 403);
          }

          const cookie = buildPreviewSessionCookie(
            projectId,
            exchanged.token,
            exchanged.expiresIn,
            isSecureRequest(request),
          );
          const basePath = `/preview/${encodeURIComponent(projectId)}`;
          const pathWithNext =
            safeNext === "/" ? basePath : `${basePath}${safeNext}`;
          const location = clean
            ? `${pathWithNext}${pathWithNext.includes("?") ? "&" : "?"}clean=1`
            : pathWithNext;

          return new Response(null, {
            status: 302,
            headers: {
              Location: location,
              "Set-Cookie": cookie,
              "Cache-Control": "private, no-store",
              "Referrer-Policy": "no-referrer",
            },
          });
        } catch (error: unknown) {
          const status = isApiError(error) ? error.status : 502;
          const message =
            status === 401
              ? "Preview link expired or already used. Return to the editor and click Preview again."
              : "Unable to open preview right now.";
          return previewTextResponse(
            message,
            status >= 400 && status < 600 ? status : 502,
          );
        }
      },
    },
  },
});
