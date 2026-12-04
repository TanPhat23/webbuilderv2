import { z } from "zod";
import {
  isOAuthProvider,
  sanitizeRedirectPath,
  validateAvatarUrl,
  type ProjectAuthConfig,
} from "../lib/site-auth";
import { buildSiteHref } from "../lib/site-routing";
import {
  buildClearPkceCookie,
  buildMagicLinkCallbackUrl,
  buildPkceSetCookie,
  buildSessionSetCookie,
  buildSupabaseOAuthAuthorizeUrl,
  checkAuthRateLimit,
  generatePkcePair,
  isSecureRequest,
  readCookieFromHeader,
  resolveAuthenticatedSession,
  safePkceCookieName,
  supabaseExchangeCodeForSession,
  supabaseSendPasswordReset,
  supabaseSignInWithPassword,
  supabaseUpdateUser,
  supabaseVerifyOtp,
  verifySameOriginRequest,
  type AuthenticatedCookieSession,
} from "./supabase-site-auth";

export type ProjectAuthConfigLoader = (
  projectId: string,
  request: Request,
) => Promise<ProjectAuthConfig | null>;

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

type PreparedAuthRequest<T extends { readonly projectId: string }> =
  | { readonly ok: true; readonly data: T; readonly cfg: ProjectAuthConfig }
  | { readonly ok: false; readonly response: Response };

