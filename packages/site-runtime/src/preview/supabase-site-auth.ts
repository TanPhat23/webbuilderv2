import {
  normalizeAllowedRoles,
  parseProjectAuthConfig,
  sanitizeRedirectPath,
  type OAuthProvider,
  type ProjectAuthConfig,
  type SiteAuthUser,
} from "../lib/site-auth";
import { nativeGetUserLookup } from "./native-site-auth";
import { configuredAppHosts } from "../lib/site-routing";

interface StoredSupabaseSession {
  readonly a: string;
  readonly r?: string;
  readonly e?: number;
}

export interface SupabaseAuthTokens {
  readonly accessToken: string;
  readonly refreshToken?: string;
  readonly expiresIn?: number;
  readonly user: SiteAuthUser | null;
}

const COOKIE_PREFIX = "wb_sb_";
const PKCE_COOKIE_PREFIX = "wb_sb_pkce_";
const CB_CSRF_COOKIE_PREFIX = "wb_sb_cb_";
const PREVIEW_COOKIE_PREFIX = "wb_preview_";
const MAX_COOKIE_AGE_SEC = 60 * 60 * 24 * 30;
const PKCE_COOKIE_AGE_SEC = 600;
const SUPABASE_TIMEOUT_MS = 10_000;

interface RateBucket {
  count: number;
  resetAt: number;
}

const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_LIMIT_MAX = 25;
const MAX_RATE_BUCKETS = 2000;
const rateBuckets = new Map<string, RateBucket>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function safeCookieName(projectId: string): string {
  const clean = projectId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 48);
  return `${COOKIE_PREFIX}${clean}`;
}

export function safePkceCookieName(projectId: string): string {
  const clean = projectId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 48);
  return `${PKCE_COOKIE_PREFIX}${clean}`;
}

export function safeCallbackCsrfCookieName(projectId: string): string {
  const clean = projectId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 48);
  return `${CB_CSRF_COOKIE_PREFIX}${clean}`;
}

export function safePreviewCookieName(projectId: string): string {
  const clean = projectId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 48);
  return `${PREVIEW_COOKIE_PREFIX}${clean}`;
}

export function isSecureRequest(request: Request): boolean {
  const forwardedProto = isTrustedProxyEnvironment()
    ? request.headers.get("x-forwarded-proto")
    : null;
  if (forwardedProto) {
    return forwardedProto.split(",")[0]?.trim().toLowerCase() === "https";
  }
  try {
    const parsed = new URL(request.url);
    return parsed.protocol === "https:";
  } catch {
    return true;
  }
}

const SAFE_HOST_HEADER = /^[A-Za-z0-9.-]+(?::\d{1,5})?$/;

function isTrustedProxyEnvironment(): boolean {
  if (typeof process === "undefined") return false;
  const flag = process.env.TRUST_PROXY?.trim().toLowerCase();
  return flag === "1" || flag === "true";
}

function isKnownAppHost(hostWithPort: string): boolean {
  const colonIdx = hostWithPort.lastIndexOf(":");
  const hostname = (
    colonIdx > 0 && /^\d+$/.test(hostWithPort.slice(colonIdx + 1))
      ? hostWithPort.slice(0, colonIdx)
      : hostWithPort
  ).toLowerCase();
  if (!hostname) return false;
  if (hostname === "localhost" || hostname.endsWith(".localhost")) {
    return true;
  }
  for (const root of configuredAppHosts()) {
    if (root === "localhost" || root === "127.0.0.1") continue;
    if (hostname === root || hostname.endsWith(`.${root}`)) {
      return true;
    }
  }
  return false;
}

