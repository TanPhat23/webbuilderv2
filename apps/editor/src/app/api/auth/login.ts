import { createFileRoute } from "@tanstack/react-router";
import {
  generatePkcePair,
  generateRandomToken,
  getOidcConfig,
  getOidcDiscovery,
  isSecureRequest,
} from "@/features/auth/server/oidc";
import {
  appendSetCookies,
  buildOAuthSetCookie,
  validateSafeRedirect,
} from "@/features/auth/server/session";

export const Route = createFileRoute("/api/auth/login")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const url = new URL(request.url);
          const requestedRedirect = url.searchParams.get("redirect");
          const safeRedirect = requestedRedirect
            ? validateSafeRedirect(requestedRedirect)
            : "/dashboard";
          const mode = url.searchParams.get("mode");

          const config = getOidcConfig(request);
          const discovery = await getOidcDiscovery(config.issuer);
          const { codeVerifier, codeChallenge } = generatePkcePair();
          const state = generateRandomToken(32);
          const nonce = generateRandomToken(32);

          const authUrl = new URL(discovery.authorization_endpoint);
          authUrl.searchParams.set("response_type", "code");
          authUrl.searchParams.set("client_id", config.clientId);
          authUrl.searchParams.set("redirect_uri", config.redirectUri);
          authUrl.searchParams.set("scope", config.scopes);
          authUrl.searchParams.set("state", state);
          authUrl.searchParams.set("nonce", nonce);
          authUrl.searchParams.set("code_challenge", codeChallenge);
          authUrl.searchParams.set("code_challenge_method", "S256");
          if (mode === "signup") {
            authUrl.searchParams.set("prompt", "create");
          }

          const headers = new Headers({
            Location: authUrl.toString(),
            "Cache-Control": "private, no-store",
          });
          appendSetCookies(headers, [
            buildOAuthSetCookie(
              {
                state,
                nonce,
                codeVerifier,
                redirect: safeRedirect,
                createdAt: Date.now(),
              },
              isSecureRequest(request),
            ),
          ]);

          return new Response(null, { status: 302, headers });
        } catch (error) {
          console.error(
            "[auth/login] Failed to initiate sign-in:",
            error instanceof Error ? error.message : "unknown error",
          );
          return new Response(null, {
            status: 302,
            headers: {
              Location: "/sign-in?error=login_unavailable",
              "Cache-Control": "private, no-store",
            },
          });
        }
      },
    },
  },
});