async function prepareAuthRequest<T extends { readonly projectId: string }>(
  request: Request,
  action: string,
  schema: z.ZodType<T>,
  loadConfig: ProjectAuthConfigLoader,
  invalidMessage: string,
): Promise<PreparedAuthRequest<T>> {
  if (!verifySameOriginRequest(request)) {
    return {
      ok: false,
      response: jsonError("Cross-site requests are not allowed", 403),
    };
  }

  let parsedBody: T;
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
    parsedBody = checked.data;
  } catch {
    return {
      ok: false,
      response: jsonError("Invalid JSON payload", 400),
    };
  }

  if (!checkAuthRateLimit(request, parsedBody.projectId, action)) {
    return {
      ok: false,
      response: jsonError(
        "Too many requests. Please try again shortly.",
        429,
      ),
    };
  }

  const cfg = await loadConfig(parsedBody.projectId, request);
  if (!cfg) {
    return {
      ok: false,
      response: jsonError(
        "Supabase Auth is not configured for this site.",
        400,
      ),
    };
  }

  return { ok: true, data: parsedBody, cfg };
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

  return Response.json(
    { ok: true },
    { status: 200, headers: noStoreHeaders() },
  );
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

  return Response.json(
    { ok: true, user: finalUser, redirectTo },
    {
      status: 200,
      headers: noStoreHeaders(
        finalCookie ? { "Set-Cookie": finalCookie } : undefined,
      ),
    },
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

  return Response.json(
    {
      ok: true,
      user: updated.user ?? session.user,
      emailChangePending: Boolean(nextEmail),
    },
    { status: 200, headers: noStoreHeaders(sessionHeader) },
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

  return Response.json(
    { ok: true, user: updated.user ?? finalSession.user ?? session.user },
    {
      status: 200,
      headers: noStoreHeaders({ "Set-Cookie": cookie }),
    },
  );
}

const ALLOWED_OTP_TYPES = new Set([
  "signup",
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
<div id="status">Completing sign-in…</div>
<script>
(async function () {
  var cfg = ${payload};
  var hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  var accessToken = hash.get("access_token");
  var refreshToken = hash.get("refresh_token") || undefined;
  var expiresInRaw = Number(hash.get("expires_in"));
  var expiresIn = Number.isFinite(expiresInRaw) && expiresInRaw > 0 ? Math.floor(expiresInRaw) : undefined;
  if (!accessToken) {
    document.getElementById("status").textContent = "Sign-in link is missing or expired.";
    return;
  }
  try {
    var res = await fetch("/api/site-auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectId: cfg.projectId, accessToken: accessToken, refreshToken: refreshToken, expiresIn: expiresIn, next: cfg.next })
    });
    var data = await res.json();
    if (!res.ok) {
      document.getElementById("status").textContent = data.error || "Sign-in failed.";
      return;
    }
    window.location.replace(data.redirectTo || cfg.next || "/");
  } catch (e) {
    document.getElementById("status").textContent = "Sign-in failed. Please try again.";
  }
})();
</script>
</body>
</html>`;
}

export async function handleOAuthStart(
  request: Request,
  loadConfig: ProjectAuthConfigLoader,
): Promise<Response> {
  const url = new URL(request.url);
  const projectId = url.searchParams.get("projectId")?.trim() ?? "";
  const rawProvider = url.searchParams.get("provider")?.trim().toLowerCase() ?? "";
  if (!projectId || !isOAuthProvider(rawProvider)) {
    return new Response("Invalid OAuth provider or projectId", { status: 400 });
  }
  if (!checkAuthRateLimit(request, projectId, `oauth:${rawProvider}`)) {
    return new Response("Too many sign-in attempts. Please try again shortly.", {
      status: 429,
    });
  }

  const cfg = await loadConfig(projectId, request);
  if (!cfg) {
    return new Response("Supabase Auth is not configured for this site.", {
      status: 400,
    });
  }
  if (
    cfg.oauthProviders &&
    cfg.oauthProviders.length > 0 &&
    !cfg.oauthProviders.includes(rawProvider)
  ) {
    return new Response("This social login provider is not enabled for this site.", {
      status: 403,
    });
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
  const url = new URL(request.url);
  const projectId = url.searchParams.get("projectId")?.trim() ?? "";
  const nextParam = sanitizeRedirectPath(url.searchParams.get("next"), "/");
  if (!projectId) {
    return new Response("Missing projectId", { status: 400 });
  }

  const oauthError =
    url.searchParams.get("error_description")?.trim() ||
    url.searchParams.get("error")?.trim();
  if (oauthError) {
    return new Response(oauthError, {
      status: 400,
      headers: { "Cache-Control": "private, no-store" },
    });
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
      return new Response("Missing or expired sign-in verification state.", {
        status: 400,
        headers: {
          "Set-Cookie": buildClearPkceCookie(projectId, secure),
          "Cache-Control": "private, no-store",
        },
      });
    }
    const cfg = await loadConfig(projectId, request);
    if (!cfg) {
      return new Response("Supabase Auth is not configured", { status: 400 });
    }
    const exchanged = await supabaseExchangeCodeForSession(
      cfg,
      authCode,
      codeVerifier,
    );
    if (!exchanged.ok) {
      return new Response(exchanged.message, {
        status: 401,
        headers: {
          "Set-Cookie": buildClearPkceCookie(projectId, secure),
          "Cache-Control": "private, no-store",
        },
      });
    }
    const redirectTo = sanitizeRedirectPath(
      nextParam,
      cfg.afterLoginPath ?? "/",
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

  const tokenHash = url.searchParams.get("token_hash")?.trim();
  const type = url.searchParams.get("type")?.trim().toLowerCase();
  if (tokenHash && type && ALLOWED_OTP_TYPES.has(type)) {
    const cfg = await loadConfig(projectId, request);
    if (!cfg) {
      return new Response("Supabase Auth is not configured", { status: 400 });
    }
    const verified = await supabaseVerifyOtp(cfg, tokenHash, type);
    if (!verified.ok) {
      return new Response(verified.message, { status: 401 });
    }
    const redirectTo = sanitizeRedirectPath(
      nextParam,
      cfg.afterLoginPath ?? "/",
    );
    return new Response(null, {
      status: 302,
      headers: {
        Location: redirectTo,
        "Set-Cookie": buildSessionSetCookie(projectId, verified.session, secure),
        "Cache-Control": "private, no-store",
      },
    });
  }

  return new Response(renderHashHandoffHtml(projectId, nextParam), {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
    },
  });
}
