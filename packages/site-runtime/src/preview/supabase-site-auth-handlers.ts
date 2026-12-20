import { z } from "zod";
import {
  isOAuthProvider,
  sanitizeRedirectPath,
  validateAvatarUrl,
  type ProjectAuthConfig,
} from "../lib/site-auth";
import { buildSiteHref } from "../lib/site-routing";
import {
  buildCallbackCsrfSetCookie,
  buildClearCallbackCsrfCookie,
  buildClearPkceCookie,
  buildClearSessionCookie,
  buildMagicLinkCallbackUrl,
  buildPkceSetCookie,
  buildSessionSetCookie,
  buildSupabaseOAuthAuthorizeUrl,
  checkAuthRateLimit,
  extractAccessTokenFromCookieHeader,
  generateCallbackCsrfNonce,
  generatePkcePair,
  isSecureRequest,
  readCookieFromHeader,
  requestOriginOf,
  resolveAuthenticatedSession,
  safeCallbackCsrfCookieName,
  safePkceCookieName,
  supabaseExchangeCodeForSession,
  supabaseGetUser,
  supabaseSendMagicLink,
  supabaseSendPasswordReset,
  supabaseSignInWithPassword,
  supabaseSignOut,
  supabaseSignUp,
  supabaseUpdateUser,
  supabaseVerifyOtp,
  verifySameOriginRequest,
  type AuthenticatedCookieSession,
} from "./supabase-site-auth";
import {
  nativeChangePassword,
  nativeSignInWithPassword,
  nativeSignUp,
  nativeUpdateProfile,
  nativeVerifyEmail,
} from "./native-site-auth";

export type ProjectAuthConfigLoader = (
  projectId: string,
  request: Request,
) => Promise<ProjectAuthConfig | null>;

const LoginSchema = z.object({
  projectId: z.string().min(1).max(255),
  email: z.string().trim().email("Please enter a valid email address").max(320),
  password: z.string().min(1, "Password is required").max(512),
  next: z.string().max(512).optional(),
});

const SignupSchema = z.object({
  projectId: z.string().min(1).max(255),
  email: z.string().trim().email("Please enter a valid email address").max(320),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .max(512),
  name: z.string().trim().max(160).optional(),
  next: z.string().max(512).optional(),
});

const MagicLinkSchema = z.object({
  projectId: z.string().min(1).max(255),
  email: z.string().trim().email("Please enter a valid email address").max(320),
  next: z.string().max(512).optional(),
});

const LogoutSchema = z.object({
  projectId: z.string().min(1).max(255),
});

const SessionHandoffSchema = z.object({
  projectId: z.string().min(1).max(255),
  accessToken: z.string().min(10).max(4096),
  refreshToken: z.string().max(4096).optional(),
  expiresIn: z.number().int().positive().max(86400 * 30).optional(),
  next: z.string().max(512).optional(),
});

const ForgotPasswordSchema = z.object({
  projectId: z.string().min(1).max(255),
  email: z.string().trim().email("Please enter a valid email address").max(320),
  next: z.string().max(512).optional(),
  isPreview: z.boolean().optional(),
});

const ResetPasswordSchema = z.object({
  projectId: z.string().min(1).max(255),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .max(512),
  confirmPassword: z.string().max(512).optional(),
  next: z.string().max(512).optional(),
});

const UpdateProfileSchema = z.object({
  projectId: z.string().min(1).max(255),
  name: z.string().trim().max(160).optional(),
  avatarUrl: z.string().trim().max(2048).optional(),
  email: z.string().trim().max(320).optional(),
  next: z.string().max(512).optional(),
});

const ChangePasswordSchema = z.object({
  projectId: z.string().min(1).max(255),
  currentPassword: z
    .string()
    .min(1, "Current password is required")
    .max(512),
  newPassword: z
    .string()
    .min(6, "New password must be at least 6 characters")
    .max(512),
  confirmPassword: z.string().max(512).optional(),
});

const EmailSchema = z.string().trim().email("Please enter a valid email address").max(320);

function noStoreHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    "Cache-Control": "private, no-store",
    ...extra,
  };
}

function jsonOk(
  body: unknown,
  extraHeaders?: Record<string, string>,
): Response {
  return Response.json(body, {
    status: 200,
    headers: noStoreHeaders(extraHeaders),
  });
}

function jsonError(
  message: string,
  status: number,
  extraHeaders?: Record<string, string>,
): Response {
  return Response.json(
    { error: message },
    { status, headers: noStoreHeaders(extraHeaders) },
  );
}

function textError(
  message: string,
  status: number,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(message, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      ...noStoreHeaders(extraHeaders),
    },
  });
}

