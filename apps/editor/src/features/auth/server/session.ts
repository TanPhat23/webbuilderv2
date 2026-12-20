import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  AuthUserSchema,
  type AuthUser,
  type OAuthStatePayload,
  type ServerAuthState,
  type SessionPayload,
} from "../types";
import {
  decryptCookiePayload,
  decryptCookiePayloadWithSchema,
  encryptCookiePayload,
  formatSetCookie,
  MAX_COOKIE_CHUNKS,
  OAUTH_COOKIE_NAME,
  parseCookieHeader,
  readChunkedCookieFromMap,
  SESSION_COOKIE_NAME,
  splitIntoChunks,
  validateSafeRedirect,
} from "./crypto";
import {
  getOidcConfig,
  getOidcDiscovery,
  isSecureRequest,
  refreshOidcTokens,
} from "./oidc";

export type { AuthUser, ServerAuthState, SessionPayload, OAuthStatePayload };
export {
  SESSION_COOKIE_NAME,
  OAUTH_COOKIE_NAME,
  encryptCookiePayload,
  decryptCookiePayload,
  validateSafeRedirect,
};

const REFRESH_LEEWAY_MS = 60_000;
const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
const OAUTH_MAX_AGE_SECONDS = 600;

const SessionPayloadSchema = z.object({
  sessionId: z.string().min(1),
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1).optional(),
  expiresAt: z.number().finite(),
  user: AuthUserSchema,
});

const OAuthStatePayloadSchema = z.object({
  state: z.string().min(1),
  nonce: z.string().min(1),
  codeVerifier: z.string().min(1),
  redirect: z.string().min(1),
  createdAt: z.number().finite(),
});

const inFlightRefreshes = new Map<string, Promise<SessionPayload | null>>();

export interface SessionResolution {
  readonly session: SessionPayload | null;
  readonly refreshed: boolean;
  readonly expired: boolean;
}

export function createSessionId(): string {
  return randomUUID();
}

function assertChunkCountWithinLimit(chunks: readonly string[]): void {
  if (chunks.length > MAX_COOKIE_CHUNKS) {
    throw new Error(
      `Encrypted session cookie exceeds maximum of ${MAX_COOKIE_CHUNKS} chunks`,
    );
  }
}

export function buildSessionSetCookies(
  session: SessionPayload,
  isSecure: boolean,
): string[] {
  const encrypted = encryptCookiePayload(session);
  const chunks = splitIntoChunks(encrypted);
  assertChunkCountWithinLimit(chunks);
  const headers: string[] = [];

  if (chunks.length === 1) {
    headers.push(
      formatSetCookie(SESSION_COOKIE_NAME, chunks[0] ?? "", {
        maxAge: SESSION_MAX_AGE_SECONDS,
        isSecure,
      }),
    );
    for (let i = 0; i < MAX_COOKIE_CHUNKS; i += 1) {
      headers.push(
        formatSetCookie(`${SESSION_COOKIE_NAME}.${i}`, "", {
          maxAge: 0,
          isSecure,
        }),
      );
    }
    return headers;
  }

  headers.push(
    formatSetCookie(SESSION_COOKIE_NAME, "", {
      maxAge: 0,
      isSecure,
    }),
  );
  for (let i = 0; i < chunks.length; i += 1) {
    headers.push(
      formatSetCookie(`${SESSION_COOKIE_NAME}.${i}`, chunks[i] ?? "", {
        maxAge: SESSION_MAX_AGE_SECONDS,
        isSecure,
      }),
    );
  }
  for (let i = chunks.length; i < MAX_COOKIE_CHUNKS; i += 1) {
    headers.push(
      formatSetCookie(`${SESSION_COOKIE_NAME}.${i}`, "", {
        maxAge: 0,
        isSecure,
      }),
    );
  }
  return headers;
}

export function buildClearSessionSetCookies(isSecure: boolean): string[] {
  const headers: string[] = [
    formatSetCookie(SESSION_COOKIE_NAME, "", {
      maxAge: 0,
      isSecure,
    }),
  ];
  for (let i = 0; i < MAX_COOKIE_CHUNKS; i += 1) {
    headers.push(
      formatSetCookie(`${SESSION_COOKIE_NAME}.${i}`, "", {
        maxAge: 0,
        isSecure,
      }),
    );
  }
  return headers;
}

export function buildOAuthSetCookie(
  payload: OAuthStatePayload,
  isSecure: boolean,
): string {
  const encrypted = encryptCookiePayload(payload);
  return formatSetCookie(OAUTH_COOKIE_NAME, encrypted, {
    maxAge: OAUTH_MAX_AGE_SECONDS,
    isSecure,
  });
}

export function buildClearOAuthSetCookie(isSecure: boolean): string {
  return formatSetCookie(OAUTH_COOKIE_NAME, "", {
    maxAge: 0,
    isSecure,
  });
}

export function appendSetCookies(
  headers: Headers,
  cookies: readonly string[],
): void {
  for (const cookie of cookies) {
    headers.append("Set-Cookie", cookie);
  }
}

export function readSessionFromRequest(
  request: Request,
): SessionPayload | null {
  const cookies = parseCookieHeader(request.headers.get("cookie"));
  const encrypted = readChunkedCookieFromMap(cookies, SESSION_COOKIE_NAME);
  if (!encrypted) {
    return null;
  }
  return decryptCookiePayloadWithSchema(encrypted, SessionPayloadSchema);
}

