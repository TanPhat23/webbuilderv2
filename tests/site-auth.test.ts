import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import PreviewElementLoader from "@webbuilder/site-runtime/preview/PreviewElementLoader";
import { SiteNavigationProvider } from "@webbuilder/site-runtime/elements/context/SiteNavigationContext";
import {
  AuthForbiddenError,
  AuthRedirectError,
  fetchPreviewSite,
  fetchSubdomainSite,
} from "@webbuilder/site-runtime/data";
import {
  buildLoginRedirectHref,
  getUserRoles,
  hasAnyRequiredRole,
  isPageAuthProtected,
  isSafeRedirectHref,
  normalizeAllowedRoles,
  parseProjectAuthConfig,
  resolveClientNextPath,
  resolveInputDefaultValue,
  resolveMissingAuthConfigOutcome,
  sanitizeRedirectPath,
  shouldRenderForAuthVisibility,
  validateAvatarUrl,
  validateSupabaseAnonKey,
  validateSupabaseUrl,
  type ProjectAuthConfig,
} from "@webbuilder/site-runtime/auth";
import {
  buildSessionSetCookie,
  checkAuthRateLimit,
  requestOriginOf,
  resolveAuthenticatedSession,
  resolveSiteSessionFromCookie,
  signSiteUserAssertion,
  verifySameOriginRequest,
} from "@webbuilder/site-runtime/supabase-auth";
import {
  handleAuthCallback,
  handleChangePassword,
  handleForgotPassword,
  handleGetSession,
  handleLogin,
  handleLogout,
  handleMagicLink,
  handleOAuthStart,
  handleResetPassword,
  handleSessionHandoff,
  handleSignup,
  handleUpdateProfile,
} from "@webbuilder/site-runtime/preview/supabase-site-auth-handlers";
import {
  buildVisitorAuthHeaders,
  fetchPublicElements,
  fetchPublicPages,
  resolveVisitorHeadersForRequest,
  serveCmsReadRequest,
} from "../apps/sites/src/server/go-api";
import { sanitizeTextContent } from "@webbuilder/site-runtime/elements/views/TextView";
import { sanitizeRichTextHtml } from "../apps/editor/src/features/cms/components/richTextUtils";
import {
  areProjectSettingsEqual,
  buildProjectUpdatePayload,
  extractProjectSettings,
} from "../apps/editor/src/features/projectsettings/utils/projectSettingsState";
import { ApiError } from "@webbuilder/site-runtime/api-error";
import type { ApiPage } from "../apps/editor/src/features/projects/services/project.service";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";

function makeJwt(role: string): string {
  const h = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const p = Buffer.from(JSON.stringify({ role, iss: "supabase" })).toString("base64url");
  return `${h}.${p}.signature`;
}

function assertNoStoreJson(res: Response): void {
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.match(res.headers.get("content-type") ?? "", /^application\/json/);
}

test("validateSupabaseUrl enforces strict HTTPS *.supabase.co/.in whitelist", () => {
  assert.deepEqual(validateSupabaseUrl("https://MyApp123.supabase.co/"), {
    valid: true,
    normalized: "https://myapp123.supabase.co",
  });
  assert.deepEqual(validateSupabaseUrl("https://demo.supabase.in"), {
    valid: true,
    normalized: "https://demo.supabase.in",
  });
  for (const bad of [
    "",
    "http://demo.supabase.co",
    "https://localhost",
    "https://169.254.169.254",
    "https://evil.example.com",
    "https://demo.supabase.co:8443",
    "https://demo.supabase.co/auth/v1",
    "https://user:pass@demo.supabase.co",
  ]) {
    assert.equal(validateSupabaseUrl(bad).valid, false, `must reject ${bad}`);
  }
});

test("validateSupabaseAnonKey accepts publishable/anon keys and rejects secret/service_role keys", () => {
  assert.equal(validateSupabaseAnonKey("sb_publishable_abc123").valid, true);
  assert.equal(validateSupabaseAnonKey(makeJwt("anon")).valid, true);

  assert.equal(validateSupabaseAnonKey("sb_secret_xyz").valid, false);
  assert.equal(validateSupabaseAnonKey(makeJwt("service_role")).valid, false);
  assert.equal(validateSupabaseAnonKey("has space").valid, false);
  assert.equal(validateSupabaseAnonKey("").valid, false);
});

test("sanitizeRedirectPath and buildLoginRedirectHref block open redirects and loops", () => {
  assert.equal(sanitizeRedirectPath("/dashboard?tab=1"), "/dashboard?tab=1");
  assert.equal(sanitizeRedirectPath("//evil.com/phish", "/"), "/");
  assert.equal(sanitizeRedirectPath("https://evil.com", "/"), "/");
  assert.equal(sanitizeRedirectPath("/bad\\path", "/"), "/");

  assert.equal(
    buildLoginRedirectHref({ kind: "domain", subdomain: "acme" }, "/login", "/dashboard"),
    "/login?next=%2Fdashboard",
  );
  assert.equal(
    buildLoginRedirectHref({ kind: "preview", projectId: "p1" }, "/login", "/dashboard"),
    "/preview/p1/login?next=%2Fpreview%2Fp1%2Fdashboard",
  );
  // No redirect loop when already on /login
  assert.equal(
    buildLoginRedirectHref({ kind: "domain", subdomain: "acme" }, "/login", "/login"),
    "/login",
  );

  const parsed = parseProjectAuthConfig({
    provider: "supabase",
    supabaseUrl: "https://demo.supabase.co",
    supabaseAnonKey: "sb_publishable_123",
  });
  assert.deepEqual(parsed, {
    provider: "supabase",
    supabaseUrl: "https://demo.supabase.co",
    supabaseAnonKey: "sb_publishable_123",
    loginPath: "/login",
    afterLoginPath: "/",
    resetPasswordPath: "/reset-password",
  });

  const parsedCustom = parseProjectAuthConfig({
    provider: "supabase",
    supabaseUrl: "https://demo.supabase.co",
    supabaseAnonKey: "sb_publishable_123",
    resetPasswordPath: "//evil.com/reset",
  });
  assert.equal(parsedCustom?.resetPasswordPath, "/reset-password");
});