type ParsedJsonBody<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly response: Response };

async function parseJsonRequest<T>(
  request: Request,
  schema: z.ZodType<T>,
  invalidMessage: string,
): Promise<ParsedJsonBody<T>> {
  if (!verifySameOriginRequest(request)) {
    return {
      ok: false,
      response: jsonError("Cross-site requests are not allowed", 403),
    };
  }
  try {
    const raw: unknown = await request.json();
    const checked = schema.safeParse(raw);
    if (!checked.success) {
      return {
        ok: false,
        response: jsonError(
          checked.error.issues[0]?.message ?? invalidMessage,
          400,
        ),
      };
    }
    return { ok: true, data: checked.data };
  } catch {
    return {
      ok: false,
      response: jsonError("Invalid JSON payload", 400),
    };
  }
}

type PreparedAuthRequest<T extends { readonly projectId: string }> =
  | { readonly ok: true; readonly data: T; readonly cfg: ProjectAuthConfig }
  | { readonly ok: false; readonly response: Response };

async function prepareAuthRequest<T extends { readonly projectId: string }>(
  request: Request,
  action: string,
  schema: z.ZodType<T>,
  loadConfig: ProjectAuthConfigLoader,
  invalidMessage: string,
  rateLimitMessage = "Too many requests. Please try again shortly.",
): Promise<PreparedAuthRequest<T>> {
  const parsed = await parseJsonRequest(request, schema, invalidMessage);
  if (!parsed.ok) return parsed;

  if (!checkAuthRateLimit(request, parsed.data.projectId, action)) {
    return {
      ok: false,
      response: jsonError(rateLimitMessage, 429),
    };
  }

  const cfg = await loadConfig(parsed.data.projectId, request);
  if (!cfg) {
    return {
      ok: false,
      response: jsonError(
        "Authentication is not configured for this site.",
        400,
      ),
    };
  }

  return { ok: true, data: parsed.data, cfg };
}

type AuthenticatedAuthRequest<T extends { readonly projectId: string }> =
  | {
      readonly ok: true;
      readonly data: T;
      readonly cfg: ProjectAuthConfig;
      readonly session: Extract<AuthenticatedCookieSession, { readonly ok: true }>;
    }
  | { readonly ok: false; readonly response: Response };

async function prepareAuthenticatedAuthRequest<
  T extends { readonly projectId: string },
>(
  request: Request,
  action: string,
  schema: z.ZodType<T>,
  loadConfig: ProjectAuthConfigLoader,
  invalidMessage: string,
): Promise<AuthenticatedAuthRequest<T>> {
  const prepared = await prepareAuthRequest(
    request,
    action,
    schema,
    loadConfig,
    invalidMessage,
  );
  if (!prepared.ok) return prepared;

  const session = await resolveAuthenticatedSession(
    prepared.cfg,
    prepared.data.projectId,
    request.headers.get("cookie"),
    isSecureRequest(request),
  );
  if (!session.ok) {
    return {
      ok: false,
      response: jsonError(
        "Please sign in to continue.",
        401,
        session.setCookieHeader
          ? { "Set-Cookie": session.setCookieHeader }
          : undefined,
      ),
    };
  }

  return { ok: true, data: prepared.data, cfg: prepared.cfg, session };
}

function joinSiteBasePath(basePath: string, targetPath: string): string {
  const cleanBase = basePath.replace(/\/+$/, "");
  if (!cleanBase || cleanBase === "/") return targetPath;
  if (targetPath === "/") return cleanBase;
  return `${cleanBase}${targetPath.startsWith("/") ? targetPath : `/${targetPath}`}`;
}

function resolveSiteRedirectPath(
  request: Request,
  nextRaw: string | null | undefined,
  fallback: string,
  siteBasePath?: string,
): string {
  const safeNext = sanitizeRedirectPath(nextRaw, fallback);
  if (safeNext.startsWith("/preview/") || safeNext.startsWith("/sites/")) {
    return safeNext;
  }

  const referer = request.headers.get("referer");
  if (referer) {
    try {
      const refUrl = new URL(referer);
      if (refUrl.origin === requestOriginOf(request)) {
        const previewMatch = /^\/preview\/([^/]+)/.exec(refUrl.pathname);
        if (previewMatch?.[1]) {
          return joinSiteBasePath(`/preview/${previewMatch[1]}`, safeNext);
        }
        const sitesMatch = /^\/sites\/([^/]+)/.exec(refUrl.pathname);
        if (sitesMatch?.[1]) {
          return joinSiteBasePath(`/sites/${sitesMatch[1]}`, safeNext);
        }
      }
    } catch {
      // ignore malformed referer
    }
  }

  if (
    siteBasePath &&
    (siteBasePath.startsWith("/preview/") || siteBasePath.startsWith("/sites/"))
  ) {
    return joinSiteBasePath(siteBasePath, safeNext);
  }
  return safeNext;
}

