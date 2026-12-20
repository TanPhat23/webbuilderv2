import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { z } from "zod";
import {
  ApiAuthUserSchema,
  normalizeAuthUser,
  type AuthUser,
} from "../types";
import { timingSafeEqualStrings } from "./crypto";

const DISCOVERY_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10_000;
const REVOKE_TIMEOUT_MS = 5_000;
const CLOCK_TOLERANCE_SECONDS = 30;

const DiscoverySchema = z.object({
  issuer: z.string().url(),
  authorization_endpoint: z.string().url(),
  token_endpoint: z.string().url(),
  jwks_uri: z.string().url(),
  end_session_endpoint: z.string().url().optional(),
  revocation_endpoint: z.string().url().optional(),
  userinfo_endpoint: z.string().url().optional(),
});

export type OidcDiscovery = z.infer<typeof DiscoverySchema>;

const TokenResponseSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.string().default("Bearer"),
  expires_in: z.number().positive(),
  id_token: z.string().min(1).optional(),
  refresh_token: z.string().min(1).optional(),
  scope: z.string().optional(),
});

export type OidcTokenResponse = z.infer<typeof TokenResponseSchema>;

export interface OidcConfig {
  readonly issuer: string;
  readonly clientId: string;
  readonly clientSecret?: string;
  readonly redirectUri: string;
  readonly postLogoutRedirectUri: string;
  readonly scopes: string;
}

export interface VerifiedIdTokenClaims {
  readonly sub: string;
  readonly email?: string;
  readonly emailVerified?: boolean;
  readonly name?: string;
  readonly givenName?: string;
  readonly familyName?: string;
  readonly preferredUsername?: string;
  readonly picture?: string;
}

interface DiscoveryCacheEntry {
  readonly value: OidcDiscovery;
  readonly expiresAt: number;
}

const discoveryCache = new Map<string, DiscoveryCacheEntry>();
const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function trimTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