test("PreviewElementLoader enforces authVisibility and interpolates {{user.*}} + submit button types", () => {
  assert.equal(shouldRenderForAuthVisibility("authenticated", true), true);
  assert.equal(shouldRenderForAuthVisibility("authenticated", false), false);
  assert.equal(shouldRenderForAuthVisibility("guest", false), true);
  assert.equal(shouldRenderForAuthVisibility("guest", true), false);

  const elements: EditorElement[] = [
    { id: "guest-link", pageId: "p1", type: "Link", content: "Sign In", href: "/login", settings: { authVisibility: "guest" } },
    { id: "member-greeting", pageId: "p1", type: "Text", content: "Welcome, {{user.name}} ({{user.email}})", settings: { authVisibility: "authenticated" } },
    { id: "submit-btn", pageId: "p1", type: "Button", content: "Submit", settings: { buttonType: "submit" } },
  ];

  const guestHtml = renderToStaticMarkup(
    createElement(
      SiteNavigationProvider,
      {
        value: {
          mode: { kind: "domain", subdomain: "acme" },
          projectId: "proj-1",
          pages: [],
          currentPath: "/",
          user: null,
          authEnabled: true,
          navigate: () => {},
        },
      },
      createElement(PreviewElementLoader, { elements }),
    ),
  );
  assert.match(guestHtml, /Sign In/);
  assert.doesNotMatch(guestHtml, /Welcome,/);
  assert.match(guestHtml, /type="submit"/);

  const user = { id: "u-1", email: "ada@example.com", name: "Ada" };
  const authedHtml = renderToStaticMarkup(
    createElement(
      SiteNavigationProvider,
      {
        value: {
          mode: { kind: "domain", subdomain: "acme" },
          projectId: "proj-1",
          pages: [],
          currentPath: "/",
          user,
          authEnabled: true,
          navigate: () => {},
        },
      },
      createElement(PreviewElementLoader, { elements, data: { user } }),
    ),
  );
  assert.doesNotMatch(authedHtml, /Sign In/);
  assert.match(authedHtml, /Welcome, Ada \(ada@example\.com\)/);
});

test("fetchSubdomainSite and fetchPreviewSite block protected pages before reading elements or CMS items", async () => {
  const project = {
    id: "proj-1",
    name: "Portal",
    ownerId: "u1",
    published: true,
    subdomain: "portal",
    authConfig: {
      provider: "supabase" as const,
      supabaseUrl: "https://demo.supabase.co",
      supabaseAnonKey: "sb_publishable_123",
      loginPath: "/login",
      afterLoginPath: "/dashboard",
    },
    createdAt: "2026-11-26T00:00:00Z",
    updatedAt: "2026-11-26T00:00:00Z",
    views: 0,
  };
  const pages: ApiPage[] = [
    { id: "p-login", projectId: "proj-1", name: "Login", slug: "login", type: "sp", requireAuth: false, createdAt: "", updatedAt: "" },
    { id: "p-dash", projectId: "proj-1", name: "Dashboard", slug: "dashboard", type: "sp", requireAuth: true, createdAt: "", updatedAt: "" },
  ];

  let elementsCalled = false;
  await assert.rejects(
    fetchSubdomainSite(
      "portal",
      {
        projectBySubdomain: async () => project,
        pages: async () => pages,
        elements: async () => {
          elementsCalled = true;
          return [{ id: "secret", pageId: "p-dash", type: "Text", content: "Top secret" }];
        },
        resolveAuth: async (_proj, page, path) =>
          page.requireAuth
            ? { user: null, redirectTo: `/login?next=${encodeURIComponent(path)}` }
            : { user: null },
      },
      "/dashboard",
    ),
    (err: unknown) =>
      err instanceof AuthRedirectError && err.location === "/login?next=%2Fdashboard",
  );
  assert.equal(elementsCalled, false, "protected elements must never be fetched before auth succeeds");

  const authed = await fetchPreviewSite(
    "proj-1",
    {
      draftToken: async () => undefined,
      project: async () => project,
      pages: async () => pages,
      elements: async () => [{ id: "secret", pageId: "p-dash", type: "Text", content: "Hello {{user.name}}" }],
      resolveAuth: async () => ({
        user: { id: "u-1", email: "ada@example.com", name: "Ada" },
      }),
    },
    "/dashboard",
  );
  assert.equal(authed.user?.email, "ada@example.com");
  assert.equal(authed.elements.length, 1);
});

test("validateAvatarUrl allows https/http/relative paths and blocks unsafe schemes", () => {
  assert.deepEqual(validateAvatarUrl("https://cdn.example.com/a.png"), {
    valid: true,
    normalized: "https://cdn.example.com/a.png",
  });
  assert.deepEqual(validateAvatarUrl("/avatars/ada.png"), {
    valid: true,
    normalized: "/avatars/ada.png",
  });
  assert.deepEqual(validateAvatarUrl("   "), {
    valid: true,
    normalized: "",
  });
  for (const bad of [
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "//evil.com/avatar.png",
    "not a url",
  ]) {
    assert.equal(validateAvatarUrl(bad).valid, false, `must reject ${bad}`);
  }
});

test("resolveInputDefaultValue and InputView prefill user fields and strip missing user placeholders", () => {
  const user = { id: "u-1", email: "ada@example.com", name: "Ada" };
  assert.equal(resolveInputDefaultValue("{{user.name}}", undefined, user), "Ada");
  assert.equal(resolveInputDefaultValue("{{user.avatarUrl}}", undefined, user), "");

  const profileInputs: EditorElement[] = [
    {
      id: "inp-name",
      pageId: "p1",
      type: "Input",
      content: "",
      settings: { name: "name", type: "text", defaultValue: "{{user.name}}" },
    },
    {
      id: "inp-avatar",
      pageId: "p1",
      type: "Input",
      content: "",
      settings: { name: "avatarUrl", type: "url", defaultValue: "{{user.avatarUrl}}" },
    },
  ];
  const html = renderToStaticMarkup(
    createElement(
      SiteNavigationProvider,
      {
        value: {
          mode: { kind: "domain", subdomain: "acme" },
          projectId: "proj-1",
          pages: [],
          currentPath: "/account",
          user,
          authEnabled: true,
          navigate: () => {},
        },
      },
      createElement(PreviewElementLoader, { elements: profileInputs }),
    ),
  );
  assert.match(html, /value="Ada"/);
  assert.doesNotMatch(html, /\{\{user\.avatarUrl\}\}/);
});

const TEST_CFG: ProjectAuthConfig = {
  provider: "supabase",
  supabaseUrl: "https://demo.supabase.co",
  supabaseAnonKey: "sb_publishable_123",
  loginPath: "/login",
  afterLoginPath: "/dashboard",
  resetPasswordPath: "/reset-password",
};

function makeAuthCookie(
  projectId: string,
  accessToken = "tok-1",
  refreshToken = "ref-1",
): string {
  const setCookie = buildSessionSetCookie(
    projectId,
    { accessToken, refreshToken, expiresIn: 3600 },
    false,
  );
  return setCookie.split(";")[0] ?? "";
}

