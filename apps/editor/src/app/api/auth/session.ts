import { createFileRoute } from "@tanstack/react-router";
import { isSecureRequest } from "@/features/auth/server/oidc";
import {
  appendSetCookies,
  buildClearSessionSetCookies,
  buildSessionSetCookies,
  getSessionWithRefresh,
} from "@/features/auth/server/session";

export const Route = createFileRoute("/api/auth/session")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const isSecure = isSecureRequest(request);
        const resolution = await getSessionWithRefresh(request);
        const headers = new Headers({
          "Content-Type": "application/json",
          "Cache-Control": "private, no-store",
        });

        if (resolution.refreshed && resolution.session) {
          appendSetCookies(
            headers,
            buildSessionSetCookies(resolution.session, isSecure),
          );
        } else if (resolution.expired) {
          appendSetCookies(headers, buildClearSessionSetCookies(isSecure));
        }

        if (!resolution.session) {
          return new Response(
            JSON.stringify({ isAuthenticated: false, user: null }),
            { status: 200, headers },
          );
        }

        return new Response(
          JSON.stringify({
            isAuthenticated: true,
            user: resolution.session.user,
          }),
          { status: 200, headers },
        );
      },
    },
  },
});