export async function handleLogin(
  request: Request,
  loadConfig: ProjectAuthConfigLoader,
): Promise<Response> {
  const prepared = await prepareAuthRequest(
    request,
    "login",
    LoginSchema,
    loadConfig,
    "Invalid login request",
    "Too many login attempts. Please try again shortly.",
  );
  if (!prepared.ok) return prepared.response;

  const { data, cfg } = prepared;
  const result =
    cfg.provider === "webbuilder"
      ? await nativeSignInWithPassword(
          cfg.apiBaseUrl ?? "",
          data.projectId,
          data.email,
          data.password,
        )
      : await supabaseSignInWithPassword(cfg, data.email, data.password);
  if (!result.ok) {
    return jsonError(result.message, result.status);
  }

  const redirectTo = resolveSiteRedirectPath(
    request,
    data.next,
    cfg.afterLoginPath ?? "/",
    cfg.siteBasePath,
  );
  const cookie = buildSessionSetCookie(
    data.projectId,
    result.session,
    isSecureRequest(request),
  );
  return jsonOk(
    { ok: true, user: result.session.user, redirectTo },
    { "Set-Cookie": cookie },
  );
}

export async function handleSignup(
  request: Request,
  loadConfig: ProjectAuthConfigLoader,
): Promise<Response> {
  const prepared = await prepareAuthRequest(
    request,
    "signup",
    SignupSchema,
    loadConfig,
    "Invalid signup request",
    "Too many sign-up attempts. Please try again shortly.",
  );
  if (!prepared.ok) return prepared.response;

  const { data, cfg } = prepared;
  const redirectTo = resolveSiteRedirectPath(
    request,
    data.next,
    cfg.afterLoginPath ?? "/",
    cfg.siteBasePath,
  );
  const callbackUrl = buildMagicLinkCallbackUrl(request, data.projectId, redirectTo);
  const result =
    cfg.provider === "webbuilder"
      ? await nativeSignUp(
          cfg.apiBaseUrl ?? "",
          data.projectId,
          data.email,
          data.password,
          data.name,
          callbackUrl,
        )
      : await supabaseSignUp(
          cfg,
          data.email,
          data.password,
          data.name,
          callbackUrl,
        );
  if (!result.ok) {
    return jsonError(result.message, result.status);
  }

  const cookieHeader = result.session
    ? {
        "Set-Cookie": buildSessionSetCookie(
          data.projectId,
          result.session,
          isSecureRequest(request),
        ),
      }
    : undefined;
  return jsonOk(
    {
      ok: true,
      confirmationRequired: result.confirmationRequired,
      user: result.session?.user ?? null,
      redirectTo,
    },
    cookieHeader,
  );
}

export async function handleMagicLink(
  request: Request,
  loadConfig: ProjectAuthConfigLoader,
): Promise<Response> {
  const prepared = await prepareAuthRequest(
    request,
    "magic-link",
    MagicLinkSchema,
    loadConfig,
    "Invalid email address",
    "Too many requests. Please wait before requesting another link.",
  );
  if (!prepared.ok) return prepared.response;

  const { data, cfg } = prepared;
  const redirectTo = resolveSiteRedirectPath(
    request,
    data.next,
    cfg.afterLoginPath ?? "/",
    cfg.siteBasePath,
  );
  const callbackUrl = buildMagicLinkCallbackUrl(
    request,
    data.projectId,
    redirectTo,
  );
  const result = await supabaseSendMagicLink(cfg, data.email, callbackUrl);
  if (!result.ok) {
    return jsonError(result.message, result.status);
  }
  return jsonOk({ ok: true });
}

export async function handleLogout(
  request: Request,
  loadConfig: ProjectAuthConfigLoader,
): Promise<Response> {
  const parsed = await parseJsonRequest(
    request,
    LogoutSchema,
    "projectId is required",
  );
  if (!parsed.ok) return parsed.response;

  const { projectId } = parsed.data;
  const cfg = await loadConfig(projectId, request);
  const accessToken = extractAccessTokenFromCookieHeader(
    request.headers.get("cookie"),
    projectId,
  );
  if (cfg && accessToken) {
    await supabaseSignOut(cfg, accessToken);
  }

  return jsonOk(
    { ok: true },
    { "Set-Cookie": buildClearSessionCookie(projectId, isSecureRequest(request)) },
  );
}

