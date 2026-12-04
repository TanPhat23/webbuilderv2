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
  normalizeAllowedRoles,
  parseProjectAuthConfig,
  resolveInputDefaultValue,
  sanitizeRedirectPath,
  shouldRenderForAuthVisibility,
  validateAvatarUrl,
  validateSupabaseAnonKey,
  validateSupabaseUrl,
  type ProjectAuthConfig,
} from "@webbuilder/site-runtime/auth";
import {
  buildSessionSetCookie,
  signSiteUserAssertion,
} from "@webbuilder/site-runtime/supabase-auth";
import {
  handleAuthCallback,
  handleChangePassword,
  handleForgotPassword,
  handleOAuthStart,
  handleResetPassword,
  handleUpdateProfile,
} from "@webbuilder/site-runtime/preview/supabase-site-auth-handlers";
import type { ApiPage } from "../apps/editor/src/features/projects/services/project.service";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";

function makeJwt(role: string): string {
  const h = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const p = Buffer.from(JSON.stringify({ role, iss: "supabase" })).toString("base64url");
  return `${h}.${p}.signature`;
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
    assert.ok(okReset.headers.get("set-cookie")?.includes("wb_sb_proj-1="));

    // 4. Update-profile rejects unsafe avatarUrl and empty payload, updates name/avatar/email
    const badAvatarRes = await handleUpdateProfile(
      new Request("http://localhost:3001/api/site-auth/update-profile", {
        method: "POST",
        headers: {
          "content-type": "application/json",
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
    const profileJson: unknown = await okProfileRes.json();
    assert.equal(
      profileJson !== null &&
        typeof profileJson === "object" &&
        "emailChangePending" in profileJson &&
        profileJson.emailChangePending,
      true,
    );

    // 5. Change-password rejects wrong current password & same password, succeeds when valid
    const wrongCurrentRes = await handleChangePassword(
      new Request("http://localhost:3001/api/site-auth/change-password", {
        method: "POST",
        headers: {
          "content-type": "application/json",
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