test("site-auth account handlers enforce security, refresh expired tokens, and call Supabase endpoints", async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string; body: unknown; auth?: string }> = [];

  const mockFetch: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? "GET";
    const headers = new Headers(init?.headers);
    const rawBody: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    const bodyObj =
      rawBody !== null && typeof rawBody === "object" && !Array.isArray(rawBody)
        ? rawBody
        : undefined;
    calls.push({ url, method, body: rawBody, auth: headers.get("Authorization") ?? undefined });

    if (url.includes("/auth/v1/recover")) {
      return new Response(JSON.stringify({}), { status: 200 });
    }
    if (url.endsWith("/auth/v1/user") && method === "GET") {
      if (headers.get("Authorization") === "Bearer expired-tok") {
        return new Response(JSON.stringify({ message: "JWT expired" }), { status: 401 });
      }
      return new Response(
        JSON.stringify({
          id: "u-1",
          email: "ada@example.com",
          user_metadata: { full_name: "Ada", avatar_url: "https://cdn.example.com/ada.png" },
        }),
        { status: 200 },
      );
    }
    if (url.includes("/auth/v1/token?grant_type=refresh_token")) {
      return new Response(
        JSON.stringify({
          access_token: "fresh-tok",
          refresh_token: "fresh-ref",
          expires_in: 3600,
          user: { id: "u-1", email: "ada@example.com", user_metadata: { full_name: "Ada" } },
        }),
        { status: 200 },
      );
    }
    if (url.includes("/auth/v1/token?grant_type=password")) {
      const passwordField =
        bodyObj && "password" in bodyObj ? bodyObj.password : undefined;
      if (passwordField === "wrong-pass") {
        return new Response(JSON.stringify({ error_description: "Invalid login credentials" }), { status: 400 });
      }
      return new Response(
        JSON.stringify({
          access_token: "verified-tok",
          refresh_token: "verified-ref",
          expires_in: 3600,
          user: { id: "u-1", email: "ada@example.com", user_metadata: { full_name: "Ada" } },
        }),
        { status: 200 },
      );
    }
    if (url.includes("/auth/v1/user") && method === "PUT") {
      const nextEmail =
        bodyObj && "email" in bodyObj && typeof bodyObj.email === "string"
          ? bodyObj.email
          : "ada@example.com";
      return new Response(
        JSON.stringify({
          id: "u-1",
          email: nextEmail,
          user_metadata: { full_name: "Ada Lovelace", avatar_url: "https://cdn.example.com/new.png" },
        }),
        { status: 200 },
      );
    }
    return new Response("Not found", { status: 404 });
  };
  globalThis.fetch = mockFetch;

  try {
    const loadCfg = async () => TEST_CFG;

    // 1. Cross-site forgot-password rejected with 403
    const crossSiteRes = await handleForgotPassword(
      new Request("https://acme.example.com/api/site-auth/forgot-password", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://evil.example.com",
          host: "acme.example.com",
        },
        body: JSON.stringify({ projectId: "proj-1", email: "ada@example.com" }),
      }),
      loadCfg,
    );
    assert.equal(crossSiteRes.status, 403);

    // 2. Preview forgot-password builds callback pointing at /preview/<id>/reset-password
    const forgotRes = await handleForgotPassword(
      new Request("http://localhost:3001/api/site-auth/forgot-password", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.1" },
        body: JSON.stringify({ projectId: "proj-1", email: "ada@example.com", isPreview: true }),
      }),
      loadCfg,
    );
    assert.equal(forgotRes.status, 200);
    assertNoStoreJson(forgotRes);
    const recoverCall = calls.find((c) => c.url.includes("/auth/v1/recover"));
    assert.ok(recoverCall);
    const redirectToParam = new URL(recoverCall.url).searchParams.get("redirect_to");
    assert.ok(redirectToParam);
    assert.equal(
      new URL(redirectToParam).searchParams.get("next"),
      "/preview/proj-1/reset-password",
    );

    // 3. Reset-password requires auth, checks mismatch, and refreshes expired cookie
    const unauthReset = await handleResetPassword(
      new Request("http://localhost:3001/api/site-auth/reset-password", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.2" },
        body: JSON.stringify({ projectId: "proj-1", password: "new-password-1" }),
      }),
      loadCfg,
    );
    assert.equal(unauthReset.status, 401);

    const mismatchReset = await handleResetPassword(
      new Request("http://localhost:3001/api/site-auth/reset-password", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3001",
          cookie: makeAuthCookie("proj-1", "expired-tok", "ref-1"),
          "x-forwarded-for": "10.0.0.3",
        },
        body: JSON.stringify({
          projectId: "proj-1",
          password: "new-password-1",
          confirmPassword: "different-password",
        }),
      }),
      loadCfg,
    );
    assert.equal(mismatchReset.status, 400);

    const okReset = await handleResetPassword(
      new Request("http://localhost:3001/api/site-auth/reset-password", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3001",
          cookie: makeAuthCookie("proj-1", "expired-tok", "ref-1"),
          "x-forwarded-for": "10.0.0.4",
        },
        body: JSON.stringify({
          projectId: "proj-1",
          password: "new-password-1",
          confirmPassword: "new-password-1",
        }),
      }),
      loadCfg,
    );
    assert.equal(okReset.status, 200);
    assertNoStoreJson(okReset);
    assert.ok(okReset.headers.get("set-cookie")?.includes("wb_sb_proj-1="));

    const badAvatarRes = await handleUpdateProfile(
      new Request("http://localhost:3001/api/site-auth/update-profile", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3001",
          cookie: makeAuthCookie("proj-1"),
          "x-forwarded-for": "10.0.0.5",
        },
        body: JSON.stringify({ projectId: "proj-1", avatarUrl: "javascript:alert(1)" }),
      }),
      loadCfg,
    );
    assert.equal(badAvatarRes.status, 400);

    const okProfileRes = await handleUpdateProfile(
      new Request("http://localhost:3001/api/site-auth/update-profile", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3001",
          cookie: makeAuthCookie("proj-1"),
          "x-forwarded-for": "10.0.0.6",
        },
        body: JSON.stringify({
          projectId: "proj-1",
          name: "Ada Lovelace",
          avatarUrl: "https://cdn.example.com/new.png",
          email: "ada.new@example.com",
        }),
      }),
      loadCfg,
    );
    assert.equal(okProfileRes.status, 200);
    assertNoStoreJson(okProfileRes);
    const profileJson: unknown = await okProfileRes.json();
    assert.equal(
      profileJson !== null &&
        typeof profileJson === "object" &&
        "emailChangePending" in profileJson &&
        profileJson.emailChangePending,
      true,
    );

    const wrongCurrentRes = await handleChangePassword(
      new Request("http://localhost:3001/api/site-auth/change-password", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3001",
          cookie: makeAuthCookie("proj-1"),
          "x-forwarded-for": "10.0.0.7",
        },
        body: JSON.stringify({
          projectId: "proj-1",
          currentPassword: "wrong-pass",
          newPassword: "better-password-2",
        }),
      }),
      loadCfg,
    );
    assert.equal(wrongCurrentRes.status, 401);

    const okChangeRes = await handleChangePassword(
      new Request("http://localhost:3001/api/site-auth/change-password", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3001",
          cookie: makeAuthCookie("proj-1"),
          "x-forwarded-for": "10.0.0.8",
        },
        body: JSON.stringify({
          projectId: "proj-1",
          currentPassword: "old-password",
          newPassword: "better-password-2",
          confirmPassword: "better-password-2",
        }),
      }),
      loadCfg,
    );
    assert.equal(okChangeRes.status, 200);
    assertNoStoreJson(okChangeRes);
    assert.ok(okChangeRes.headers.get("set-cookie")?.includes("wb_sb_proj-1="));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("OAuth PKCE start and callback exchange code for HttpOnly session cookie", async () => {
  const originalFetch = globalThis.fetch;
  let capturedTokenBody: unknown = null;

  const mockFetch: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes("/auth/v1/token?grant_type=pkce")) {
      capturedTokenBody = typeof init?.body === "string" ? JSON.parse(init.body) : null;
      return new Response(
        JSON.stringify({
          access_token: "oauth-access-1",
          refresh_token: "oauth-refresh-1",
          expires_in: 3600,
          user: {
            id: "oauth-u1",
            email: "grace@example.com",
            app_metadata: { role: "vip", roles: ["member"] },
          },
        }),
        { status: 200 },
      );
    }
    return new Response("Not found", { status: 404 });
  };
  globalThis.fetch = mockFetch;

  try {
    const restrictedCfg: ProjectAuthConfig = {
      ...TEST_CFG,
      oauthProviders: ["google"],
    };
    const loadCfg = async () => restrictedCfg;

    // 1. Disabled provider returns 403
    const disabledRes = await handleOAuthStart(
      new Request("http://localhost:3001/api/site-auth/oauth?projectId=proj-1&provider=github", {
        headers: { "x-forwarded-for": "10.0.1.1" },
      }),
      loadCfg,
    );
    assert.equal(disabledRes.status, 403);

    // 2. Enabled provider redirects to Supabase authorize with S256 challenge and PKCE cookie
    const startRes = await handleOAuthStart(
      new Request("http://localhost:3001/api/site-auth/oauth?projectId=proj-1&provider=google&next=/account", {
        headers: { "x-forwarded-for": "10.0.1.2" },
      }),
      loadCfg,
    );
    assert.equal(startRes.status, 302);
    const location = startRes.headers.get("location") ?? "";
    const authUrl = new URL(location);
    assert.equal(authUrl.origin, "https://demo.supabase.co");
    assert.equal(authUrl.pathname, "/auth/v1/authorize");
    assert.equal(authUrl.searchParams.get("provider"), "google");
    assert.equal(authUrl.searchParams.get("code_challenge_method"), "s256");
    assert.ok(authUrl.searchParams.get("code_challenge"));
    const pkceCookieHeader = startRes.headers.get("set-cookie") ?? "";
    assert.match(pkceCookieHeader, /wb_sb_pkce_proj-1=/);
    const pkceCookiePair = pkceCookieHeader.split(";")[0] ?? "";

    // 3. Callback without PKCE cookie fails with 400
    const missingCookieRes = await handleAuthCallback(
      new Request("http://localhost:3001/api/site-auth/callback?projectId=proj-1&code=abc&next=/account"),
      loadCfg,
    );
    assert.equal(missingCookieRes.status, 400);

    // 4. Callback with PKCE cookie exchanges code, sets session cookie, clears PKCE cookie, and redirects
    const cbRes = await handleAuthCallback(
      new Request("http://localhost:3001/api/site-auth/callback?projectId=proj-1&code=auth-code-99&next=/account", {
        headers: { cookie: pkceCookiePair },
      }),
      loadCfg,
    );
    assert.equal(cbRes.status, 302);
    assert.equal(cbRes.headers.get("location"), "/account");
    assert.ok(
      capturedTokenBody !== null &&
        typeof capturedTokenBody === "object" &&
        "auth_code" in capturedTokenBody &&
        capturedTokenBody.auth_code === "auth-code-99",
    );
    const cbSetCookie = cbRes.headers.get("set-cookie") ?? "";
    assert.match(cbSetCookie, /wb_sb_proj-1=/);
    assert.match(cbSetCookie, /wb_sb_pkce_proj-1=;/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("RBAC role helpers, element role gating, AuthForbiddenError, and OAuth button render", async () => {
  assert.deepEqual(normalizeAllowedRoles(" Admin, vip, admin, bad role! "), ["admin", "vip"]);
  const member = { id: "u1", email: "m@example.com", role: "member", roles: ["vip"] };
  assert.deepEqual(getUserRoles(member), ["member", "vip"]);
  assert.equal(hasAnyRequiredRole(member, ["admin", "vip"]), true);
  assert.equal(hasAnyRequiredRole(member, ["admin"]), false);

  assert.equal(shouldRenderForAuthVisibility("roles", member, ["vip"]), true);
  assert.equal(shouldRenderForAuthVisibility("roles", member, ["admin"]), false);
  assert.equal(shouldRenderForAuthVisibility("authenticated", member, ["admin"]), false);

  const elements: EditorElement[] = [
    {
      id: "vip-banner",
      pageId: "p1",
      type: "Text",
      content: "VIP Lounge",
      settings: { authVisibility: "roles", authRoles: ["vip"] },
    },
    {
      id: "admin-panel",
      pageId: "p1",
      type: "Text",
      content: "Admin Controls",
      settings: { authVisibility: "roles", authRoles: ["admin"] },
    },
    {
      id: "google-btn",
      pageId: "p1",
      type: "Button",
      content: "Continue with Google",
      settings: { buttonType: "button", authAction: "oauth", oauthProvider: "google" },
    },
  ];
  const html = renderToStaticMarkup(
    createElement(
      SiteNavigationProvider,
      {
        value: {
          mode: { kind: "domain", subdomain: "acme" },
          projectId: "proj-1",
          pages: [],
          currentPath: "/",
          user: member,
          authEnabled: true,
          navigate: () => {},
        },
      },
      createElement(PreviewElementLoader, { elements }),
    ),
  );
  assert.match(html, /VIP Lounge/);
  assert.doesNotMatch(html, /Admin Controls/);
  assert.match(html, /Continue with Google/);

  const project = {
    id: "proj-1",
    name: "Portal",
    ownerId: "u1",
    published: true,
    subdomain: "portal",
    authConfig: TEST_CFG,
    createdAt: "",
    updatedAt: "",
    views: 0,
  };
  const pages: ApiPage[] = [
    { id: "p-admin", projectId: "proj-1", name: "Admin", slug: "admin", type: "sp", requireAuth: true, allowedRoles: ["admin"], createdAt: "", updatedAt: "" },
  ];
  await assert.rejects(
    fetchSubdomainSite(
      "portal",
      {
        projectBySubdomain: async () => project,
        pages: async () => pages,
        elements: async () => [],
        resolveAuth: async () => ({ user: member, forbidden: true }),
      },
      "/admin",
    ),
    (err: unknown) => err instanceof AuthForbiddenError && err.status === 403,
  );

  const assertion = await signSiteUserAssertion("proj-1", member, "shared-secret", 60);
  assert.ok(assertion && assertion.split(".").length === 2);
});

test("core login, signup, magic-link, session handoff, logout, OTP callback, and rate limiting", async () => {
  const originalFetch = globalThis.fetch;
  let signOutCalled = false;

  const mockFetch: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const bodyText = typeof init?.body === "string" ? init.body : "";
    const parsedBody: unknown = bodyText ? JSON.parse(bodyText) : null;

    if (url.includes("/auth/v1/token?grant_type=password")) {
      return new Response(
        JSON.stringify({
          access_token: "login-tok",
          refresh_token: "login-ref",
          expires_in: 3600,
          user: {
            id: "u-login",
            email: "ada@example.com",
            app_metadata: { roles: ["member"] },
            user_metadata: { role: "admin", full_name: "Ada" },
          },
        }),
        { status: 200 },
      );
    }
    if (url.includes("/auth/v1/signup")) {
      const email =
        parsedBody !== null && typeof parsedBody === "object" && "email" in parsedBody
          ? parsedBody.email
          : "";
      if (email === "confirm@example.com") {
        return new Response(JSON.stringify({ user: { id: "pending" } }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          access_token: "signup-tok",
          refresh_token: "signup-ref",
          expires_in: 3600,
          user: { id: "u-signup", email: String(email) },
        }),
        { status: 200 },
      );
    }
    if (url.includes("/auth/v1/otp")) {
      return new Response(JSON.stringify({}), { status: 200 });
    }
    if (url.includes("/auth/v1/verify")) {
      return new Response(
        JSON.stringify({
          access_token: "otp-tok",
          refresh_token: "otp-ref",
          expires_in: 3600,
          user: { id: "u-otp", email: "ada@example.com" },
        }),
        { status: 200 },
      );
    }
    if (url.endsWith("/auth/v1/user")) {
      const auth = new Headers(init?.headers).get("Authorization");
      if (auth === "Bearer invalid-handoff-tok") {
        return new Response(JSON.stringify({ error: "invalid_jwt" }), { status: 401 });
      }
      return new Response(
        JSON.stringify({
          id: "u-handoff",
          email: "ada@example.com",
          app_metadata: { roles: ["vip"] },
          user_metadata: { role: "superadmin", roles: ["admin"] },
        }),
        { status: 200 },
      );
    }
    if (url.includes("/auth/v1/logout")) {
      signOutCalled = true;
      return new Response(null, { status: 204 });
    }
    return new Response("Not found", { status: 404 });
  };
  globalThis.fetch = mockFetch;

  try {
    const loadCfg = async () => TEST_CFG;

    const loginRes = await handleLogin(
      new Request("http://localhost:3001/api/site-auth/login", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.1" },
        body: JSON.stringify({
          projectId: "proj-1",
          email: "ada@example.com",
          password: "correct-horse-battery",
          next: "//evil.example.com/phish",
        }),
      }),
      loadCfg,
    );
    assert.equal(loginRes.status, 200);
    assertNoStoreJson(loginRes);
    assert.match(loginRes.headers.get("set-cookie") ?? "", /wb_sb_proj-1=/);
    const loginData: unknown = await loginRes.json();
    assert.ok(loginData !== null && typeof loginData === "object" && "redirectTo" in loginData && loginData.redirectTo === "/dashboard");
    assert.ok("user" in loginData && loginData.user !== null && typeof loginData.user === "object" && "roles" in loginData.user);
    assert.deepEqual(loginData.user.roles, ["member"]);

    const confirmSignupRes = await handleSignup(
      new Request("http://localhost:3001/api/site-auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.2" },
        body: JSON.stringify({
          projectId: "proj-1",
          email: "confirm@example.com",
          password: "password123",
        }),
      }),
      loadCfg,
    );
    assert.equal(confirmSignupRes.status, 200);
    assertNoStoreJson(confirmSignupRes);
    assert.equal(confirmSignupRes.headers.get("set-cookie"), null);
    const confirmBody: unknown = await confirmSignupRes.json();
    assert.ok(confirmBody !== null && typeof confirmBody === "object" && "confirmationRequired" in confirmBody && confirmBody.confirmationRequired === true);

    const magicRes = await handleMagicLink(
      new Request("http://localhost:3001/api/site-auth/magic-link", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.3" },
        body: JSON.stringify({ projectId: "proj-1", email: "ada@example.com" }),
      }),
      loadCfg,
    );
    assert.equal(magicRes.status, 200);
    assertNoStoreJson(magicRes);

    const badHandoffRes = await handleSessionHandoff(
      new Request("http://localhost:3001/api/site-auth/session", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.4" },
        body: JSON.stringify({ projectId: "proj-1", accessToken: "invalid-handoff-tok" }),
      }),
      loadCfg,
    );
    assert.equal(badHandoffRes.status, 401);

    const okHandoffRes = await handleSessionHandoff(
      new Request("http://localhost:3001/api/site-auth/session", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.5" },
        body: JSON.stringify({ projectId: "proj-1", accessToken: "valid-handoff-tok", next: "/vip" }),
      }),
      loadCfg,
    );
    assert.equal(okHandoffRes.status, 200);
    assertNoStoreJson(okHandoffRes);
    assert.match(okHandoffRes.headers.get("set-cookie") ?? "", /wb_sb_proj-1=/);

    const malformedSession = await resolveAuthenticatedSession(TEST_CFG, "proj-1", "wb_sb_proj-1=not_valid_json", false);
    assert.equal(malformedSession.ok, false);
    assert.match(malformedSession.setCookieHeader ?? "", /Max-Age=0/);

    const validSession = await resolveAuthenticatedSession(TEST_CFG, "proj-1", makeAuthCookie("proj-1", "valid-tok"), false);
    assert.equal(validSession.ok, true);
    if (validSession.ok) {
      assert.deepEqual(validSession.user.roles, ["vip"]);
    }

    const getMissingProjectRes = await handleGetSession(
      new Request("http://localhost:3001/api/site-auth/session", {
        method: "GET",
        headers: { "sec-fetch-site": "same-origin" },
      }),
      loadCfg,
    );
    assert.equal(getMissingProjectRes.status, 400);

    const getCrossSiteRes = await handleGetSession(
      new Request("http://localhost:3001/api/site-auth/session?projectId=proj-1", {
        method: "GET",
        headers: { "sec-fetch-site": "cross-site" },
      }),
      loadCfg,
    );
    assert.equal(getCrossSiteRes.status, 403);

    const getUnauthRes = await handleGetSession(
      new Request("http://localhost:3001/api/site-auth/session?projectId=proj-1", {
        method: "GET",
        headers: { "sec-fetch-site": "same-origin" },
      }),
      loadCfg,
    );
    assert.equal(getUnauthRes.status, 200);
    assertNoStoreJson(getUnauthRes);
    assert.deepEqual(await getUnauthRes.json(), {
      ok: true,
      authenticated: false,
      user: null,
    });

    const getAuthRes = await handleGetSession(
      new Request("http://localhost:3001/api/site-auth/session?projectId=proj-1", {
        method: "GET",
        headers: {
          "sec-fetch-site": "same-origin",
          cookie: makeAuthCookie("proj-1", "valid-tok"),
        },
      }),
      loadCfg,
    );
    assert.equal(getAuthRes.status, 200);
    assertNoStoreJson(getAuthRes);
    assert.ok(validSession.ok);
    const getAuthBody: unknown = await getAuthRes.json();
    assert.deepEqual(getAuthBody, {
      ok: true,
      authenticated: true,
      user: validSession.user,
    });

    const logoutRes = await handleLogout(
      new Request("http://localhost:3001/api/site-auth/logout", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3001",
          cookie: makeAuthCookie("proj-1", "tok-logout"),
        },
        body: JSON.stringify({ projectId: "proj-1" }),
      }),
      loadCfg,
    );
    assert.equal(logoutRes.status, 200);
    assertNoStoreJson(logoutRes);
    assert.equal(signOutCalled, true);
    assert.match(logoutRes.headers.get("set-cookie") ?? "", /Max-Age=0/);

    const otpConfirmRes = await handleAuthCallback(
      new Request("http://localhost:3001/api/site-auth/callback?projectId=proj-1&token_hash=hash-123&type=recovery&next=/reset-password"),
      loadCfg,
    );
    assert.equal(otpConfirmRes.status, 200);
    assert.match(otpConfirmRes.headers.get("content-type") ?? "", /^text\/html/);
    assert.doesNotMatch(otpConfirmRes.headers.get("set-cookie") ?? "", /wb_sb_proj-1=/);
    const csrfCookieHeader = otpConfirmRes.headers.get("set-cookie") ?? "";
    const csrfMatch = /wb_sb_cb_proj-1=([^;]+)/.exec(csrfCookieHeader);
    assert.ok(csrfMatch?.[1]);

    const otpPostRes = await handleAuthCallback(
      new Request("http://localhost:3001/api/site-auth/callback", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3001",
          cookie: `wb_sb_cb_proj-1=${csrfMatch[1]}`,
        },
        body: JSON.stringify({
          projectId: "proj-1",
          tokenHash: "hash-123",
          type: "recovery",
          next: "/reset-password",
          csrf: decodeURIComponent(csrfMatch[1]),
        }),
      }),
      loadCfg,
    );
    assert.equal(otpPostRes.status, 303);
    assert.equal(otpPostRes.headers.get("location"), "/reset-password");
    assert.match(otpPostRes.headers.get("set-cookie") ?? "", /wb_sb_proj-1=/);

    const errCbRes = await handleAuthCallback(
      new Request("http://localhost:3001/api/site-auth/callback?projectId=proj-1&error=access_denied&error_description=%3Cscript%3E"),
      loadCfg,
    );
    assert.equal(errCbRes.status, 400);
    assert.match(errCbRes.headers.get("content-type") ?? "", /^text\/plain/);

    const hashCbRes = await handleAuthCallback(
      new Request("http://localhost:3001/api/site-auth/callback?projectId=proj-1&next=/account"),
      loadCfg,
    );
    assert.equal(hashCbRes.status, 200);
    assert.match(hashCbRes.headers.get("content-type") ?? "", /^text\/html/);

    let rateLimited = false;
    for (let i = 0; i < 30; i += 1) {
      const res = await handleLogin(
        new Request("http://localhost:3001/api/site-auth/login", {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": "10.9.9.9" },
          body: JSON.stringify({ projectId: "proj-rate", email: "ada@example.com", password: "pw" }),
        }),
        loadCfg,
      );
      if (res.status === 429) {
        rateLimited = true;
        break;
      }
    }
    assert.equal(rateLimited, true, "expected rate limit 429 after burst");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Site runtime blocks dynamic CMS fetch before role check and distinguishes auth vs collection forms", async () => {
  assert.equal(
    resolveClientNextPath({
      queryNext: "https://evil.example.com",
      configuredRedirect: "/account",
      defaultHome: "/",
    }),
    "/",
  );
  assert.equal(
    resolveClientNextPath({
      configuredRedirect: "/account",
      defaultHome: "/",
    }),
    "/account",
  );

  let cmsFetched = false;
  let elementsFetched = false;
  await assert.rejects(
    fetchPreviewSite(
      "proj-1",
      {
        draftToken: async () => undefined,
        project: async () => ({
          id: "proj-1",
          name: "Portal",
          ownerId: "u1",
          published: true,
          authConfig: TEST_CFG,
          createdAt: "",
          updatedAt: "",
          views: 0,
        }),
        pages: async () => [
          {
            id: "dp-notes",
            projectId: "proj-1",
            name: "Note Detail",
            slug: "notes",
            type: "dp",
            contentTypeId: "ct-notes",
            requireAuth: true,
            allowedRoles: ["vip"],
            createdAt: "",
            updatedAt: "",
          },
        ],
        resolveAuth: async () => ({
          user: { id: "u1", email: "m@example.com", roles: ["member"] },
          forbidden: true,
        }),
        cmsItem: async () => {
          cmsFetched = true;
          return { id: "item-1" };
        },
        elements: async () => {
          elementsFetched = true;
          return [];
        },
      },
      "/notes/secret-slug",
    ),
    (err: unknown) => err instanceof AuthForbiddenError && err.status === 403,
  );
  assert.equal(cmsFetched, false);
  assert.equal(elementsFetched, false);

  const uiHtml = renderToStaticMarkup(
    createElement(
      SiteNavigationProvider,
      {
        value: {
          mode: { kind: "domain", subdomain: "acme" },
          projectId: "proj-1",
          pages: [],
          currentPath: "/",
          user: null,
          authEnabled: true,
          navigate: () => {},
        },
      },
      createElement(PreviewElementLoader, {
        elements: [
          {
            id: "auth-form",
            pageId: "p1",
            type: "Form",
            content: "",
            elements: [],
            settings: { authAction: "login" },
          },
          {
            id: "cms-form",
            pageId: "p1",
            type: "Form",
            content: "",
            elements: [],
            settings: { collectionId: "catering" },
          },
          {
            id: "oauth-btn",
            pageId: "p1",
            type: "Button",
            content: "Google",
            href: "/dashboard",
            settings: { authAction: "oauth", oauthProvider: "google" },
          },
        ],
      }),
    ),
  );
  const hpMatches = uiHtml.match(/name="_hp"/g) ?? [];
  assert.equal(hpMatches.length, 1, "only managed CMS form should render _hp honeypot");
  assert.doesNotMatch(uiHtml, /<a[^>]*>Google<\/a>/);
  assert.match(uiHtml, /<button[^>]*>Google<\/button>/);
});

