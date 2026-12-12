import type { SiteAuthUser } from "../lib/site-auth";
import type { SupabaseAuthTokens } from "./supabase-site-auth";

const NATIVE_AUTH_TIMEOUT_MS = 10_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function readString(obj: Record<string, unknown>, key: string): string | undefined {
  const v = obj[key];
  return typeof v === "string" ? v : undefined;
}

function readErrorMessage(data: unknown, fallback: string): string {
  if (isRecord(data)) {
    const err = readString(data, "error") ?? readString(data, "message");
    if (err && err.trim()) return err.trim();
  }
  return fallback;
}

function parseNativeUser(raw: unknown): SiteAuthUser | null {
  if (!isRecord(raw)) return null;
  const id = readString(raw, "id");
  const email = readString(raw, "email");
  if (!id || !email) return null;
  const name = readString(raw, "name");
  const role = readString(raw, "role");
  const rawRoles = Array.isArray(raw.roles)
    ? raw.roles.filter((r): r is string => typeof r === "string" && r.trim().length > 0)
    : undefined;
  return {
    id,
    email,
    ...(name ? { name } : {}),
    ...(role ? { role } : {}),
    ...(rawRoles && rawRoles.length > 0 ? { roles: rawRoles } : {}),
  };
}

function parseNativeSession(data: unknown): SupabaseAuthTokens | null {
  if (!isRecord(data)) return null;
  const accessToken = readString(data, "accessToken");
  if (!accessToken) return null;
  const expiresIn = typeof data.expiresIn === "number" ? data.expiresIn : undefined;
  const user = parseNativeUser(data.user);
  return {
    accessToken,
    ...(expiresIn !== undefined ? { expiresIn } : {}),
    user,
  };
}

async function nativeAuthFetch(
  apiBaseUrl: string,
  path: string,
  init: {
    readonly method: "GET" | "POST" | "PATCH";
    readonly accessToken?: string;
    readonly body?: Readonly<Record<string, unknown>>;
  },
): Promise<{
  readonly ok: boolean;
  readonly status: number;
  readonly data: unknown;
  readonly unavailable?: boolean;
}> {
  const base = apiBaseUrl.replace(/\/+$/, "");
  const headers: Record<string, string> = { Accept: "application/json" };
  if (init.accessToken) {
    headers["X-Site-Auth-Token"] = init.accessToken;
  }
  if (init.body) {
    headers["Content-Type"] = "application/json";
  }
  try {
    const response = await fetch(`${base}${path}`, {
      method: init.method,
      headers,
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
      signal: AbortSignal.timeout(NATIVE_AUTH_TIMEOUT_MS),
    });
    const text = await response.text();
    let data: unknown = null;
    try {
      data = text ? (JSON.parse(text) as unknown) : null;
    } catch {
      data = null;
    }
    return {
      ok: response.ok,
      status: response.status,
      data,
      ...(response.status >= 500 ? { unavailable: true } : {}),
    };
  } catch {
    return { ok: false, status: 503, data: null, unavailable: true };
  }
}

export async function nativeSignInWithPassword(
  apiBaseUrl: string,
  projectId: string,
  email: string,
  password: string,
): Promise<
  | { readonly ok: true; readonly session: SupabaseAuthTokens }
  | { readonly ok: false; readonly status: number; readonly message: string }
> {
  const res = await nativeAuthFetch(
    apiBaseUrl,
    `/api/v1/public/projects/${encodeURIComponent(projectId)}/site-auth/login`,
    { method: "POST", body: { email, password } },
  );
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      message: readErrorMessage(res.data, "Invalid email or password"),
    };
  }
  const session = parseNativeSession(res.data);
  if (!session) {
    return { ok: false, status: 502, message: "Authentication failed" };
  }
  return { ok: true, session };
}

export async function nativeSignUp(
  apiBaseUrl: string,
  projectId: string,
  email: string,
  password: string,
  name?: string,
  callbackUrl?: string,
): Promise<
  | {
      readonly ok: true;
      readonly session: SupabaseAuthTokens | null;
      readonly confirmationRequired: boolean;
    }
  | { readonly ok: false; readonly status: number; readonly message: string }