export async function handleGetSession(
  request: Request,
  loadConfig: ProjectAuthConfigLoader,
): Promise<Response> {
  if (!verifySameOriginRequest(request)) {
    return jsonError("Cross-site requests are not allowed", 403);
  }

  const projectId = new URL(request.url).searchParams.get("projectId")?.trim() ?? "";
  if (!projectId || projectId.length > 255) {
    return jsonError("projectId is required", 400);
  }

  const cfg = await loadConfig(projectId, request);
  if (!cfg) {
    return jsonOk({ ok: true, authenticated: false, user: null });
  }

  const session = await resolveAuthenticatedSession(
    cfg,
    projectId,
    request.headers.get("cookie"),
    isSecureRequest(request),
  );
  const cookieHeader = session.setCookieHeader
    ? { "Set-Cookie": session.setCookieHeader }
    : undefined;
  if (!session.ok) {
    if (session.transientError) {
      return jsonError("Authentication service is temporarily unavailable.", 503);
    }
    return jsonOk({ ok: true, authenticated: false, user: null }, cookieHeader);
  }

  return jsonOk(
    { ok: true, authenticated: true, user: session.user },
    cookieHeader,
  );
}

export async function handleSessionHandoff(
  request: Request,
  loadConfig: ProjectAuthConfigLoader,
): Promise<Response> {
  const prepared = await prepareAuthRequest(
    request,
    "session",
    SessionHandoffSchema,
    loadConfig,
    "Invalid session payload",
  );
  if (!prepared.ok) return prepared.response;

  const { data, cfg } = prepared;
  const verifiedUser = await supabaseGetUser(cfg, data.accessToken);
  if (!verifiedUser) {
    return jsonError("Invalid or expired session token", 401);
  }

  const redirectTo = resolveSiteRedirectPath(
    request,
    data.next,
    cfg.afterLoginPath ?? "/",
    cfg.siteBasePath,
  );
  const cookie = buildSessionSetCookie(
    data.projectId,
    {
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      expiresIn: data.expiresIn,
    },
    isSecureRequest(request),
  );
  return jsonOk(
    { ok: true, user: verifiedUser, redirectTo },
    { "Set-Cookie": cookie },
  );
}

export async function handleForgotPassword(
  request: Request,
  loadConfig: ProjectAuthConfigLoader,
): Promise<Response> {
  const prepared = await prepareAuthRequest(
    request,
    "forgot-password",
    ForgotPasswordSchema,
    loadConfig,
    "Invalid email address",
  );
  if (!prepared.ok) return prepared.response;

  const { data, cfg } = prepared;
  const rawResetTarget = sanitizeRedirectPath(
    data.next,
    cfg.resetPasswordPath ?? "/reset-password",
  );
  const resetTarget =
    data.isPreview && !data.next
      ? buildSiteHref({ kind: "preview", projectId: data.projectId }, rawResetTarget)
      : rawResetTarget;
  const callbackUrl = buildMagicLinkCallbackUrl(
    request,
    data.projectId,
    resetTarget,
  );

  const result = await supabaseSendPasswordReset(cfg, data.email, callbackUrl);
  if (!result.ok) {
    return jsonError(result.message, result.status);
  }

  return jsonOk({ ok: true });
}

export async function handleResetPassword(
  request: Request,
  loadConfig: ProjectAuthConfigLoader,
): Promise<Response> {
  const prepared = await prepareAuthenticatedAuthRequest(
    request,
    "reset-password",
    ResetPasswordSchema,
    loadConfig,
    "Invalid password reset request",
  );
  if (!prepared.ok) return prepared.response;

  const { data, cfg, session } = prepared;
  const sessionHeader = session.setCookieHeader
    ? { "Set-Cookie": session.setCookieHeader }
    : undefined;

  if (
    data.confirmPassword !== undefined &&
    data.password !== data.confirmPassword
  ) {
    return jsonError("Passwords do not match", 400, sessionHeader);
  }

  const updated = await supabaseUpdateUser(cfg, session.accessToken, {
    password: data.password,
  });
  if (!updated.ok) {
    return jsonError(updated.message, updated.status, sessionHeader);
  }

  let finalCookie = session.setCookieHeader;
  let finalUser = updated.user ?? session.user;
  if (session.user.email) {
    const signedIn = await supabaseSignInWithPassword(
      cfg,
      session.user.email,
      data.password,
    );
    if (signedIn.ok) {
      finalCookie = buildSessionSetCookie(
        data.projectId,
        signedIn.session,
        isSecureRequest(request),
      );
      finalUser = signedIn.session.user ?? finalUser;
    }
  }

  const redirectTo = sanitizeRedirectPath(
    data.next,
    cfg.afterLoginPath ?? "/",
  );

  return jsonOk(
    { ok: true, user: finalUser, redirectTo },
    finalCookie ? { "Set-Cookie": finalCookie } : undefined,
  );
}