test("projectSettingsState preserves oauthProviders/resetPasswordPath and sites CMS proxy enforces auth headers and cache-control", async () => {
  const extracted = extractProjectSettings({
    name: "Member Portal",
    authConfig: {
      provider: "supabase",
      supabaseUrl: "https://demo.supabase.co",
      supabaseAnonKey: "sb_publishable_123",
      loginPath: "/signin",
      afterLoginPath: "/app",
      resetPasswordPath: "/update-pw",
      oauthProviders: ["GitHub", "google", "github"],
    },
  });
  assert.equal(extracted.authEnabled, true);
  assert.equal(extracted.authResetPasswordPath, "/update-pw");
  assert.deepEqual(extracted.oauthProviders, ["github", "google"]);

  const modified = {
    ...extracted,
    oauthProviders: ["google" as const],
  };
  assert.equal(areProjectSettingsEqual(extracted, { ...extracted }), true);
  assert.equal(areProjectSettingsEqual(extracted, modified), false);

  const payload = buildProjectUpdatePayload({
    projectId: "proj-1",
    state: extracted,
  });
  assert.deepEqual(payload.authConfig?.oauthProviders, ["github", "google"]);
  assert.equal(payload.authConfig?.resetPasswordPath, "/update-pw");

  const prevSecret = process.env.SITE_AUTH_INTERNAL_SECRET;
  const user = { id: "u-1", email: "ada@example.com", roles: ["vip"] };
  const cookieHeader = makeAuthCookie("proj-1", "tok-abc");
  try {
    process.env.SITE_AUTH_INTERNAL_SECRET = "test-internal-secret";
    const signedHeaders = await buildVisitorAuthHeaders("proj-1", user, cookieHeader);
    assert.ok(signedHeaders["X-Site-User-Assertion"]);
    assert.equal(signedHeaders["X-Site-Auth-Token"], undefined);

    delete process.env.SITE_AUTH_INTERNAL_SECRET;
    const tokenHeaders = await buildVisitorAuthHeaders("proj-1", user, cookieHeader);
    assert.equal(tokenHeaders["X-Site-Auth-Token"], "tok-abc");
    const overrideHeaders = await buildVisitorAuthHeaders("proj-1", user, cookieHeader, "refreshed-tok");
    assert.equal(overrideHeaders["X-Site-Auth-Token"], "refreshed-tok");
  } finally {
    if (prevSecret !== undefined) {
      process.env.SITE_AUTH_INTERNAL_SECRET = prevSecret;
    } else {
      delete process.env.SITE_AUTH_INTERNAL_SECRET;
    }
  }

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes("/api/v1/projects/public/proj-1")) {
      return new Response(JSON.stringify({ id: "proj-1", authConfig: TEST_CFG }), { status: 200 });
    }
    return new Response("Unauthorized", { status: 401 });
  };
  try {
    let draftTokSeen = "";
    const draftRes = await serveCmsReadRequest({
      request: new Request("https://acme.example.com/api/cms/notes?projectId=proj-1", {
        headers: { cookie: "wb_preview_proj-1=prev-tok-1" },
      }),
      projectId: "proj-1",
      errorLabel: "fetch CMS content",
      fetchDraft: async (tok) => {
        draftTokSeen = tok;
        return [{ id: "draft-1" }];
      },
      fetchScoped: async () => [],
      fetchPublic: async () => [],
    });
    assert.equal(draftRes.status, 200);
    assert.equal(draftTokSeen, "prev-tok-1");
    assert.equal(draftRes.headers.get("cache-control"), "private, no-store");
    assert.equal(draftRes.headers.get("vary"), "Cookie");

    const scopedErrRes = await serveCmsReadRequest({
      request: new Request("https://acme.example.com/api/cms/notes?projectId=proj-1", {
        headers: { cookie: "wb_sb_proj-1=corrupted" },
      }),
      projectId: "proj-1",
      errorLabel: "fetch CMS content",
      fetchDraft: async () => [],
      fetchScoped: async () => {
        throw new ApiError("Authentication required", 401, "unauthorized");
      },
      fetchPublic: async () => [],
    });
    assert.equal(scopedErrRes.status, 401);
    assert.equal(scopedErrRes.headers.get("cache-control"), "private, no-store");
    assert.match(scopedErrRes.headers.get("set-cookie") ?? "", /Max-Age=0/);

    const pubRes = await serveCmsReadRequest({
      request: new Request("https://acme.example.com/api/cms/blog"),
      projectId: "",
      errorLabel: "fetch CMS content",
      fetchDraft: async () => [],
      fetchScoped: async () => [],
      fetchPublic: async () => [{ id: "pub-1" }],
    });
    assert.equal(pubRes.status, 200);
    assert.match(pubRes.headers.get("cache-control") ?? "", /public/);
    assert.equal(pubRes.headers.get("vary"), "Cookie");

    const anonAuth = await resolveVisitorHeadersForRequest("proj-1", new Request("https://acme.example.com/api/cms/notes"));
    assert.equal(anonAuth.authenticated, false);
    assert.deepEqual(anonAuth.headers, {});
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(isPageAuthProtected({ requireAuth: true }), true);
  assert.equal(isPageAuthProtected({ allowedRoles: ["vip"] }), true);
  assert.equal(isPageAuthProtected({ requireAuth: false, allowedRoles: [] }), false);
  assert.deepEqual(resolveMissingAuthConfigOutcome({ requireAuth: true }), {
    user: null,
    forbidden: true,
  });
  assert.deepEqual(resolveMissingAuthConfigOutcome({ allowedRoles: ["admin"] }), {
    user: null,
    forbidden: true,
  });
  assert.deepEqual(resolveMissingAuthConfigOutcome({ requireAuth: false }), {
    user: null,
  });

  assert.equal(
    verifySameOriginRequest(
      new Request("https://acme.example.com/api/site-auth/login", {
        method: "POST",
        headers: {
          host: "acme.example.com",
          referer: "https://evil.example.com/phish",
        },
      }),
    ),
    false,
  );
  assert.equal(
    verifySameOriginRequest(
      new Request("https://acme.example.com/api/site-auth/login", {
        method: "POST",
        headers: {
          host: "acme.example.com",
          origin: "http://acme.example.com",
        },
      }),
    ),
    false,
  );
  assert.equal(
    verifySameOriginRequest(
      new Request("https://acme.example.com/api/site-auth/login", {
        method: "POST",
        headers: {
          host: "acme.example.com",
          "sec-fetch-site": "same-site",
          origin: "https://acme.example.com",
        },
      }),
    ),
    false,
  );
  assert.equal(
    verifySameOriginRequest(
      new Request("https://acme.example.com/api/site-auth/login", {
        method: "POST",
        headers: {
          host: "acme.example.com",
          cookie: "wb_sb_proj-1=abc",
        },
      }),
    ),
    false,
  );
  assert.equal(
    verifySameOriginRequest(
      new Request("https://acme.example.com/api/site-auth/login", {
        method: "POST",
        headers: {
          host: "acme.example.com",
          referer: "https://acme.example.com/login",
          "x-forwarded-host": "evil.example.com/badpath",
        },
      }),
    ),
    true,
  );
  assert.equal(
    requestOriginOf(
      new Request("https://acme.example.com/api/site-auth/login", {
        headers: {
          host: "acme.example.com",
          "x-forwarded-host": "evil.example.com",
        },
      }),
    ),
    "https://acme.example.com",
  );

  for (let i = 0; i < 25; i += 1) {
    const req = new Request("https://acme.example.com/api/site-auth/login", {
      headers: { "x-forwarded-for": `198.51.100.${i}, 203.0.113.5` },
    });
    assert.equal(checkAuthRateLimit(req, "proj-xff", "login"), true);
  }
  assert.equal(
    checkAuthRateLimit(
      new Request("https://acme.example.com/api/site-auth/login", {
        headers: { "x-forwarded-for": "198.51.100.250, 203.0.113.5" },
      }),
      "proj-xff",
      "login",
    ),
    false,
  );

  const prevSiteSecret = process.env.SITE_AUTH_INTERNAL_SECRET;
  let seenElementSecret: string | null = null;
  let seenPageSecret: string | null = null;
  const origFetch2 = globalThis.fetch;
  process.env.SITE_AUTH_INTERNAL_SECRET = "ssr-secret-123";
  globalThis.fetch = async (input, init) => {
    const u = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (u.includes("/elements/public/")) {
      seenElementSecret = new Headers(init?.headers).get("X-Site-Internal-Secret");
    }
    if (u.includes("/pages/public/")) {
      seenPageSecret = new Headers(init?.headers).get("X-Site-Internal-Secret");
    }
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    await fetchPublicElements("proj-1", true);
    await fetchPublicPages("proj-1", true);
    assert.equal(seenElementSecret, "ssr-secret-123");
    assert.equal(seenPageSecret, "ssr-secret-123");
  } finally {
    globalThis.fetch = origFetch2;
    if (prevSiteSecret !== undefined) {
      process.env.SITE_AUTH_INTERNAL_SECRET = prevSiteSecret;
    } else {
      delete process.env.SITE_AUTH_INTERNAL_SECRET;
    }
  }

  const origFetch3 = globalThis.fetch;
  globalThis.fetch = async () => new Response("Service Unavailable", { status: 503 });
  try {
    const outageSession = await resolveSiteSessionFromCookie(
      TEST_CFG,
      "proj-1",
      makeAuthCookie("proj-1", "valid-tok", "ref-1"),
      true,
    );
    assert.equal(outageSession.user, null);
    assert.equal(outageSession.transientError, true);
    assert.equal(outageSession.setCookieHeader, undefined);
  } finally {
    globalThis.fetch = origFetch3;
  }

  const ssrFiltered = await fetchPreviewSite(
    "proj-1",
    {
      draftToken: async () => undefined,
      project: async () => ({
        id: "proj-1",
        name: "Site",
        ownerId: "u1",
        published: true,
        createdAt: "",
        updatedAt: "",
        views: 0,
      }),
      pages: async () => [
        {
          id: "pg-1",
          projectId: "proj-1",
          name: "Home",
          slug: "",
          type: "page",
          createdAt: "",
          updatedAt: "",
        },
      ],
      elements: async () => [
        { id: "pub-el", pageId: "pg-1", type: "Text", content: "Public" },
        {
          id: "secret-el",
          pageId: "pg-1",
          type: "Text",
          content: "Members Only Secret",
          settings: { authVisibility: "authenticated" },
        },
      ],
      resolveAuth: async () => ({ user: null }),
    },
    "/",
  );
  assert.deepEqual(ssrFiltered.elements.map((e) => e.id), ["pub-el"]);

  const cleanHtml = sanitizeRichTextHtml(
    '<p>Hello<script>alert(1)</script> <a href="https://example.com" target="_blank" rel=nofollow>Read more</a> <a href="https://example.com" target="_blank" rel="opener">Link 2</a></p>',
  );
  assert.doesNotMatch(cleanHtml, /<script|\bopener\b/);
  assert.match(cleanHtml, /rel="nofollow noopener noreferrer"/);

  const cleanText = sanitizeTextContent(
    '<b>Hi</b><style>body{display:none}</style><form><input type="password"></form>',
  );
  assert.match(cleanText, /<b>Hi<\/b>/);
  assert.doesNotMatch(cleanText, /<style|<form|<input/i);

  assert.equal(isSafeRedirectHref("/dashboard"), true);
  assert.equal(isSafeRedirectHref("https://example.com/done"), true);
  assert.equal(isSafeRedirectHref("//evil.example.com"), false);
  assert.equal(isSafeRedirectHref("javascript:alert(1)"), false);
  assert.equal(isSafeRedirectHref("data:text/html,hi"), false);
});