function isValidOrigin(value: string): string | null {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function resolveRequestOrigin(request?: Request): string {
  if (request) {
    const forwardedProto = request.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim()
      .toLowerCase();
    const forwardedHost = request.headers
      .get("x-forwarded-host")
      ?.split(",")[0]
      ?.trim();
    const hostHeader = forwardedHost || request.headers.get("host")?.trim();
    if (
      hostHeader &&
      /^[A-Za-z0-9.-]+(?::\d{1,5})?$/.test(hostHeader)
    ) {
      const protocol =
        forwardedProto === "https" || forwardedProto === "http"
          ? forwardedProto
          : new URL(request.url).protocol.replace(/:$/, "");
      const candidate = isValidOrigin(`${protocol}://${hostHeader}`);
      if (candidate) {
        return candidate;
      }
    }
    const reqOrigin = isValidOrigin(request.url);
    if (reqOrigin) {
      return reqOrigin;
    }
  }

  const configuredBase =
    process.env.VITE_BASE_URL?.trim() ||
    (typeof import.meta !== "undefined"
      ? import.meta.env?.VITE_BASE_URL?.trim()
      : undefined);
  if (configuredBase) {
    const origin = isValidOrigin(configuredBase);
    if (origin) {
      return origin;
    }
  }

  return "http://localhost:3000";
}

export function isSecureRequest(request?: Request): boolean {
  if (process.env.NODE_ENV === "production") {
    return true;
  }
  if (!request) {
    const base = process.env.VITE_BASE_URL?.trim();
    return Boolean(base && base.startsWith("https://"));
  }
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (forwardedProto === "https") {
    return true;
  }
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

export function resolveApiBaseUrl(): string {
  const raw =
    process.env.API_URL ||
    process.env.VITE_API_URL ||
    process.env.VITE_GO_SERVER_URL ||
    (typeof import.meta !== "undefined"
      ? import.meta.env?.VITE_API_URL || import.meta.env?.VITE_GO_SERVER_URL
      : undefined) ||
    "http://localhost:8080";
  return trimTrailingSlash(raw);
}

export function getOidcConfig(request?: Request): OidcConfig {
  const rawIssuer = process.env.ZITADEL_ISSUER?.trim();
  if (!rawIssuer) {
    throw new Error("ZITADEL_ISSUER is not configured");
  }
  const issuer = trimTrailingSlash(rawIssuer);

  const clientId = process.env.ZITADEL_CLIENT_ID?.trim();
  if (!clientId) {
    throw new Error("ZITADEL_CLIENT_ID is not configured");
  }

  const clientSecret = process.env.ZITADEL_CLIENT_SECRET?.trim() || undefined;
  const projectId = process.env.ZITADEL_PROJECT_ID?.trim() || undefined;
  const baseOrigin = resolveBaseOriginForRedirect(request);

  const redirectUri =
    process.env.ZITADEL_REDIRECT_URI?.trim() ||
    `${baseOrigin}/api/auth/callback`;
  const postLogoutRedirectUri =
    process.env.ZITADEL_POST_LOGOUT_REDIRECT_URI?.trim() || `${baseOrigin}/`;

  const envScopes = process.env.ZITADEL_SCOPES?.trim();
  const scopes = envScopes
    ? envScopes
    : projectId
      ? `openid profile email offline_access urn:zitadel:iam:org:project:id:${projectId}:aud`
      : "openid profile email offline_access";

  return {
    issuer,
    clientId,
    clientSecret,
    redirectUri,
    postLogoutRedirectUri,
    scopes,
  };
}

function resolveBaseOriginForRedirect(request?: Request): string {
  const configuredBase = process.env.VITE_BASE_URL?.trim();
  if (configuredBase) {
    const valid = isValidOrigin(configuredBase);
    if (valid) {
      return valid;
    }
  }
  return resolveRequestOrigin(request);
}

export function verifyAuthOrigin(request: Request): boolean {
  const allowedOrigins = new Set<string>();
  const configuredBase = process.env.VITE_BASE_URL?.trim();
  const configuredOrigin = configuredBase ? isValidOrigin(configuredBase) : null;

  if (configuredOrigin) {
    allowedOrigins.add(configuredOrigin);
    const rawRequestOrigin = isValidOrigin(request.url);
    if (rawRequestOrigin) {
      allowedOrigins.add(rawRequestOrigin);
    }
  } else {
    allowedOrigins.add(resolveRequestOrigin(request));
  }

  const originHeader = request.headers.get("origin");
  if (originHeader) {
    const parsedOrigin = isValidOrigin(originHeader);
    return parsedOrigin !== null && allowedOrigins.has(parsedOrigin);
  }

  const refererHeader = request.headers.get("referer");
  if (refererHeader) {
    const parsedRefererOrigin = isValidOrigin(refererHeader);
    return (
      parsedRefererOrigin !== null && allowedOrigins.has(parsedRefererOrigin)
    );
  }

  return false;
}

export async function getOidcDiscovery(issuer: string): Promise<OidcDiscovery> {
  const normalizedIssuer = trimTrailingSlash(issuer);
  const cached = discoveryCache.get(normalizedIssuer);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const response = await fetch(
    `${normalizedIssuer}/.well-known/openid-configuration`,
    {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    },
  );
  if (!response.ok) {
    throw new Error(`OIDC discovery failed with status ${response.status}`);
  }

  const raw: unknown = await response.json();
  const parsed = DiscoverySchema.parse(raw);
  if (trimTrailingSlash(parsed.issuer) !== normalizedIssuer) {
    throw new Error("OIDC discovery issuer mismatch");
  }

  discoveryCache.set(normalizedIssuer, {
    value: parsed,
    expiresAt: Date.now() + DISCOVERY_TTL_MS,
  });
  return parsed;
}

function getJwks(jwksUri: string): ReturnType<typeof createRemoteJWKSet> {
  let cached = jwksCache.get(jwksUri);
  if (!cached) {
    cached = createRemoteJWKSet(new URL(jwksUri));
    jwksCache.set(jwksUri, cached);
  }
  return cached;
}

export function generateRandomToken(byteLength: number = 32): string {
  return randomBytes(byteLength).toString("base64url");
}

export function generatePkcePair(): {
  readonly codeVerifier: string;
  readonly codeChallenge: string;
} {
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256")
    .update(codeVerifier, "ascii")
    .digest("base64url");
  return { codeVerifier, codeChallenge };
}

function buildClientAuth(
  config: OidcConfig,
  body: URLSearchParams,
): Record<string, string> {
  if (config.clientSecret) {
    const credentials = `${encodeURIComponent(config.clientId)}:${encodeURIComponent(config.clientSecret)}`;
    return {
      Authorization: `Basic ${Buffer.from(credentials, "utf8").toString("base64")}`,
    };
  }
  body.set("client_id", config.clientId);
  return {};
}

export async function exchangeAuthorizationCode(
  discovery: OidcDiscovery,
  config: OidcConfig,
  code: string,
  codeVerifier: string,
): Promise<OidcTokenResponse> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: config.redirectUri,
    code_verifier: codeVerifier,
  });
  const authHeaders = buildClientAuth(config, body);

  const response = await fetch(discovery.token_endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
      ...authHeaders,
    },
    body: body.toString(),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Token exchange failed with status ${response.status}`);
  }

  const raw: unknown = await response.json();
  return TokenResponseSchema.parse(raw);
}

export async function refreshOidcTokens(
  discovery: OidcDiscovery,
  config: OidcConfig,
  refreshToken: string,
): Promise<OidcTokenResponse> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
  const authHeaders = buildClientAuth(config, body);

  const response = await fetch(discovery.token_endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
      ...authHeaders,
    },
    body: body.toString(),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Token refresh failed with status ${response.status}`);
  }

  const raw: unknown = await response.json();
  return TokenResponseSchema.parse(raw);
}