export function readOAuthStateFromRequest(
  request: Request,
): OAuthStatePayload | null {
  const cookies = parseCookieHeader(request.headers.get("cookie"));
  const raw = cookies[OAUTH_COOKIE_NAME];
  if (!raw) {
    return null;
  }
  const parsed = decryptCookiePayloadWithSchema(raw, OAuthStatePayloadSchema);
  if (!parsed) {
    return null;
  }
  if (Date.now() - parsed.createdAt > OAUTH_MAX_AGE_SECONDS * 1000) {
    return null;
  }
  return parsed;
}

async function getCurrentRequestFromFramework(): Promise<Request | undefined> {
  try {
    const serverMod = await import("@tanstack/react-start/server");
    return serverMod.getRequest();
  } catch {
    return undefined;
  }
}

async function tryWriteFrameworkCookies(
  session: SessionPayload | null,
  isSecure: boolean,
): Promise<void> {
  try {
    const serverMod = await import("@tanstack/react-start/server");
    const cookieOptions = {
      path: "/",
      httpOnly: true,
      sameSite: "lax" as const,
      secure: isSecure,
      maxAge: session ? SESSION_MAX_AGE_SECONDS : 0,
    };

    if (!session) {
      serverMod.deleteCookie(SESSION_COOKIE_NAME, { path: "/" });
      for (let i = 0; i < MAX_COOKIE_CHUNKS; i += 1) {
        serverMod.deleteCookie(`${SESSION_COOKIE_NAME}.${i}`, { path: "/" });
      }
      return;
    }

    const encrypted = encryptCookiePayload(session);
    const chunks = splitIntoChunks(encrypted);
    assertChunkCountWithinLimit(chunks);
    if (chunks.length === 1) {
      serverMod.setCookie(SESSION_COOKIE_NAME, chunks[0] ?? "", cookieOptions);
      for (let i = 0; i < MAX_COOKIE_CHUNKS; i += 1) {
        serverMod.deleteCookie(`${SESSION_COOKIE_NAME}.${i}`, { path: "/" });
      }
      return;
    }

    serverMod.deleteCookie(SESSION_COOKIE_NAME, { path: "/" });
    for (let i = 0; i < chunks.length; i += 1) {
      serverMod.setCookie(
        `${SESSION_COOKIE_NAME}.${i}`,
        chunks[i] ?? "",
        cookieOptions,
      );
    }
    for (let i = chunks.length; i < MAX_COOKIE_CHUNKS; i += 1) {
      serverMod.deleteCookie(`${SESSION_COOKIE_NAME}.${i}`, { path: "/" });
    }
  } catch {
    // Route handlers return explicit Set-Cookie headers on Response objects.
  }
}

export async function setSessionCookies(
  session: SessionPayload,
  options?: Readonly<{ isSecure?: boolean }>,
): Promise<void> {
  const request = await getCurrentRequestFromFramework();
  const isSecure = options?.isSecure ?? isSecureRequest(request);
  await tryWriteFrameworkCookies(session, isSecure);
}

export async function clearSessionCookies(
  options?: Readonly<{ isSecure?: boolean }>,
): Promise<void> {
  const request = await getCurrentRequestFromFramework();
  const isSecure = options?.isSecure ?? isSecureRequest(request);
  await tryWriteFrameworkCookies(null, isSecure);
}

async function performRefresh(
  session: SessionPayload,
  request?: Request,
): Promise<SessionPayload | null> {
  if (!session.refreshToken) {
    return null;
  }

  const existing = inFlightRefreshes.get(session.sessionId);
  if (existing) {
    return existing;
  }

  const promise = (async (): Promise<SessionPayload | null> => {
    try {
      const config = getOidcConfig(request);
      const discovery = await getOidcDiscovery(config.issuer);
      const refreshed = await refreshOidcTokens(
        discovery,
        config,
        session.refreshToken ?? "",
      );
      return {
        sessionId: session.sessionId,
        accessToken: refreshed.access_token,
        refreshToken: refreshed.refresh_token ?? session.refreshToken,
        expiresAt: Date.now() + refreshed.expires_in * 1000,
        user: session.user,
      };
    } catch (error) {
      console.warn(
        "[auth] Session refresh failed:",
        error instanceof Error ? error.message : "unknown error",
      );
      return null;
    } finally {
      inFlightRefreshes.delete(session.sessionId);
    }
  })();

  inFlightRefreshes.set(session.sessionId, promise);
  return promise;
}

export async function getSessionWithRefresh(
  explicitRequest?: Request,
): Promise<SessionResolution> {
  const request = explicitRequest ?? (await getCurrentRequestFromFramework());
  if (!request) {
    return { session: null, refreshed: false, expired: false };
  }

  const session = readSessionFromRequest(request);
  if (!session) {
    return { session: null, refreshed: false, expired: false };
  }

  if (Date.now() < session.expiresAt - REFRESH_LEEWAY_MS) {
    return { session, refreshed: false, expired: false };
  }

  const refreshedSession = await performRefresh(session, request);
  if (!refreshedSession) {
    return { session: null, refreshed: false, expired: true };
  }

  return { session: refreshedSession, refreshed: true, expired: false };
}

export async function auth(): Promise<ServerAuthState> {
  const request = await getCurrentRequestFromFramework();
  const resolution = await getSessionWithRefresh(request);

  if (!resolution.session) {
    if (resolution.expired) {
      await tryWriteFrameworkCookies(null, isSecureRequest(request));
    }
    return {
      isAuthenticated: false,
      userId: null,
      sessionId: null,
      user: null,
      getToken: async () => null,
    };
  }

  if (resolution.refreshed) {
    await tryWriteFrameworkCookies(
      resolution.session,
      isSecureRequest(request),
    );
  }

  const { session } = resolution;
  return {
    isAuthenticated: true,
    userId: session.user.id,
    sessionId: session.sessionId,
    user: session.user,
    getToken: async () => session.accessToken,
  };
}
