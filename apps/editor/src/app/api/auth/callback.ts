import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqualStrings } from "@/features/auth/server/crypto";
import {
  exchangeAuthorizationCode,
  fetchCurrentUserFromApi,
  getOidcConfig,
  getOidcDiscovery,
  isSecureRequest,
  verifyIdToken,
} from "@/features/auth/server/oidc";
import {
  appendSetCookies,
  buildClearOAuthSetCookie,
  buildSessionSetCookies,
  createSessionId,
  readOAuthStateFromRequest,
  validateSafeRedirect,
} from "@/features/auth/server/session";

function redirectWithClearedOAuth(
  location: string,
  isSecure: boolean,
): Response {
  const headers = new Headers({
    Location: location,
    "Cache-Control": "private, no-store",
  });
  appendSetCookies(headers, [buildClearOAuthSetCookie(isSecure)]);
  return new Response(null, { status: 302, headers });
}

export const Route = createFileRoute("/api/auth/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const isSecure = isSecureRequest(request);
        const url = new URL(request.url);

        if (url.searchParams.has("error")) {
          return redirectWithClearedOAuth("/sign-in?error=oauth_error", isSecure);
        }

        const code = url.searchParams.get("code");
        const state = url.searchParams.get("state");
        if (!code || !state) {
          return redirectWithClearedOAuth(
            "/sign-in?error=invalid_callback",
            isSecure,
          );
        }

        const oauthState = readOAuthStateFromRequest(request);
        if (!oauthState || !timingSafeEqualStrings(state, oauthState.state)) {
          return redirectWithClearedOAuth(
            "/sign-in?error=invalid_state",
            isSecure,
          );
        }

        try {
          const config = getOidcConfig(request);
          const discovery = await getOidcDiscovery(config.issuer);
          const tokens = await exchangeAuthorizationCode(
            discovery,
            config,
            code,
            oauthState.codeVerifier,
          );

          if (!tokens.id_token) {
            throw new Error("Token response missing id_token");
          }

          const claims = await verifyIdToken(tokens.id_token, {
            issuer: config.issuer,
            audience: config.clientId,
            expectedNonce: oauthState.nonce,
            jwksUri: discovery.jwks_uri,
          });

          const user = await fetchCurrentUserFromApi(
            tokens.access_token,
            claims,
          );

          const sessionCookies = buildSessionSetCookies(
            {
              sessionId: createSessionId(),
              accessToken: tokens.access_token,
              refreshToken: tokens.refresh_token,
              expiresAt: Date.now() + tokens.expires_in * 1000,
              user,
            },
            isSecure,
          );

          const headers = new Headers({
            Location: validateSafeRedirect(oauthState.redirect),
            "Cache-Control": "private, no-store",
          });
          appendSetCookies(headers, [
            buildClearOAuthSetCookie(isSecure),
            ...sessionCookies,
          ]);

          return new Response(null, { status: 302, headers });
        } catch (error) {
          console.error(
            "[auth/callback] Authentication failed:",
            error instanceof Error ? error.message : "unknown error",
          );
          return redirectWithClearedOAuth("/sign-in?error=auth_failed", isSecure);
        }
      },
    },
  },
});
