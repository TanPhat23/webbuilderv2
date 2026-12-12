import { buildSiteHref, type SiteRoutingMode } from "./site-routing";
import { replacePlaceholders } from "../elements/lib/replacePlaceholders";

export const OAUTH_PROVIDERS = [
  "google",
  "github",
  "discord",
  "apple",
  "facebook",
  "twitter",
  "linkedin_oidc",
] as const;

export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

export const OAUTH_PROVIDER_LABELS: Readonly<Record<OAuthProvider, string>> = {
  google: "Google",
  github: "GitHub",
  discord: "Discord",
  apple: "Apple",
  facebook: "Facebook",
  twitter: "X (Twitter)",
  linkedin_oidc: "LinkedIn",
};

const OAUTH_PROVIDER_SET = new Set<string>(OAUTH_PROVIDERS);
const VALID_ROLE_PATTERN = /^[a-z0-9_:-]{1,64}$/;

export function isOAuthProvider(value: string): value is OAuthProvider {
  return OAUTH_PROVIDER_SET.has(value);
}

export function parseOAuthProviders(raw: unknown): OAuthProvider[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<OAuthProvider>();
  const out: OAuthProvider[] = [];
  for (const entry of raw) {
    if (typeof entry !== "string") continue;
    const clean = entry.trim().toLowerCase();
    if (!isOAuthProvider(clean) || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

export function normalizeAllowedRoles(raw: unknown): string[] {
  const entries: unknown[] = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(",")
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of entries) {
    if (typeof entry !== "string") continue;
    const clean = entry.trim().toLowerCase();
    if (!clean || !VALID_ROLE_PATTERN.test(clean) || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 20) break;
  }
  return out;
}

export type AuthVisibility = "always" | "authenticated" | "guest" | "roles";
export type FormAuthAction =
  | "login"
  | "signup"
  | "magic-link"
  | "logout"
  | "forgot-password"
  | "reset-password"
  | "update-profile"
  | "change-password";

export interface SupabaseProjectAuthConfig {
  readonly provider: "supabase";
  readonly supabaseUrl: string;
  readonly supabaseAnonKey: string;
  readonly loginPath?: string;
  readonly afterLoginPath?: string;
  readonly resetPasswordPath?: string;
  readonly oauthProviders?: readonly OAuthProvider[];
  readonly siteBasePath?: string;
}

export interface WebBuilderProjectAuthConfig {
  readonly provider: "webbuilder";
  readonly apiBaseUrl?: string;
  readonly loginPath?: string;
  readonly afterLoginPath?: string;
  readonly resetPasswordPath?: string;
  readonly oauthProviders?: readonly OAuthProvider[];
  readonly requireEmailConfirmation?: boolean;
  readonly siteBasePath?: string;
}

export type ProjectAuthConfig = SupabaseProjectAuthConfig | WebBuilderProjectAuthConfig;

export interface SiteAuthUser {
  readonly id: string;
  readonly email: string;
  readonly name?: string;
  readonly avatarUrl?: string;
  readonly role?: string;
  readonly roles?: readonly string[];
  readonly metadata?: Readonly<Record<string, unknown>>;
}

const VALID_SUPABASE_HOST = /^[a-z0-9][a-z0-9-]{0,62}\.supabase\.(?:co|in)$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function decodeBase64UrlToString(segment: string): string | null {
  try {
    const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(
      normalized.length + ((4 - (normalized.length % 4)) % 4),
      "=",
    );
    if (typeof atob === "function") {
      return atob(padded);
    }
    return Buffer.from(padded, "base64").toString("utf8");
  } catch {
    return null;
  }
}

export function isSupabaseServiceRoleKey(key: string): boolean {
  const trimmed = key.trim();
  if (trimmed.startsWith("sb_secret_")) return true;
  const parts = trimmed.split(".");
  if (parts.length !== 3) return false;
  const decoded = decodeBase64UrlToString(parts[1] ?? "");
  if (!decoded) return false;
  try {
    const parsed: unknown = JSON.parse(decoded);
    if (!isRecord(parsed)) return false;
    return (
      typeof parsed.role === "string" &&
      parsed.role.toLowerCase() === "service_role"
    );
  } catch {
    return false;
  }
}

export function validateSupabaseUrl(
  raw: string,
):
  | { readonly valid: true; readonly normalized: string }
  | { readonly valid: false; readonly error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: "Supabase Project URL is required" };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: "Supabase URL must be a valid https://<project>.supabase.co URL",
    };
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.username !== "" ||
    parsed.password !== "" ||
    parsed.port !== "" ||
    parsed.search !== "" ||
    parsed.hash !== "" ||
    (parsed.pathname !== "" && parsed.pathname !== "/")
  ) {
    return {
      valid: false,
      error:
        "Supabase URL must be https://<project>.supabase.co with no path, port, or query",
    };
  }
  const host = parsed.hostname.toLowerCase();
  if (!VALID_SUPABASE_HOST.test(host)) {
    return {
      valid: false,
      error: "Supabase URL must point to a *.supabase.co or *.supabase.in host",
    };
  }
  return { valid: true, normalized: `https://${host}` };
}