export function requestOriginOf(request: Request): string {
  const trustProxy = isTrustedProxyEnvironment();
  const forwardedProtoRaw = trustProxy
    ? request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase()
    : undefined;
  const forwardedProto =
    forwardedProtoRaw === "http" || forwardedProtoRaw === "https"
      ? forwardedProtoRaw
      : undefined;
  const forwardedHostRaw = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const forwardedHost =
    trustProxy &&
    forwardedHostRaw &&
    SAFE_HOST_HEADER.test(forwardedHostRaw)
      ? forwardedHostRaw
      : undefined;
  const headerHost = request.headers.get("host")?.trim();
  const host =
    forwardedHost ||
    (headerHost && SAFE_HOST_HEADER.test(headerHost) ? headerHost : undefined);
  if (host) {
    const proto = forwardedProto || (isSecureRequest(request) ? "https" : "http");
    return `${proto}://${host}`;
  }
  try {
    return new URL(request.url).origin;
  } catch {
    return "http://localhost:3001";
  }
}

export function verifySameOriginRequest(request: Request): boolean {
  const fetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  if (fetchSite === "cross-site" || fetchSite === "same-site") return false;

  const sourceHeader =
    request.headers.get("origin") || request.headers.get("referer");
  if (!sourceHeader) {
    return (
      fetchSite === "same-origin" ||
      (!fetchSite && !request.headers.has("cookie"))
    );
  }

  try {
    const sourceUrl = new URL(sourceHeader);
    const expectedOrigin = new URL(requestOriginOf(request));
    return (
      sourceUrl.origin.toLowerCase() === expectedOrigin.origin.toLowerCase()
    );
  } catch {
    return false;
  }
}

function resolveRateLimitClientIp(request: Request): string {
  if (!isTrustedProxyEnvironment()) {
    return "unknown";
  }
  const directHeader =
    request.headers.get("cf-connecting-ip")?.trim() ||
    request.headers.get("x-real-ip")?.trim();
  if (directHeader) return directHeader;

  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const parts = forwardedFor
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0 && entry.length <= 64);
    const rightmost = parts[parts.length - 1];
    if (rightmost) return rightmost;
  }

  return "unknown";
}

export function checkAuthRateLimit(
  request: Request,
  projectId: string,
  action: string,
): boolean {
  const now = Date.now();
  if (rateBuckets.size >= MAX_RATE_BUCKETS) {
    for (const [key, bucket] of rateBuckets.entries()) {
      if (now >= bucket.resetAt) rateBuckets.delete(key);
    }
    while (rateBuckets.size >= MAX_RATE_BUCKETS) {
      const oldestKey = rateBuckets.keys().next().value;
      if (oldestKey === undefined) break;
      rateBuckets.delete(oldestKey);
    }
  }
  const ip = resolveRateLimitClientIp(request);
  const key = `${action}:${projectId}:${ip}`;
  const current = rateBuckets.get(key);
  if (!current || now >= current.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (current.count >= RATE_LIMIT_MAX) {
    return false;
  }
  current.count += 1;
  return true;
}

function encodeCookieValue(session: StoredSupabaseSession): string {
  return Buffer.from(JSON.stringify(session), "utf8").toString("base64url");
}

function decodeCookieValue(raw: string): StoredSupabaseSession | null {
  if (!raw || raw.length > 8192) return null;
  try {
    const decoded = Buffer.from(raw, "base64url").toString("utf8");
    const parsed: unknown = JSON.parse(decoded);
    if (!isRecord(parsed) || typeof parsed.a !== "string" || !parsed.a) {
      return null;
    }
    return {
      a: parsed.a,
      ...(typeof parsed.r === "string" && parsed.r ? { r: parsed.r } : {}),
      ...(typeof parsed.e === "number" ? { e: parsed.e } : {}),
    };
  } catch {
    return null;
  }
}

export function readCookieFromHeader(
  cookieHeader: string | undefined | null,
  name: string,
): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return part.slice(idx + 1).trim();
    }
  }
  return null;
}

export function buildPreviewSessionCookie(
  projectId: string,
  token: string,
  maxAgeSec: number,
  secure: boolean,
): string {
  const attrs = [
    `${safePreviewCookieName(projectId)}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.max(1, Math.floor(maxAgeSec))}`,
  ];
  if (secure) attrs.push("Secure");
  return attrs.join("; ");
}