export async function revokeOidcToken(
  discovery: OidcDiscovery,
  config: OidcConfig,
  token: string,
): Promise<void> {
  if (!discovery.revocation_endpoint) {
    return;
  }

  const body = new URLSearchParams({
    token,
    token_type_hint: "refresh_token",
  });
  const authHeaders = buildClientAuth(config, body);

  try {
    const response = await fetch(discovery.revocation_endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        ...authHeaders,
      },
      body: body.toString(),
      signal: AbortSignal.timeout(REVOKE_TIMEOUT_MS),
    });
    if (!response.ok) {
      console.warn(
        `[auth] Token revocation returned status ${response.status}`,
      );
    }
  } catch (error) {
    console.warn(
      "[auth] Token revocation failed:",
      error instanceof Error ? error.message : "unknown error",
    );
  }
}

export async function verifyIdToken(
  idToken: string,
  options: Readonly<{
    issuer: string;
    audience: string;
    expectedNonce: string;
    jwksUri: string;
  }>,
): Promise<VerifiedIdTokenClaims> {
  const jwks = getJwks(options.jwksUri);
  const { payload } = await jwtVerify(idToken, jwks, {
    issuer: trimTrailingSlash(options.issuer),
    audience: options.audience,
    algorithms: ["RS256", "ES256", "EdDSA"],
    clockTolerance: CLOCK_TOLERANCE_SECONDS,
    requiredClaims: ["exp", "sub", "nonce"],
  });

  if (typeof payload.sub !== "string" || payload.sub.length === 0) {
    throw new Error("ID token missing sub claim");
  }

  if (
    typeof payload.nonce !== "string" ||
    !timingSafeEqualStrings(payload.nonce, options.expectedNonce)
  ) {
    throw new Error("ID token nonce mismatch");
  }

  return {
    sub: payload.sub,
    email: typeof payload.email === "string" ? payload.email : undefined,
    emailVerified:
      typeof payload.email_verified === "boolean"
        ? payload.email_verified
        : undefined,
    name: typeof payload.name === "string" ? payload.name : undefined,
    givenName:
      typeof payload.given_name === "string" ? payload.given_name : undefined,
    familyName:
      typeof payload.family_name === "string" ? payload.family_name : undefined,
    preferredUsername:
      typeof payload.preferred_username === "string"
        ? payload.preferred_username
        : undefined,
    picture: typeof payload.picture === "string" ? payload.picture : undefined,
  };
}

export async function fetchCurrentUserFromApi(
  accessToken: string,
  fallbackClaims?: VerifiedIdTokenClaims,
): Promise<AuthUser> {
  const apiBase = resolveApiBaseUrl();
  const response = await fetch(`${apiBase}/api/v1/users/me`, {
    method: "GET",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Profile sync failed with status ${response.status}`);
  }

  const raw: unknown = await response.json();
  const parsed = ApiAuthUserSchema.parse(raw);
  return normalizeAuthUser(parsed, fallbackClaims?.sub, fallbackClaims?.email);
}