export async function handleUpdateProfile(
  request: Request,
  loadConfig: ProjectAuthConfigLoader,
): Promise<Response> {
  const prepared = await prepareAuthenticatedAuthRequest(
    request,
    "update-profile",
    UpdateProfileSchema,
    loadConfig,
    "Invalid profile update request",
  );
  if (!prepared.ok) return prepared.response;

  const { data, cfg, session } = prepared;
  const sessionHeader = session.setCookieHeader
    ? { "Set-Cookie": session.setCookieHeader }
    : undefined;

  let normalizedAvatar: string | undefined;
  if (data.avatarUrl !== undefined) {
    const checkedAvatar = validateAvatarUrl(data.avatarUrl);
    if (!checkedAvatar.valid) {
      return jsonError(checkedAvatar.error, 400, sessionHeader);
    }
    normalizedAvatar = checkedAvatar.normalized;
  }

  let nextEmail: string | undefined;
  if (data.email !== undefined && data.email.length > 0) {
    const checkedEmail = EmailSchema.safeParse(data.email);
    if (!checkedEmail.success) {
      return jsonError(
        checkedEmail.error.issues[0]?.message ?? "Please enter a valid email address",
        400,
        sessionHeader,
      );
    }
    if (
      checkedEmail.data.toLowerCase() !== session.user.email.toLowerCase()
    ) {
      nextEmail = checkedEmail.data;
    }
  }

  const hasName = data.name !== undefined;
  const hasAvatar = normalizedAvatar !== undefined;
  if (!hasName && !hasAvatar && !nextEmail) {
    return jsonError(
      "Provide at least one profile field to update.",
      400,
      sessionHeader,
    );
  }

  const metadata: { full_name?: string; name?: string; avatar_url?: string } =
    {};
  if (hasName) {
    const trimmedName = data.name?.trim() ?? "";
    metadata.full_name = trimmedName;
    metadata.name = trimmedName;
  }
  if (hasAvatar) {
    metadata.avatar_url = normalizedAvatar;
  }

  if (cfg.provider === "webbuilder") {
    const updated = await nativeUpdateProfile(
      cfg.apiBaseUrl ?? "",
      data.projectId,
      session.accessToken,
      {
        ...(hasName ? { name: data.name } : {}),
        ...(nextEmail ? { email: nextEmail } : {}),
      },
    );
    if (!updated.ok) {
      return jsonError(updated.message, updated.status, sessionHeader);
    }
    const cookie = buildSessionSetCookie(
      data.projectId,
      updated.session,
      isSecureRequest(request),
    );
    return jsonOk(
      {
        ok: true,
        user: updated.session.user ?? session.user,
        emailChangePending: false,
      },
      { "Set-Cookie": cookie },
    );
  }

  const emailRedirectTo = nextEmail
    ? buildMagicLinkCallbackUrl(
        request,
        data.projectId,
        sanitizeRedirectPath(data.next, cfg.afterLoginPath ?? "/"),
      )
    : undefined;

  const updated = await supabaseUpdateUser(cfg, session.accessToken, {
    ...(hasName || hasAvatar ? { data: metadata } : {}),
    ...(nextEmail ? { email: nextEmail, emailRedirectTo } : {}),
  });
  if (!updated.ok) {
    return jsonError(updated.message, updated.status, sessionHeader);
  }

  return jsonOk(
    {
      ok: true,
      user: updated.user ?? session.user,
      emailChangePending: Boolean(nextEmail),
    },
    sessionHeader,
  );
}

