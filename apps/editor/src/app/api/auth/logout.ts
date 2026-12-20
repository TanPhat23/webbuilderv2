import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  getOidcConfig,
  getOidcDiscovery,
  isSecureRequest,
  revokeOidcToken,
  verifyAuthOrigin,
} from "@/features/auth/server/oidc";
import {
  appendSetCookies,
  buildClearSessionSetCookies,
  readSessionFromRequest,
  validateSafeRedirect,
} from "@/features/auth/server/session";

const LogoutBodySchema = z.object({
  redirect: z.string().optional(),
});

export const Route = createFileRoute("/api/auth/logout")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!verifyAuthOrigin(request)) {
          return Response.json(
            { error: "Cross-site requests are not allowed" },
            {
              status: 403,
              headers: { "Cache-Control": "private, no-store" },
            },
          );
        }

        let requestedRedirect: string | undefined;
        try {
          const text = await request.text();
          if (text.trim().length > 0) {
            const raw: unknown = JSON.parse(text);
            const parsed = LogoutBodySchema.safeParse(raw);
            if (parsed.success) {
              requestedRedirect = parsed.data.redirect;
            }
          }
        } catch {
          // Ignore malformed optional body; proceed with sign-out.
        }

        const safeFallback = validateSafeRedirect(requestedRedirect ?? "/");
        const isSecure = isSecureRequest(request);
        const session = readSessionFromRequest(request);
        let redirectUrl = safeFallback;

        try {
          const config = getOidcConfig(request);
          const discovery = await getOidcDiscovery(config.issuer);

          if (session?.refreshToken) {
            await revokeOidcToken(discovery, config, session.refreshToken);
          }

          if (discovery.end_session_endpoint) {
            const endSessionUrl = new URL(discovery.end_session_endpoint);
            endSessionUrl.searchParams.set("client_id", config.clientId);
            endSessionUrl.searchParams.set(
              "post_logout_redirect_uri",
              config.postLogoutRedirectUri,
            );
            redirectUrl = endSessionUrl.toString();
          }
        } catch (error) {
          console.warn(
            "[auth/logout] OIDC logout skipped:",
            error instanceof Error ? error.message : "unknown error",
          );
        }

        const headers = new Headers({
          "Content-Type": "application/json",
          "Cache-Control": "private, no-store",
        });
        appendSetCookies(headers, buildClearSessionSetCookies(isSecure));

        return new Response(JSON.stringify({ redirectUrl }), {
          status: 200,
          headers,
        });
      },
    },
  },
});
