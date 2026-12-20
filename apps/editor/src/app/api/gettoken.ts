import { createFileRoute } from "@tanstack/react-router";
import { isSecureRequest } from "@/features/auth/server/oidc";
import {
  appendSetCookies,
  buildClearSessionSetCookies,
  buildSessionSetCookies,
  getSessionWithRefresh,
} from "@/features/auth/server/session";

export const Route = createFileRoute("/api/gettoken")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const isSecure = isSecureRequest(request);
        const resolution = await getSessionWithRefresh(request);
        const headers = new Headers({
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

        if (!resolution.session?.accessToken) {
          return new Response("Unauthorized", { status: 401, headers });
        }

        headers.set("Content-Type", "application/json");
        return new Response(
          JSON.stringify({ tokenJWT: resolution.session.accessToken }),
          { status: 200, headers },
        );
      },
    },
  },
});