export function validateSupabaseAnonKey(
  raw: string,
):
  | { readonly valid: true; readonly normalized: string }
  | { readonly valid: false; readonly error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: "Supabase Publishable / Anon Key is required" };
  }
  if (trimmed.length > 1024 || /\s/.test(trimmed)) {
    return {
      valid: false,
      error: "Supabase key must be 1024 characters or fewer with no whitespace",
    };
  }
  if (isSupabaseServiceRoleKey(trimmed)) {
    return {
      valid: false,
      error:
        "Never use a Supabase secret or service_role key here — use the public anon or publishable key",
    };
  }
  return { valid: true, normalized: trimmed };
}

export function sanitizeRedirectPath(
  raw: string | null | undefined,
  fallback = "/",
): string {
  const safeFallback =
    fallback.startsWith("/") && !fallback.startsWith("//") ? fallback : "/";
  if (typeof raw !== "string") return safeFallback;
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.length > 512 ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    /[\\\r\n\t]/.test(trimmed)
  ) {
    return safeFallback;
  }
  return trimmed;
}

export function parseProjectAuthConfig(raw: unknown): ProjectAuthConfig | null {
  if (!isRecord(raw)) return null;

  const loginPath = sanitizeRedirectPath(
    typeof raw.loginPath === "string" ? raw.loginPath : "/login",
    "/login",
  );
  const afterLoginPath = sanitizeRedirectPath(
    typeof raw.afterLoginPath === "string" ? raw.afterLoginPath : "/",
    "/",
  );
  const resetPasswordPath = sanitizeRedirectPath(
    typeof raw.resetPasswordPath === "string"
      ? raw.resetPasswordPath
      : "/reset-password",
    "/reset-password",
  );

  if (raw.provider === "webbuilder") {
    const requireEmailConfirmation = raw.requireEmailConfirmation === true;
    return {
      provider: "webbuilder",
      loginPath,
      afterLoginPath,
      resetPasswordPath,
      ...(requireEmailConfirmation ? { requireEmailConfirmation: true } : {}),
    };
  }

  if (raw.provider !== "supabase") return null;
  if (typeof raw.supabaseUrl !== "string" || typeof raw.supabaseAnonKey !== "string") {
    return null;
  }
  const checkedUrl = validateSupabaseUrl(raw.supabaseUrl);
  const checkedKey = validateSupabaseAnonKey(raw.supabaseAnonKey);
  if (!checkedUrl.valid || !checkedKey.valid) return null;

  const oauthProviders = parseOAuthProviders(raw.oauthProviders);

  return {
    provider: "supabase",
    supabaseUrl: checkedUrl.normalized,
    supabaseAnonKey: checkedKey.normalized,
    loginPath,
    afterLoginPath,
    resetPasswordPath,
    ...(oauthProviders.length > 0 ? { oauthProviders } : {}),
  };
}

export function validateAvatarUrl(
  raw: string,
):
  | { readonly valid: true; readonly normalized: string }
  | { readonly valid: false; readonly error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, normalized: "" };
  }
  if (trimmed.length > 2048 || /[\r\n\t]/.test(trimmed)) {
    return {
      valid: false,
      error: "Avatar URL must be 2048 characters or fewer",
    };
  }
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return { valid: true, normalized: trimmed };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: "Avatar URL must be a valid https://, http://, or / path",
    };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return {
      valid: false,
      error: "Avatar URL must use https://, http://, or a relative / path",
    };
  }
  return { valid: true, normalized: parsed.toString() };
}