export function buildSessionSetCookie(
  projectId: string,
  tokens: { readonly accessToken: string; readonly refreshToken?: string; readonly expiresIn?: number },
  secure: boolean,
): string {
  const expiresAt = tokens.expiresIn
    ? Date.now() + tokens.expiresIn * 1000
    : undefined;
  const val = encodeCookieValue({
    a: tokens.accessToken,
    ...(tokens.refreshToken ? { r: tokens.refreshToken } : {}),
    ...(expiresAt ? { e: expiresAt } : {}),
  });
  const attrs = [
    `${safeCookieName(projectId)}=${val}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${MAX_COOKIE_AGE_SEC}`,
  ];
  if (secure) attrs.push("Secure");
  return attrs.join("; ");
}

export function buildClearSessionCookie(
  projectId: string,
  secure: boolean,
): string {
  const attrs = [
    `${safeCookieName(projectId)}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (secure) attrs.push("Secure");
  return attrs.join("; ");
}

function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

export async function generatePkcePair(): Promise<{
  readonly verifier: string;
  readonly challenge: string;
}> {
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  const verifier = toBase64Url(randomBytes);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );
  const challenge = toBase64Url(new Uint8Array(digest));
  return { verifier, challenge };
}

export function buildPkceSetCookie(
  projectId: string,
  verifier: string,
  secure: boolean,
): string {
  const attrs = [
    `${safePkceCookieName(projectId)}=${encodeURIComponent(verifier)}`,
    "Path=/api/site-auth/callback",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${PKCE_COOKIE_AGE_SEC}`,
  ];
  if (secure) attrs.push("Secure");
  return attrs.join("; ");
}

