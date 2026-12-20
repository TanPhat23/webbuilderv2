import { z } from "zod";
import { AuthUserSchema, type AuthUser, type ServerAuthState } from "../types";
import { resolveGoAuthBaseUrl } from "./auth-proxy";

export type { AuthUser, ServerAuthState };

const SSR_TIMEOUT_MS = 8_000;

const SessionResponseSchema = z.object({
  isAuthenticated: z.boolean(),
  user: AuthUserSchema.nullable(),
});

const TokenResponseSchema = z.object({
  tokenJWT: z.string().min(1),
});

async function getIncomingCookieHeader(): Promise<string | null> {
  try {
    const server = await import("@tanstack/react-start/server");
    return server.getRequestHeader("cookie") ?? null;
  } catch {
    return null;
  }
}

/**
 * Thin SSR adapter delegating session verification and token retrieval to Go
 * (webbuilder.api.go). No auth logic, keys, or token parsing runs in the frontend.
 */
export async function auth(): Promise<ServerAuthState> {
  const cookieHeader = await getIncomingCookieHeader();
  if (!cookieHeader) {
    return {
      isAuthenticated: false,
      userId: null,
      sessionId: null,
      user: null,
      getToken: async () => null,
    };
  }

  const baseUrl = resolveGoAuthBaseUrl();
  let user: AuthUser | null = null;
  let isAuthenticated = false;

  try {
    const response = await fetch(`${baseUrl}/api/auth/session`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Cookie: cookieHeader,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(SSR_TIMEOUT_MS),
    });
    if (response.ok) {
      const raw: unknown = await response.json();
      const parsed = SessionResponseSchema.safeParse(raw);
      if (parsed.success && parsed.data.isAuthenticated && parsed.data.user) {
        isAuthenticated = true;
        user = parsed.data.user;
      }
    }
  } catch (error) {
    console.error(
      "[auth] SSR session check failed:",
      error instanceof Error ? error.message : "unknown error",
    );
  }

  return {
    isAuthenticated,
    userId: user?.id ?? null,
    sessionId: null,
    user,
    getToken: async (): Promise<string | null> => {
      if (!isAuthenticated) {
        return null;
      }
      try {
        const res = await fetch(`${baseUrl}/api/gettoken`, {
          method: "GET",
          headers: {
            Accept: "application/json",
            Cookie: cookieHeader,
          },
          cache: "no-store",
          signal: AbortSignal.timeout(SSR_TIMEOUT_MS),
        });
        if (!res.ok) {
          return null;
        }
        const raw: unknown = await res.json();
        const parsed = TokenResponseSchema.safeParse(raw);
        return parsed.success ? parsed.data.tokenJWT : null;
      } catch {
        return null;
      }
    },
  };
}