export function resolveInputDefaultValue(
  raw: string | number | undefined,
  data: unknown,
  user?: SiteAuthUser | null,
): string | number {
  if (typeof raw !== "string") {
    return raw ?? "";
  }
  if (!raw.includes("{{")) {
    return raw;
  }
  const dataRecord = isRecord(data) ? data : {};
  const mergedData: Record<string, unknown> = user
    ? { ...dataRecord, user }
    : dataRecord;
  const replaced = replacePlaceholders(raw, mergedData);
  return replaced.replace(/\{\{\s*user\.[^}]+\}\}/g, "");
}

export function isSafeRedirectHref(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || /^[\x00-\x20]/.test(trimmed)) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.startsWith("/\\")) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function buildLoginRedirectHref(
  mode: SiteRoutingMode,
  loginPath: string | undefined,
  requestedPath: string,
): string {
  const safeLogin = sanitizeRedirectPath(loginPath, "/login");
  const targetLoginHref = buildSiteHref(mode, safeLogin);
  const safeNext = sanitizeRedirectPath(requestedPath, "/");
  const nextHref = buildSiteHref(mode, safeNext);

  if (targetLoginHref === nextHref) {
    return targetLoginHref;
  }
  return `${targetLoginHref}?next=${encodeURIComponent(nextHref)}`;
}

export function resolveClientNextPath(opts: {
  readonly queryNext?: string | null;
  readonly configuredRedirect?: string;
  readonly defaultHome: string;
}): string {
  return sanitizeRedirectPath(
    opts.queryNext || opts.configuredRedirect,
    opts.defaultHome,
  );
}

export function getUserRoles(
  user: SiteAuthUser | null | undefined,
): string[] {
  if (!user) return [];
  const candidates: string[] = [];
  if (typeof user.role === "string" && user.role.trim()) {
    candidates.push(user.role);
  }
  if (Array.isArray(user.roles)) {
    for (const r of user.roles) {
      if (typeof r === "string" && r.trim()) {
        candidates.push(r);
      }
    }
  }
  return normalizeAllowedRoles(candidates);
}

export function hasAnyRequiredRole(
  user: SiteAuthUser | null | undefined,
  allowedRoles: readonly string[] | undefined,
): boolean {
  const required = normalizeAllowedRoles(allowedRoles);
  if (required.length === 0) {
    return Boolean(user);
  }
  const userRoles = new Set(getUserRoles(user));
  return required.some((role) => userRoles.has(role));
}

export function isPageAuthProtected(page: {
  readonly requireAuth?: boolean | null;
  readonly allowedRoles?: readonly string[] | null;
}): boolean {
  return (
    Boolean(page.requireAuth) || normalizeAllowedRoles(page.allowedRoles).length > 0
  );
}

/**
 * Resolves page auth when the project lacks a valid Supabase Auth config.
 * Protected pages fail closed rather than exposing gated content.
 */
export function resolveMissingAuthConfigOutcome(page: {
  readonly requireAuth?: boolean | null;
  readonly allowedRoles?: readonly string[] | null;
}): { readonly user: null; readonly forbidden?: true } {
  if (isPageAuthProtected(page)) {
    return { user: null, forbidden: true };
  }
  return { user: null };
}

export function shouldRenderForAuthVisibility(
  visibility: unknown,
  userOrAuthed: boolean | SiteAuthUser | null | undefined,
  allowedRoles?: readonly string[],
): boolean {
  const user =
    typeof userOrAuthed === "boolean" ? null : (userOrAuthed ?? null);
  const isAuthenticated =
    typeof userOrAuthed === "boolean" ? userOrAuthed : Boolean(user);

  if (visibility === "guest") return !isAuthenticated;
  if (visibility === "authenticated" || visibility === "roles") {
    if (!isAuthenticated) return false;
    const required = normalizeAllowedRoles(allowedRoles);
    if (required.length === 0) {
      return visibility === "authenticated";
    }
    return user ? hasAnyRequiredRole(user, required) : false;
  }
  return true;
}

export function readElementAuthVisibility(
  settings: unknown,
): AuthVisibility | undefined {
  if (!isRecord(settings)) return undefined;
  const raw = settings.authVisibility;
  if (
    raw === "always" ||
    raw === "authenticated" ||
    raw === "guest" ||
    raw === "roles"
  ) {
    return raw;
  }
  return undefined;
}

export function readElementAuthRoles(settings: unknown): string[] {
  if (!isRecord(settings)) return [];
  return normalizeAllowedRoles(settings.authRoles);
}