> {
  const res = await nativeAuthFetch(
    apiBaseUrl,
    `/api/v1/public/projects/${encodeURIComponent(projectId)}/site-auth/signup`,
    {
      method: "POST",
      body: {
        email,
        password,
        ...(name ? { name } : {}),
        ...(callbackUrl ? { callbackUrl } : {}),
      },
    },
  );
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      message: readErrorMessage(res.data, "Unable to create account"),
    };
  }
  const confirmationRequired =
    isRecord(res.data) && res.data.confirmationRequired === true;
  if (confirmationRequired) {
    return { ok: true, session: null, confirmationRequired: true };
  }
  const session = parseNativeSession(res.data);
  if (!session) {
    return {
      ok: false,
      status: 502,
      message: "Account created, but session could not be initialized",
    };
  }
  return { ok: true, session, confirmationRequired: false };
}

export async function nativeVerifyEmail(
  apiBaseUrl: string,
  projectId: string,
  token: string,
): Promise<
  | { readonly ok: true; readonly session: SupabaseAuthTokens }
  | { readonly ok: false; readonly status: number; readonly message: string }
> {
  const res = await nativeAuthFetch(
    apiBaseUrl,
    `/api/v1/public/projects/${encodeURIComponent(projectId)}/site-auth/verify-email`,
    { method: "POST", body: { token } },
  );
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      message: readErrorMessage(res.data, "Confirmation link is invalid or has expired"),
    };
  }
  const session = parseNativeSession(res.data);
  if (!session) {
    return { ok: false, status: 502, message: "Email confirmed, but session failed" };
  }
  return { ok: true, session };
}

export async function nativeResendVerification(
  apiBaseUrl: string,
  projectId: string,
  email: string,
  callbackUrl?: string,
): Promise<
  | { readonly ok: true }
  | { readonly ok: false; readonly status: number; readonly message: string }
> {
  const res = await nativeAuthFetch(
    apiBaseUrl,
    `/api/v1/public/projects/${encodeURIComponent(projectId)}/site-auth/resend-verification`,
    {
      method: "POST",
      body: { email, ...(callbackUrl ? { callbackUrl } : {}) },
    },
  );
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      message: readErrorMessage(res.data, "Unable to resend confirmation email"),
    };
  }
  return { ok: true };
}

export async function nativeGetUserLookup(
  apiBaseUrl: string,
  projectId: string,
  accessToken: string,
): Promise<
  | { readonly kind: "ok"; readonly user: SiteAuthUser }
  | { readonly kind: "invalid" }
  | { readonly kind: "unavailable" }
> {
  const res = await nativeAuthFetch(
    apiBaseUrl,
    `/api/v1/public/projects/${encodeURIComponent(projectId)}/site-auth/me`,
    { method: "GET", accessToken },
  );
  if (!res.ok) {
    return res.unavailable ? { kind: "unavailable" } : { kind: "invalid" };
  }
  const user = isRecord(res.data) ? parseNativeUser(res.data.user) : null;
  return user ? { kind: "ok", user } : { kind: "invalid" };
}

export async function nativeUpdateProfile(
  apiBaseUrl: string,
  projectId: string,
  accessToken: string,
  updates: { readonly name?: string; readonly email?: string },
): Promise<
  | { readonly ok: true; readonly session: SupabaseAuthTokens }
  | { readonly ok: false; readonly status: number; readonly message: string }
> {
  const res = await nativeAuthFetch(
    apiBaseUrl,
    `/api/v1/public/projects/${encodeURIComponent(projectId)}/site-auth/me`,
    { method: "PATCH", accessToken, body: updates },
  );
  if (!res.ok) {
    return { ok: false, status: res.status, message: readErrorMessage(res.data, "Unable to update profile") };
  }
  const session = parseNativeSession(res.data);
  if (!session) {
    return { ok: false, status: 502, message: "Profile updated, but session failed" };
  }
  return { ok: true, session };
}

export async function nativeChangePassword(
  apiBaseUrl: string,
  projectId: string,
  accessToken: string,
  currentPassword: string,
  newPassword: string,
): Promise<
  | { readonly ok: true; readonly session: SupabaseAuthTokens | null }
  | { readonly ok: false; readonly status: number; readonly message: string }
> {
  const res = await nativeAuthFetch(
    apiBaseUrl,
    `/api/v1/public/projects/${encodeURIComponent(projectId)}/site-auth/change-password`,
    { method: "POST", accessToken, body: { currentPassword, newPassword } },
  );
  if (!res.ok) {
    return { ok: false, status: res.status, message: readErrorMessage(res.data, "Unable to update password") };
  }
  return { ok: true, session: parseNativeSession(res.data) };
}