export async function handleChangePassword(
  request: Request,
  loadConfig: ProjectAuthConfigLoader,
): Promise<Response> {
  const prepared = await prepareAuthenticatedAuthRequest(
    request,
    "change-password",
    ChangePasswordSchema,
    loadConfig,
    "Invalid password change request",
  );
  if (!prepared.ok) return prepared.response;

  const { data, cfg, session } = prepared;
  const sessionHeader = session.setCookieHeader
    ? { "Set-Cookie": session.setCookieHeader }
    : undefined;

  if (
    data.confirmPassword !== undefined &&
    data.newPassword !== data.confirmPassword
  ) {
    return jsonError("New passwords do not match", 400, sessionHeader);
  }

  if (data.newPassword === data.currentPassword) {
    return jsonError(
      "New password must be different from your current password",
      400,
      sessionHeader,
    );
  }

  if (!session.user.email) {
    return jsonError(
      "Password change requires an email-based account",
      400,
      sessionHeader,
    );
  }

  if (cfg.provider === "webbuilder") {
    const updated = await nativeChangePassword(
      cfg.apiBaseUrl ?? "",
      data.projectId,
      session.accessToken,
      data.currentPassword,
      data.newPassword,
    );
    if (!updated.ok) {
      return jsonError(updated.message, updated.status, sessionHeader);
    }
    const headers = updated.session
      ? {
          "Set-Cookie": buildSessionSetCookie(
            data.projectId,
            updated.session,
            isSecureRequest(request),
          ),
        }
      : sessionHeader;
    return jsonOk({ ok: true, user: updated.session?.user ?? session.user }, headers);
  }

  const verified = await supabaseSignInWithPassword(
    cfg,
    session.user.email,
    data.currentPassword,
  );
  if (!verified.ok) {
    return jsonError("Current password is incorrect", 401, sessionHeader);
  }

  const updated = await supabaseUpdateUser(cfg, verified.session.accessToken, {
    password: data.newPassword,
  });
  if (!updated.ok) {
    return jsonError(updated.message, updated.status, sessionHeader);
  }

  const refreshed = await supabaseSignInWithPassword(
    cfg,
    session.user.email,
    data.newPassword,
  );
  const finalSession = refreshed.ok ? refreshed.session : verified.session;
  const cookie = buildSessionSetCookie(
    data.projectId,
    finalSession,
    isSecureRequest(request),
  );

  return jsonOk(
    { ok: true, user: updated.user ?? finalSession.user ?? session.user },
    { "Set-Cookie": cookie },
  );
}

const ALLOWED_OTP_TYPES = new Set([
  "signup",
  "native_signup",
  "magiclink",
  "recovery",
  "invite",
  "email",
  "email_change",
]);

function renderHashHandoffHtml(projectId: string, nextPath: string): string {
  const payload = JSON.stringify({ projectId, next: nextPath }).replace(
    /</g,
    "\\u003c",
  );
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Signing in…</title></head>
<body style="font-family:system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;color:#52525b;font-size:14px">
<div style="text-align:center;max-width:340px">
  <p id="status" style="margin:0 0 12px">Click below to finish signing in.</p>
  <button id="continue-btn" type="button" style="padding:8px 16px;border-radius:6px;border:1px solid #d4d4d8;background:#18181b;color:#fff;cursor:pointer;font-size:14px">Continue sign-in</button>
</div>
<script>
(function () {
  var cfg = ${payload};
  var hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  var accessToken = hash.get("access_token");
  var refreshToken = hash.get("refresh_token") || undefined;
  var expiresInRaw = Number(hash.get("expires_in"));
  var expiresIn = Number.isFinite(expiresInRaw) && expiresInRaw > 0 ? Math.floor(expiresInRaw) : undefined;
  var statusEl = document.getElementById("status");
  var btn = document.getElementById("continue-btn");
  if (!accessToken) {
    statusEl.textContent = "Sign-in link is missing or expired.";
    if (btn) btn.style.display = "none";
    return;
  }
  btn.addEventListener("click", async function () {
    btn.disabled = true;
    statusEl.textContent = "Completing sign-in…";
    try {
      var res = await fetch("/api/site-auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: cfg.projectId, accessToken: accessToken, refreshToken: refreshToken, expiresIn: expiresIn, next: cfg.next })
      });
      var data = await res.json();
      if (!res.ok) {
        statusEl.textContent = data.error || "Sign-in failed.";
        btn.disabled = false;
        return;
      }
      window.location.replace(data.redirectTo || cfg.next || "/");
    } catch (e) {
      statusEl.textContent = "Sign-in failed. Please try again.";
      btn.disabled = false;
    }
  });
})();
</script>
</body>
</html>`;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function renderOtpConfirmHtml(params: {
  readonly projectId: string;
  readonly tokenHash: string;
  readonly type: string;
  readonly nextPath: string;
  readonly csrf: string;
}): string {
  const isEmailConfirm = params.type === "native_signup" || params.type === "signup";
  const pageTitle = isEmailConfirm ? "Confirm your email" : "Confirm sign-in";
  const promptText = isEmailConfirm
    ? "Click below to confirm your email address and finish creating your account."
    : "Confirm your sign-in link to continue.";
  const buttonText = isEmailConfirm ? "Confirm email address" : "Continue sign-in";
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${pageTitle}</title></head>
<body style="font-family:system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;color:#18181b;font-size:14px">
<form method="POST" action="/api/site-auth/callback" style="text-align:center;max-width:340px">
  <input type="hidden" name="projectId" value="${escapeHtmlAttr(params.projectId)}">
  <input type="hidden" name="token_hash" value="${escapeHtmlAttr(params.tokenHash)}">
  <input type="hidden" name="type" value="${escapeHtmlAttr(params.type)}">
  <input type="hidden" name="next" value="${escapeHtmlAttr(params.nextPath)}">
  <input type="hidden" name="csrf" value="${escapeHtmlAttr(params.csrf)}">
  <p style="margin:0 0 12px;color:#52525b">${promptText}</p>
  <button type="submit" style="padding:8px 16px;border-radius:6px;border:1px solid #d4d4d8;background:#18181b;color:#fff;cursor:pointer;font-size:14px">${buttonText}</button>
</form>
</body>
</html>`;
}

function constantTimeStringEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function handleOtpCallbackPost(
  request: Request,
  loadConfig: ProjectAuthConfigLoader,
): Promise<Response> {
  if (!verifySameOriginRequest(request)) {
    return textError("Cross-site requests are not allowed", 403);
  }
  let projectId = "";
  let tokenHash = "";
  let type = "";
  let nextRaw = "/";
  let csrf = "";

  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  try {
    if (contentType.includes("application/json")) {
      const body: unknown = await request.json();
      if (body && typeof body === "object" && !Array.isArray(body)) {
        const rec: Record<string, unknown> = Object.fromEntries(Object.entries(body));
        projectId = typeof rec.projectId === "string" ? rec.projectId.trim() : "";
        tokenHash = typeof rec.tokenHash === "string" ? rec.tokenHash.trim() : typeof rec.token_hash === "string" ? rec.token_hash.trim() : "";
        type = typeof rec.type === "string" ? rec.type.trim().toLowerCase() : "";
        nextRaw = typeof rec.next === "string" ? rec.next : "/";
        csrf = typeof rec.csrf === "string" ? rec.csrf.trim() : "";
      }
    } else {
      const form = await request.formData();
      projectId = String(form.get("projectId") ?? "").trim();
      tokenHash = String(form.get("token_hash") ?? "").trim();
      type = String(form.get("type") ?? "").trim().toLowerCase();
      nextRaw = String(form.get("next") ?? "/");
      csrf = String(form.get("csrf") ?? "").trim();
    }
  } catch {
    return textError("Invalid callback payload", 400);
  }

  const secure = isSecureRequest(request);
  if (!projectId || !tokenHash || !ALLOWED_OTP_TYPES.has(type)) {
    return textError("Missing or invalid verification parameters", 400);
  }
  const rawCsrfCookie = readCookieFromHeader(
    request.headers.get("cookie"),
    safeCallbackCsrfCookieName(projectId),
  );
  const csrfCookie = rawCsrfCookie ? decodeURIComponent(rawCsrfCookie) : "";
  if (!constantTimeStringEqual(csrf, csrfCookie)) {
    return textError("Missing or invalid callback verification token", 403, {
      "Set-Cookie": buildClearCallbackCsrfCookie(projectId, secure),
    });
  }

  const cfg = await loadConfig(projectId, request);
  if (!cfg) {
    return textError("Authentication is not configured", 400);
  }
  const verified =
    type === "native_signup" && cfg.provider === "webbuilder"
      ? await nativeVerifyEmail(cfg.apiBaseUrl ?? "", projectId, tokenHash)
      : await supabaseVerifyOtp(cfg, tokenHash, type);
  if (!verified.ok) {
    return textError(verified.message, 401, {
      "Set-Cookie": buildClearCallbackCsrfCookie(projectId, secure),
    });
  }

  const redirectTo = resolveSiteRedirectPath(
    request,
    nextRaw,
    cfg.afterLoginPath ?? "/",
    cfg.siteBasePath,
  );
  const headers = new Headers({
    Location: redirectTo,
    "Cache-Control": "private, no-store",
  });
  headers.append(
    "Set-Cookie",
    buildSessionSetCookie(projectId, verified.session, secure),
  );
  headers.append("Set-Cookie", buildClearCallbackCsrfCookie(projectId, secure));
  return new Response(null, { status: 303, headers });
}