export function buildClearPkceCookie(
  projectId: string,
  secure: boolean,
): string {
  const attrs = [
    `${safePkceCookieName(projectId)}=`,
    "Path=/api/site-auth/callback",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (secure) attrs.push("Secure");
  return attrs.join("; ");
}

export function generateCallbackCsrfNonce(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

export function buildCallbackCsrfSetCookie(
  projectId: string,
  nonce: string,
  secure: boolean,
): string {
  const attrs = [
    `${safeCallbackCsrfCookieName(projectId)}=${encodeURIComponent(nonce)}`,
    "Path=/api/site-auth",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${PKCE_COOKIE_AGE_SEC}`,
  ];
  if (secure) attrs.push("Secure");
  return attrs.join("; ");
}

export function buildClearCallbackCsrfCookie(
  projectId: string,
  secure: boolean,
): string {
  const attrs = [
    `${safeCallbackCsrfCookieName(projectId)}=`,
    "Path=/api/site-auth",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (secure) attrs.push("Secure");
  return attrs.join("; ");
}

export async function signSiteUserAssertion(
  projectId: string,
  user: SiteAuthUser,
  secret: string,
  ttlSec = 60,
): Promise<string | null> {
  const trimmedSecret = secret.trim();
  if (!trimmedSecret || !projectId || !user.id) return null;
  const roles = normalizeAllowedRoles([
    ...(user.role ? [user.role] : []),
    ...(user.roles ?? []),
  ]);
  const payloadJson = JSON.stringify({
    projectId,
    userId: user.id,
    ...(roles.length > 0 ? { roles } : {}),
    exp: Math.floor(Date.now() / 1000) + Math.max(10, Math.floor(ttlSec)),
  });
  const encodedPayload = Buffer.from(payloadJson, "utf8").toString("base64url");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(trimmedSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sigBuffer = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(encodedPayload),
  );
  const encodedSig = toBase64Url(new Uint8Array(sigBuffer));
  return `${encodedPayload}.${encodedSig}`;
}

function parseSupabaseUser(raw: unknown): SiteAuthUser | null {
  if (!isRecord(raw) || typeof raw.id !== "string" || !raw.id) return null;
  const email = typeof raw.email === "string" ? raw.email : "";
  const userMeta = isRecord(raw.user_metadata) ? raw.user_metadata : undefined;
  const appMeta = isRecord(raw.app_metadata) ? raw.app_metadata : undefined;
  const nameCandidates: readonly unknown[] = [
    userMeta?.full_name,
    userMeta?.name,
    userMeta?.display_name,
  ];
  const name = nameCandidates.find(
    (candidate): candidate is string =>
      typeof candidate === "string" && candidate.trim().length > 0,
  );
  const avatarCandidates: readonly unknown[] = [
    userMeta?.avatar_url,
    userMeta?.picture,
  ];
  const avatarUrl = avatarCandidates.find(
    (candidate): candidate is string =>
      typeof candidate === "string" && candidate.trim().length > 0,
  );
  const roleCandidates: unknown[] = [];
  if (typeof appMeta?.role === "string") {
    roleCandidates.push(appMeta.role);
  }
  if (Array.isArray(appMeta?.roles)) {
    roleCandidates.push(...appMeta.roles);
  }
  if (typeof raw.role === "string") {
    roleCandidates.push(raw.role);
  }
  const roles = normalizeAllowedRoles(roleCandidates);
  const primaryRole =
    typeof appMeta?.role === "string" && appMeta.role.trim()
      ? appMeta.role.trim().toLowerCase()
      : typeof raw.role === "string" && raw.role.trim()
        ? raw.role.trim().toLowerCase()
        : roles[0];

  return {
    id: raw.id,
    email,
    ...(name ? { name: name.trim() } : {}),
    ...(avatarUrl ? { avatarUrl: avatarUrl.trim() } : {}),
    ...(primaryRole ? { role: primaryRole } : {}),
    ...(roles.length > 0 ? { roles } : {}),
    ...(userMeta ? { metadata: userMeta } : {}),
  };
}

function extractSupabaseErrorMessage(body: unknown, fallback: string): string {
  if (!isRecord(body)) return fallback;
  const candidates: readonly unknown[] = [
    body.error_description,
    body.msg,
    body.message,
    body.error,
  ];
  const msg = candidates.find(
    (entry): entry is string =>
      typeof entry === "string" && entry.trim().length > 0,
  );
  return msg ? msg.trim() : fallback;
}

async function supabaseAuthRequest(
  cfg: ProjectAuthConfig,
  path: string,
  init: {
    readonly method: "GET" | "POST" | "PUT";
    readonly accessToken?: string;
    readonly body?: Record<string, unknown>;
  },
): Promise<{
  readonly ok: boolean;
  readonly status: number;
  readonly data: unknown;
  readonly unavailable?: boolean;
}> {
  if (cfg.provider !== "supabase") {
    return {
      ok: false,
      status: 400,
      data: { message: "This action requires Supabase Auth." },
    };
  }
  const headers: Record<string, string> = {
    apikey: cfg.supabaseAnonKey,
    Accept: "application/json",
  };
  if (init.accessToken) {
    headers.Authorization = `Bearer ${init.accessToken}`;
  }
  if (init.body) {
    headers["Content-Type"] = "application/json";
  }

  let response: Response;
  try {
    response = await fetch(`${cfg.supabaseUrl}${path}`, {
      method: init.method,
      headers,
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
      signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
    });
  } catch {
    return { ok: false, status: 503, data: null, unavailable: true };
  }

  let data: unknown = null;
  try {
    const text = await response.text();
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  return {
    ok: response.ok,
    status: response.status,
    data,
    ...(response.status >= 500 || response.status === 429 ? { unavailable: true } : {}),
  };
}

function parseTokensFromResponse(data: unknown): SupabaseAuthTokens | null {
  if (!isRecord(data) || typeof data.access_token !== "string" || !data.access_token) {
    return null;
  }
  return {
    accessToken: data.access_token,
    ...(typeof data.refresh_token === "string" && data.refresh_token
      ? { refreshToken: data.refresh_token }
      : {}),
    ...(typeof data.expires_in === "number" ? { expiresIn: data.expires_in } : {}),
    user: parseSupabaseUser(data.user),
  };
}

export async function supabaseSignInWithPassword(
  cfg: ProjectAuthConfig,
  email: string,
  password: string,
): Promise<
  | { readonly ok: true; readonly session: SupabaseAuthTokens }
  | { readonly ok: false; readonly status: number; readonly message: string }
> {
  const res = await supabaseAuthRequest(cfg, "/auth/v1/token?grant_type=password", {
    method: "POST",
    body: { email, password },
  });
  if (!res.ok) {
    return {
      ok: false,
      status: res.status === 400 ? 401 : res.status,
      message: extractSupabaseErrorMessage(res.data, "Invalid email or password"),
    };
  }
  const session = parseTokensFromResponse(res.data);
  if (!session) {
    return { ok: false, status: 502, message: "Authentication failed" };
  }
  return { ok: true, session };
}

export async function supabaseSignUp(
  cfg: ProjectAuthConfig,
  email: string,
  password: string,
  name?: string,
  emailRedirectTo?: string,
): Promise<
  | {
      readonly ok: true;
      readonly session: SupabaseAuthTokens | null;
      readonly confirmationRequired: boolean;
    }
  | { readonly ok: false; readonly status: number; readonly message: string }
> {
  const query = emailRedirectTo
    ? `?redirect_to=${encodeURIComponent(emailRedirectTo)}`
    : "";
  const body: Record<string, unknown> = { email, password };
  if (name && name.trim().length > 0) {
    body.data = { full_name: name.trim(), name: name.trim() };
  }
  const res = await supabaseAuthRequest(cfg, `/auth/v1/signup${query}`, {
    method: "POST",
    body,
  });
  if (!res.ok) {
    return {
      ok: false,
      status: res.status >= 400 && res.status < 500 ? res.status : 400,
      message: extractSupabaseErrorMessage(res.data, "Unable to create account"),
    };
  }
  const session = parseTokensFromResponse(res.data);
  return {
    ok: true,
    session,
    confirmationRequired: session === null,
  };
}

export async function supabaseSendMagicLink(
  cfg: ProjectAuthConfig,
  email: string,
  emailRedirectTo?: string,
): Promise<
  | { readonly ok: true }
  | { readonly ok: false; readonly status: number; readonly message: string }
> {
  const query = emailRedirectTo
    ? `?redirect_to=${encodeURIComponent(emailRedirectTo)}`
    : "";
  const res = await supabaseAuthRequest(cfg, `/auth/v1/otp${query}`, {
    method: "POST",
    body: { email, create_user: true },
  });
  if (!res.ok) {
    return {
      ok: false,
      status: res.status >= 400 && res.status < 500 ? res.status : 400,
      message: extractSupabaseErrorMessage(res.data, "Unable to send magic link"),
    };
  }
  return { ok: true };
}

export async function supabaseVerifyOtp(
  cfg: ProjectAuthConfig,
  tokenHash: string,
  type: string,
): Promise<
  | { readonly ok: true; readonly session: SupabaseAuthTokens }
  | { readonly ok: false; readonly status: number; readonly message: string }
> {
  const res = await supabaseAuthRequest(cfg, "/auth/v1/verify", {
    method: "POST",
    body: { token_hash: tokenHash, type },
  });
  if (!res.ok) {
    return {
      ok: false,
      status: 401,
      message: extractSupabaseErrorMessage(res.data, "Invalid or expired link"),
    };
  }
  const session = parseTokensFromResponse(res.data);
  if (!session) {
    return { ok: false, status: 401, message: "Invalid or expired link" };
  }
  return { ok: true, session };
}

type SupabaseUserLookup =
  | { readonly kind: "ok"; readonly user: SiteAuthUser }
  | { readonly kind: "invalid" }
  | { readonly kind: "unavailable" };

async function fetchSupabaseUserLookup(
  cfg: ProjectAuthConfig,
  accessToken: string,
): Promise<SupabaseUserLookup> {
  const res = await supabaseAuthRequest(cfg, "/auth/v1/user", {
    method: "GET",
    accessToken,
  });
  if (!res.ok) {
    return res.unavailable ? { kind: "unavailable" } : { kind: "invalid" };
  }
  const user = parseSupabaseUser(res.data);
  return user ? { kind: "ok", user } : { kind: "invalid" };
}

export async function supabaseGetUser(
  cfg: ProjectAuthConfig,
  accessToken: string,
): Promise<SiteAuthUser | null> {
  const lookup = await fetchSupabaseUserLookup(cfg, accessToken);
  return lookup.kind === "ok" ? lookup.user : null;
}

export function buildSupabaseOAuthAuthorizeUrl(
  cfg: ProjectAuthConfig,
  provider: OAuthProvider,
  callbackUrl: string,
  codeChallenge: string,
): string {
  if (cfg.provider !== "supabase") {
    return "";
  }
  const params = new URLSearchParams({
    provider,
    redirect_to: callbackUrl,
    code_challenge: codeChallenge,
    code_challenge_method: "s256",
  });
  return `${cfg.supabaseUrl}/auth/v1/authorize?${params.toString()}`;
}

export async function supabaseExchangeCodeForSession(
  cfg: ProjectAuthConfig,
  authCode: string,
  codeVerifier: string,
): Promise<
  | { readonly ok: true; readonly session: SupabaseAuthTokens }
  | { readonly ok: false; readonly status: number; readonly message: string }
> {
  const res = await supabaseAuthRequest(cfg, "/auth/v1/token?grant_type=pkce", {
    method: "POST",
    body: {
      auth_code: authCode,
      code_verifier: codeVerifier,
    },
  });
  if (!res.ok) {
    return {
      ok: false,
      status: 401,
      message: extractSupabaseErrorMessage(
        res.data,
        "OAuth sign-in expired or failed. Please try again.",
      ),
    };
  }
  const session = parseTokensFromResponse(res.data);
  if (!session) {
    return { ok: false, status: 502, message: "Authentication failed" };
  }
  return { ok: true, session };
}

export async function supabaseSendPasswordReset(
  cfg: ProjectAuthConfig,
  email: string,
  emailRedirectTo?: string,
): Promise<
  | { readonly ok: true }
  | { readonly ok: false; readonly status: number; readonly message: string }
> {
  const query = emailRedirectTo
    ? `?redirect_to=${encodeURIComponent(emailRedirectTo)}`
    : "";
  const res = await supabaseAuthRequest(cfg, `/auth/v1/recover${query}`, {
    method: "POST",
    body: { email },
  });
  if (!res.ok) {
    return {
      ok: false,
      status: res.status >= 400 && res.status < 500 ? res.status : 400,
      message: extractSupabaseErrorMessage(
        res.data,
        "Unable to send password reset email",
      ),
    };
  }
  return { ok: true };
}

export interface SupabaseUserUpdateInput {
  readonly password?: string;
  readonly email?: string;
  readonly data?: {
    readonly full_name?: string;
    readonly name?: string;
    readonly avatar_url?: string;
  };
  readonly emailRedirectTo?: string;
}

export async function supabaseUpdateUser(
  cfg: ProjectAuthConfig,
  accessToken: string,
  update: SupabaseUserUpdateInput,
): Promise<
  | { readonly ok: true; readonly user: SiteAuthUser | null }
  | { readonly ok: false; readonly status: number; readonly message: string }
> {
  const body: Record<string, unknown> = {};
  if (update.password !== undefined) {
    body.password = update.password;
  }
  if (update.email !== undefined) {
    body.email = update.email;
  }
  if (update.data !== undefined) {
    body.data = update.data;
  }
  const query = update.emailRedirectTo
    ? `?redirect_to=${encodeURIComponent(update.emailRedirectTo)}`
    : "";
  const res = await supabaseAuthRequest(cfg, `/auth/v1/user${query}`, {
    method: "PUT",
    accessToken,
    body,
  });
  if (!res.ok) {
    return {
      ok: false,
      status: res.status >= 400 && res.status < 500 ? res.status : 400,
      message: extractSupabaseErrorMessage(
        res.data,
        "Unable to update account",
      ),
    };
  }
  const directUser = parseSupabaseUser(res.data);
  const nestedUser =
    !directUser && isRecord(res.data) ? parseSupabaseUser(res.data.user) : null;
  return { ok: true, user: directUser ?? nestedUser };
}

type SupabaseRefreshLookup =
  | { readonly kind: "ok"; readonly session: SupabaseAuthTokens }
  | { readonly kind: "invalid" }
  | { readonly kind: "unavailable" };

async function fetchSupabaseRefreshLookup(
  cfg: ProjectAuthConfig,
  refreshToken: string,
): Promise<SupabaseRefreshLookup> {
  const res = await supabaseAuthRequest(
    cfg,
    "/auth/v1/token?grant_type=refresh_token",
    {
      method: "POST",
      body: { refresh_token: refreshToken },
    },
  );
  if (!res.ok) {
    return res.unavailable ? { kind: "unavailable" } : { kind: "invalid" };
  }
  const parsed = parseTokensFromResponse(res.data);
  return parsed ? { kind: "ok", session: parsed } : { kind: "invalid" };
}

export async function supabaseRefreshSession(
  cfg: ProjectAuthConfig,
  refreshToken: string,
): Promise<SupabaseAuthTokens | null> {
  const lookup = await fetchSupabaseRefreshLookup(cfg, refreshToken);
  return lookup.kind === "ok" ? lookup.session : null;
}

export async function supabaseSignOut(
  cfg: ProjectAuthConfig,
  accessToken: string,
): Promise<void> {
  try {
    await supabaseAuthRequest(cfg, "/auth/v1/logout", {
      method: "POST",
      accessToken,
    });
  } catch {
    return;
  }
}

export async function supabaseTestConnection(
  cfg: ProjectAuthConfig,
): Promise<
  | {
      readonly ok: true;
      readonly emailEnabled: boolean;
      readonly signupEnabled: boolean;
    }
  | { readonly ok: false; readonly message: string }
> {
  try {
    const res = await supabaseAuthRequest(cfg, "/auth/v1/settings", {
      method: "GET",
    });
    if (!res.ok) {
      return {
        ok: false,
        message: extractSupabaseErrorMessage(
          res.data,
          `Supabase responded with HTTP ${res.status}`,
        ),
      };
    }
    const external =
      isRecord(res.data) && isRecord(res.data.external)
        ? res.data.external
        : undefined;
    const disableSignup =
      isRecord(res.data) && res.data.disable_signup === true;
    return {
      ok: true,
      emailEnabled: external?.email !== false,
      signupEnabled: !disableSignup,
    };
  } catch {
    return {
      ok: false,
      message: "Could not reach Supabase Auth endpoint",
    };
  }
}

export type AuthenticatedCookieSession =
  | {
      readonly ok: true;
      readonly accessToken: string;
      readonly user: SiteAuthUser;
      readonly setCookieHeader?: string;
    }
  | {
      readonly ok: false;
      readonly setCookieHeader?: string;
      readonly transientError?: boolean;
    };

export async function resolveAuthenticatedSession(
  cfg: ProjectAuthConfig,
  projectId: string,
  cookieHeader: string | undefined | null,
  secure: boolean,
): Promise<AuthenticatedCookieSession> {
  const rawCookie = readCookieFromHeader(cookieHeader, safeCookieName(projectId));
  if (!rawCookie) return { ok: false };

  const stored = decodeCookieValue(rawCookie);
  if (!stored) {
    return {
      ok: false,
      setCookieHeader: buildClearSessionCookie(projectId, secure),
    };
  }

  if (cfg.provider === "webbuilder") {
    const nativeLookup = await nativeGetUserLookup(
      cfg.apiBaseUrl ?? "",
      projectId,
      stored.a,
    );
    if (nativeLookup.kind === "ok") {
      return { ok: true, accessToken: stored.a, user: nativeLookup.user };
    }
    if (nativeLookup.kind === "unavailable") {
      return { ok: false, transientError: true };
    }
    return {
      ok: false,
      setCookieHeader: buildClearSessionCookie(projectId, secure),
    };
  }

  const userLookup = await fetchSupabaseUserLookup(cfg, stored.a);
  if (userLookup.kind === "ok") {
    return { ok: true, accessToken: stored.a, user: userLookup.user };
  }
  if (userLookup.kind === "unavailable") {
    return { ok: false, transientError: true };
  }

  if (stored.r) {
    const refreshedLookup = await fetchSupabaseRefreshLookup(cfg, stored.r);
    if (refreshedLookup.kind === "unavailable") {
      return { ok: false, transientError: true };
    }
    if (refreshedLookup.kind === "ok") {
      const refreshed = refreshedLookup.session;
      const verifiedLookup = refreshed.user
        ? { kind: "ok" as const, user: refreshed.user }
        : await fetchSupabaseUserLookup(cfg, refreshed.accessToken);
      if (verifiedLookup.kind === "ok") {
        return {
          ok: true,
          accessToken: refreshed.accessToken,
          user: verifiedLookup.user,
          setCookieHeader: buildSessionSetCookie(projectId, refreshed, secure),
        };
      }
      if (verifiedLookup.kind === "unavailable") {
        return { ok: false, transientError: true };
      }
    }
  }

  return {
    ok: false,
    setCookieHeader: buildClearSessionCookie(projectId, secure),
  };
}

export async function resolveSiteSessionFromCookie(
  cfg: ProjectAuthConfig,
  projectId: string,
  cookieHeader: string | undefined | null,
  secure: boolean,
): Promise<{
  readonly user: SiteAuthUser | null;
  readonly accessToken?: string;
  readonly setCookieHeader?: string;
  readonly transientError?: boolean;
}> {
  const resolved = await resolveAuthenticatedSession(
    cfg,
    projectId,
    cookieHeader,
    secure,
  );
  if (resolved.ok) {
    return {
      user: resolved.user,
      accessToken: resolved.accessToken,
      ...(resolved.setCookieHeader
        ? { setCookieHeader: resolved.setCookieHeader }
        : {}),
    };
  }
  return {
    user: null,
    ...(resolved.setCookieHeader
      ? { setCookieHeader: resolved.setCookieHeader }
      : {}),
    ...(resolved.transientError ? { transientError: true } : {}),
  };
}

export function extractAccessTokenFromCookieHeader(
  cookieHeader: string | undefined | null,
  projectId: string,
): string | null {
  const rawCookie = readCookieFromHeader(cookieHeader, safeCookieName(projectId));
  if (!rawCookie) return null;
  return decodeCookieValue(rawCookie)?.a ?? null;
}

export async function resolveProjectAuthConfig(
  fetchPublic: () => Promise<{ readonly authConfig?: unknown }>,
  fetchDraft?: () => Promise<{ readonly authConfig?: unknown } | null>,
): Promise<ProjectAuthConfig | null> {
  if (fetchDraft) {
    try {
      const draft = await fetchDraft();
      if (draft) {
        return parseProjectAuthConfig(draft.authConfig);
      }
    } catch {
      // ignore unavailable draft session and inspect published config below
    }
  }

  try {
    const project = await fetchPublic();
    return parseProjectAuthConfig(project.authConfig);
  } catch {
    return null;
  }
}

export function buildMagicLinkCallbackUrl(
  request: Request,
  projectId: string,
  nextPath: string,
): string {
  const origin = requestOriginOf(request);
  const safeNext = sanitizeRedirectPath(nextPath, "/");
  return `${origin}/api/site-auth/callback?projectId=${encodeURIComponent(projectId)}&next=${encodeURIComponent(safeNext)}`;
}