export async function handleOAuthStart(
  request: Request,
  loadConfig: ProjectAuthConfigLoader,
): Promise<Response> {
  const url = new URL(request.url);
  const projectId = url.searchParams.get("projectId")?.trim() ?? "";
  const rawProvider = url.searchParams.get("provider")?.trim().toLowerCase() ?? "";
  if (!projectId || !isOAuthProvider(rawProvider)) {
    return textError("Invalid OAuth provider or projectId", 400);
  }
  if (!checkAuthRateLimit(request, projectId, `oauth:${rawProvider}`)) {
    return textError("Too many sign-in attempts. Please try again shortly.", 429);
  }

  const cfg = await loadConfig(projectId, request);
  if (!cfg) {
    return textError("Authentication is not configured for this site.", 400);
  }
  if (
    cfg.oauthProviders &&
    cfg.oauthProviders.length > 0 &&
    !cfg.oauthProviders.includes(rawProvider)
  ) {
    return textError("This social login provider is not enabled for this site.", 403);
  }

  const isPreview = url.searchParams.get("isPreview") === "1";
  const rawNext = url.searchParams.get("next");
  const safeNext = sanitizeRedirectPath(rawNext, cfg.afterLoginPath ?? "/");
  const targetNext =
    isPreview && !rawNext
      ? buildSiteHref({ kind: "preview", projectId }, safeNext)
      : safeNext;

  const { verifier, challenge } = await generatePkcePair();
  const callbackUrl = buildMagicLinkCallbackUrl(request, projectId, targetNext);
  const authorizeUrl = buildSupabaseOAuthAuthorizeUrl(
    cfg,
    rawProvider,
    callbackUrl,
    challenge,
  );
  const pkceCookie = buildPkceSetCookie(
    projectId,
    verifier,
    isSecureRequest(request),
  );

  return new Response(null, {
    status: 302,
    headers: {
      Location: authorizeUrl,
      "Set-Cookie": pkceCookie,
      "Cache-Control": "private, no-store",
    },
  });
}

export async function handleAuthCallback(
  request: Request,
  loadConfig: ProjectAuthConfigLoader,
): Promise<Response> {
  if (request.method === "POST") {
    return handleOtpCallbackPost(request, loadConfig);
  }
  const url = new URL(request.url);
  const projectId = url.searchParams.get("projectId")?.trim() ?? "";
  const nextParam = sanitizeRedirectPath(url.searchParams.get("next"), "/");
  if (!projectId) {
    return textError("Missing projectId", 400);
  }

  const oauthError =
    url.searchParams.get("error_description")?.trim() ||
    url.searchParams.get("error")?.trim();
  if (oauthError) {
    return textError(oauthError, 400);
  }

  const secure = isSecureRequest(request);
  const authCode = url.searchParams.get("code")?.trim();
  if (authCode) {
    const rawVerifier = readCookieFromHeader(
      request.headers.get("cookie"),
      safePkceCookieName(projectId),
    );
    const codeVerifier = rawVerifier ? decodeURIComponent(rawVerifier) : "";
    if (!codeVerifier) {
      return textError("Missing or expired sign-in verification state.", 400, {
        "Set-Cookie": buildClearPkceCookie(projectId, secure),
      });
    }
    const cfg = await loadConfig(projectId, request);
    if (!cfg) {
      return textError("Authentication is not configured", 400);
    }
    const exchanged = await supabaseExchangeCodeForSession(
      cfg,
      authCode,
      codeVerifier,
    );
    if (!exchanged.ok) {
      return textError(exchanged.message, 401, {
        "Set-Cookie": buildClearPkceCookie(projectId, secure),
      });
    }
    const redirectTo = resolveSiteRedirectPath(
      request,
      nextParam,
      cfg.afterLoginPath ?? "/",
      cfg.siteBasePath,
    );
    const headers = new Headers({
      Location: redirectTo,
      "Cache-Control": "private, no-store",
    });
    headers.append(
      "Set-Cookie",
      buildSessionSetCookie(projectId, exchanged.session, secure),
    );
    headers.append("Set-Cookie", buildClearPkceCookie(projectId, secure));
    return new Response(null, { status: 302, headers });
  }

  const tokenHash =
    url.searchParams.get("token_hash")?.trim() ||
    url.searchParams.get("token")?.trim();
  const type = url.searchParams.get("type")?.trim().toLowerCase();
  if (tokenHash && type && ALLOWED_OTP_TYPES.has(type)) {
    const csrf = generateCallbackCsrfNonce();
    return new Response(
      renderOtpConfirmHtml({
        projectId,
        tokenHash,
        type,
        nextPath: nextParam,
        csrf,
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
          "Content-Security-Policy": "frame-ancestors 'none'",
          "Referrer-Policy": "no-referrer",
          "Set-Cookie": buildCallbackCsrfSetCookie(projectId, csrf, secure),
        },
      },
    );
  }

  return new Response(renderHashHandoffHtml(projectId, nextParam), {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy": "frame-ancestors 'none'",
      "Referrer-Policy": "no-referrer",
    },
  });
}
