import type {
  EditorElement,
  Project,
  SiteApiPage,
  SiteAuthUser,
} from "@webbuilder/site-runtime";
import {
  isApiError,
  parseErrorResponse,
} from "@webbuilder/site-runtime/api-error";
import {
  DEFAULT_GO_REQUEST_TIMEOUT_MS as REQUEST_TIMEOUT_MS,
  encodeSlugPath,
  fetchGoJson,
  resolveGoServerBaseUrl,
} from "@webbuilder/site-runtime/lib/go-api-client";
import type { ProjectAuthConfig } from "@webbuilder/site-runtime/auth";
import {
  extractAccessTokenFromCookieHeader,
  isSecureRequest,
  readCookieFromHeader,
  resolveAuthenticatedSession,
  resolveProjectAuthConfig,
  safePreviewCookieName,
  signSiteUserAssertion,
} from "@webbuilder/site-runtime/supabase-auth";

const goServerBaseUrl = resolveGoServerBaseUrl;

export interface PreviewExchangeResult {
  readonly token: string;
  readonly projectId: string;
  readonly expiresIn: number;
}

function isPreviewExchangeResult(value: unknown): value is PreviewExchangeResult {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  return (
    "token" in value &&
    typeof value.token === "string" &&
    value.token.length > 0 &&
    "projectId" in value &&
    typeof value.projectId === "string" &&
    value.projectId.length > 0 &&
    "expiresIn" in value &&
    typeof value.expiresIn === "number" &&
    value.expiresIn > 0
  );
}

export async function exchangePreviewTicket(
  ticket: string,
): Promise<PreviewExchangeResult> {
  const secret = process.env.PREVIEW_INTERNAL_SECRET?.trim() ?? "";
  if (!secret) {
    throw parseErrorResponse(
      503,
      JSON.stringify({ error: "Preview exchange secret is not configured" }),
      { method: "POST", url: "/api/v1/preview/exchange" },
    );
  }
  const raw = await fetchGoJson<unknown>("/api/v1/preview/exchange", {
    method: "POST",
    headers: { "X-Preview-Internal-Secret": secret },
    body: { ticket },
  });
  if (!isPreviewExchangeResult(raw)) {
    throw parseErrorResponse(
      502,
      JSON.stringify({ error: "Invalid preview exchange response" }),
      { method: "POST", url: "/api/v1/preview/exchange" },
    );
  }
  return raw;
}

function internalSiteSecretHeaders(): Readonly<Record<string, string>> {
  const secret =
    process.env.SITE_AUTH_INTERNAL_SECRET?.trim() ||
    process.env.PREVIEW_INTERNAL_SECRET?.trim() ||
    "";
  return secret ? { "X-Site-Internal-Secret": secret } : {};
}

function fetchPublicGoJson<T>(
  path: string,
  extraHeaders: Readonly<Record<string, string>> = {},
): Promise<T> {
  const headers = { ...internalSiteSecretHeaders(), ...extraHeaders };
  return fetchGoJson<T>(
    path,
    Object.keys(headers).length > 0 ? { headers } : {},
  );
}

export function fetchPublicProject(projectId: string): Promise<Project> {
  return fetchPublicGoJson<Project>(
    `/api/v1/projects/public/${encodeURIComponent(projectId)}`,
  );
}

export function fetchPublicProjectBySubdomain(
  subdomain: string,
): Promise<Project> {
  return fetchPublicGoJson<Project>(
    `/api/v1/projects/public/by-subdomain/${encodeURIComponent(subdomain)}`,
  );
}

export function fetchPublicProjectByDomain(domain: string): Promise<Project> {
  return fetchPublicGoJson<Project>(
    `/api/v1/projects/public/by-domain/${encodeURIComponent(domain)}`,
  );
}

export function fetchPublicPages(
  projectId: string,
  previewCache = false,
): Promise<SiteApiPage[]> {
  const query = previewCache ? "?previewCache=1" : "";
  return fetchPublicGoJson<SiteApiPage[]>(
    `/api/v1/pages/public/${encodeURIComponent(projectId)}${query}`,
  );
}

export function fetchPublicElements(
  projectId: string,
  previewCache = false,
): Promise<EditorElement[]> {
  const query = previewCache ? "?previewCache=1" : "";
  return fetchPublicGoJson<EditorElement[]>(
    `/api/v1/elements/public/${encodeURIComponent(projectId)}${query}`,
  );
}

export interface CmsListOptions {
  readonly limit?: number;
  readonly offset?: number;
  readonly sortBy?: "title" | "createdAt" | "updatedAt";
  readonly sortOrder?: "asc" | "desc";
}

export function fetchPublicCmsList(
  contentTypeId: string,
  options: CmsListOptions = {},
): Promise<Record<string, unknown>[]> {
  const params = new URLSearchParams({ contentTypeId });
  if (options.limit !== undefined) params.set("limit", String(options.limit));
  if (options.sortBy) params.set("sortBy", options.sortBy);
  if (options.sortOrder) params.set("sortOrder", options.sortOrder);
  return fetchPublicGoJson<Record<string, unknown>[]>(
    `/api/v1/public/content?${params.toString()}`,
  );
}

export function fetchPublicCmsItem(
  contentTypeId: string,
  slug: string,
): Promise<Record<string, unknown>> {
  return fetchPublicGoJson<Record<string, unknown>>(
    `/api/v1/public/content/${encodeURIComponent(contentTypeId)}/${encodeSlugPath(slug)}`,
  );
}

export async function fetchProjectCmsList(
  projectId: string,
  contentTypeId: string,
  options: CmsListOptions = {},
  visitorHeaders: Readonly<Record<string, string>> = {},
): Promise<Record<string, unknown>[]> {
  const params = new URLSearchParams();
  if (options.limit !== undefined) params.set("limit", String(options.limit));
  if (options.offset) params.set("offset", String(options.offset));
  if (options.sortBy) params.set("sortBy", options.sortBy);
  if (options.sortOrder) params.set("sortOrder", options.sortOrder);
  const query = params.size > 0 ? `?${params.toString()}` : "";
  const page = await fetchPublicGoJson<{ readonly items?: Record<string, unknown>[] }>(
    `/api/v1/public/projects/${encodeURIComponent(projectId)}/collections/${encodeURIComponent(contentTypeId)}/items${query}`,
    visitorHeaders,
  );
  return Array.isArray(page?.items) ? page.items : [];
}

/** A published project's collection fields, by collection id or slug. */
export function fetchProjectCollectionSchema(
  projectId: string,
  collection: string,
): Promise<unknown> {
  return fetchPublicGoJson<unknown>(
    `/api/v1/public/projects/${encodeURIComponent(projectId)}/collections/${encodeURIComponent(collection)}/schema`,
  );
}

export function fetchProjectCmsItem(
  projectId: string,
  contentTypeId: string,
  slug: string,
  visitorHeaders: Readonly<Record<string, string>> = {},
): Promise<Record<string, unknown>> {
  return fetchPublicGoJson<Record<string, unknown>>(
    `/api/v1/public/projects/${encodeURIComponent(projectId)}/collections/${encodeURIComponent(contentTypeId)}/items/${encodeSlugPath(slug)}`,
    visitorHeaders,
  );
}

export async function submitProjectCmsItem(
  projectId: string,
  contentTypeId: string,
  payload: unknown,
  visitorHeaders: Readonly<Record<string, string>> = {},
): Promise<{ readonly status: number; readonly body: unknown }> {
  const url = `${goServerBaseUrl()}/api/v1/public/projects/${encodeURIComponent(projectId)}/collections/${encodeURIComponent(contentTypeId)}/items`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...visitorHeaders,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const text = await response.text().catch(() => "");
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = { error: text };
    }
  }
  return { status: response.status, body };
}

export function deleteProjectCmsItem(
  projectId: string,
  contentTypeId: string,
  itemId: string,
  visitorHeaders: Readonly<Record<string, string>> = {},
): Promise<void> {
  return fetchGoJson<void>(
    `/api/v1/public/projects/${encodeURIComponent(projectId)}/collections/${encodeURIComponent(contentTypeId)}/items/${encodeURIComponent(itemId)}`,
    { method: "DELETE", headers: visitorHeaders },
  );
}

export function fetchPreviewProject(
  projectId: string,
  previewToken: string,
): Promise<Project> {
  return fetchGoJson<Project>(
    `/api/v1/preview/${encodeURIComponent(projectId)}/project`,
    { headers: { "X-Preview-Token": previewToken } },
  );
}

export function fetchPreviewPages(
  projectId: string,
  previewToken: string,
): Promise<SiteApiPage[]> {
  return fetchGoJson<SiteApiPage[]>(
    `/api/v1/preview/${encodeURIComponent(projectId)}/pages`,
    { headers: { "X-Preview-Token": previewToken } },
  );
}

export function fetchPreviewElements(
  projectId: string,
  previewToken: string,
): Promise<EditorElement[]> {
  return fetchGoJson<EditorElement[]>(
    `/api/v1/preview/${encodeURIComponent(projectId)}/elements`,
    { headers: { "X-Preview-Token": previewToken } },
  );
}

export function fetchPreviewCmsList(
  projectId: string,
  contentTypeId: string,
  previewToken: string,
  options: CmsListOptions = {},
): Promise<Record<string, unknown>[]> {
  const params = new URLSearchParams();
  if (options.limit !== undefined) params.set("limit", String(options.limit));
  if (options.offset) params.set("offset", String(options.offset));
  if (options.sortBy) params.set("sortBy", options.sortBy);
  if (options.sortOrder) params.set("sortOrder", options.sortOrder);
  const query = params.size > 0 ? `?${params.toString()}` : "";
  return fetchGoJson<Record<string, unknown>[]>(
    `/api/v1/preview/${encodeURIComponent(projectId)}/cms/${encodeURIComponent(contentTypeId)}${query}`,
    { headers: { "X-Preview-Token": previewToken } },
  );
}

/** A collection's fields as the project owner sees them in Preview. */
export function fetchPreviewCollectionSchema(
  projectId: string,
  collection: string,
  previewToken: string,
): Promise<unknown> {
  return fetchGoJson<unknown>(
    `/api/v1/preview/${encodeURIComponent(projectId)}/cms/${encodeURIComponent(collection)}/schema`,
    { headers: { "X-Preview-Token": previewToken } },
  );
}

export function fetchPreviewCmsItem(
  projectId: string,
  contentTypeId: string,
  slug: string,
  previewToken: string,
): Promise<Record<string, unknown>> {
  return fetchGoJson<Record<string, unknown>>(
    `/api/v1/preview/${encodeURIComponent(projectId)}/cms/${encodeURIComponent(contentTypeId)}/item/${encodeSlugPath(slug)}`,
    { headers: { "X-Preview-Token": previewToken } },
  );
}

export function readPreviewTokenFromCookieHeader(
  cookieHeader: string | null | undefined,
  projectId: string,
): string | null {
  return readCookieFromHeader(cookieHeader, safePreviewCookieName(projectId));
}

export async function buildVisitorAuthHeaders(
  projectId: string,
  user: SiteAuthUser,
  cookieHeader: string | null | undefined,
  accessTokenOverride?: string,
): Promise<Record<string, string>> {
  const secret =
    process.env.SITE_AUTH_INTERNAL_SECRET?.trim() ||
    process.env.PREVIEW_INTERNAL_SECRET?.trim() ||
    "";
  if (secret) {
    const assertion = await signSiteUserAssertion(projectId, user, secret, 60);
    if (assertion) {
      return { "X-Site-User-Assertion": assertion };
    }
  }
  const accessToken =
    accessTokenOverride || extractAccessTokenFromCookieHeader(cookieHeader, projectId);
  if (accessToken) {
    return { "X-Site-Auth-Token": accessToken };
  }
  return {};
}

export async function resolveVisitorHeadersForRequest(
  projectId: string,
  request: Request,
): Promise<{
  readonly authenticated: boolean;
  readonly headers: Record<string, string>;
  readonly setCookieHeader?: string;
}> {
  const cfg = await loadProjectAuthConfigForRequest(projectId, request);
  if (!cfg) {
    return { authenticated: false, headers: {} };
  }
  const cookieHeader = request.headers.get("cookie");
  const session = await resolveAuthenticatedSession(
    cfg,
    projectId,
    cookieHeader,
    isSecureRequest(request),
  );
  if (!session.ok) {
    return {
      authenticated: false,
      headers: {},
      ...(session.setCookieHeader ? { setCookieHeader: session.setCookieHeader } : {}),
    };
  }
  const headers = await buildVisitorAuthHeaders(
    projectId,
    session.user,
    cookieHeader,
    session.accessToken,
  );
  return {
    authenticated: true,
    headers,
    ...(session.setCookieHeader ? { setCookieHeader: session.setCookieHeader } : {}),
  };
}

export const SAFE_CMS_PROJECT_ID = /^[A-Za-z0-9_-]{1,128}$/;

export function buildCmsResponseHeaders(opts: {
  readonly isPrivate: boolean;
  readonly setCookieHeader?: string;
}): Headers {
  const headers = new Headers({
    "Cache-Control": opts.isPrivate
      ? "private, no-store"
      : "public, max-age=15, stale-while-revalidate=60",
    Vary: "Cookie",
  });
  if (opts.setCookieHeader) {
    headers.append("Set-Cookie", opts.setCookieHeader);
  }
  return headers;
}

export async function serveCmsReadRequest<T>(params: {
  readonly request: Request;
  readonly projectId: string;
  readonly fetchDraft: (previewToken: string) => Promise<T>;
  readonly fetchScoped: (visitorHeaders: Readonly<Record<string, string>>) => Promise<T>;
  readonly fetchPublic: () => Promise<T>;
  readonly errorLabel: string;
}): Promise<Response> {
  const { request, projectId, fetchDraft, fetchScoped, fetchPublic, errorLabel } = params;
  let setCookieHeader: string | undefined;

  try {
    if (projectId && SAFE_CMS_PROJECT_ID.test(projectId)) {
      const previewToken = readPreviewTokenFromCookieHeader(
        request.headers.get("cookie"),
        projectId,
      );
      if (previewToken) {
        const draftData = await fetchDraft(previewToken);
        return Response.json(draftData, {
          headers: buildCmsResponseHeaders({ isPrivate: true }),
        });
      }

      const visitorAuth = await resolveVisitorHeadersForRequest(projectId, request);
      setCookieHeader = visitorAuth.setCookieHeader;
      const scopedData = await fetchScoped(visitorAuth.headers);
      return Response.json(scopedData, {
        headers: buildCmsResponseHeaders({
          isPrivate: visitorAuth.authenticated,
          setCookieHeader,
        }),
      });
    }

    const publicData = await fetchPublic();
    return Response.json(publicData, {
      headers: buildCmsResponseHeaders({ isPrivate: false }),
    });
  } catch (error: unknown) {
    if (isApiError(error)) {
      return Response.json(
        { error: error.message },
        {
          status: error.status,
          headers: buildCmsResponseHeaders({ isPrivate: true, setCookieHeader }),
        },
      );
    }
    console.error(`${errorLabel}:`, error);
    return Response.json(
      { error: `Failed to ${errorLabel}` },
      {
        status: 500,
        headers: buildCmsResponseHeaders({ isPrivate: true, setCookieHeader }),
      },
    );
  }
}

function computeBareHostSiteBasePath(
  request: Request,
  projectId: string,
  project: { readonly subdomain?: string | null; readonly customDomain?: string | null } | null,
  hasPreviewToken: boolean,
): string | undefined {
  const hostHeader = (
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host")?.trim() ||
    ""
  )
    .toLowerCase()
    .replace(/:\d+$/, "");
  if (!hostHeader) return undefined;

  const customDomain = project?.customDomain?.trim().toLowerCase();
  if (customDomain && hostHeader === customDomain) return undefined;

  const subdomain = project?.subdomain?.trim().toLowerCase();
  if (subdomain && hostHeader.startsWith(`${subdomain}.`)) return undefined;

  const platformHost = process.env.RAILWAY_PUBLIC_DOMAIN?.trim().toLowerCase();
  const isBareHost =
    hostHeader === "localhost" ||
    hostHeader === "127.0.0.1" ||
    (platformHost ? hostHeader === platformHost : false);
  if (!isBareHost) return undefined;

  if (hasPreviewToken) {
    return `/preview/${encodeURIComponent(projectId)}`;
  }
  if (subdomain) {
    return `/sites/${encodeURIComponent(subdomain)}`;
  }
  return `/preview/${encodeURIComponent(projectId)}`;
}

export async function loadProjectAuthConfigForRequest(
  projectId: string,
  request: Request,
): Promise<ProjectAuthConfig | null> {
  const previewToken = readPreviewTokenFromCookieHeader(
    request.headers.get("cookie"),
    projectId,
  );
  let loadedProject: {
    readonly subdomain?: string | null;
    readonly customDomain?: string | null;
  } | null = null;

  const resolved = await resolveProjectAuthConfig(
    async () => {
      const p = await fetchPublicProject(projectId);
      loadedProject = p;
      return p;
    },
    previewToken
      ? async () => {
          const p = await fetchPreviewProject(projectId, previewToken);
          if (p) loadedProject = p;
          return p;
        }
      : undefined,
  );
  if (!resolved) {
    return null;
  }
  const siteBasePath = computeBareHostSiteBasePath(
    request,
    projectId,
    loadedProject,
    Boolean(previewToken),
  );
  if (resolved.provider === "webbuilder") {
    return {
      ...resolved,
      apiBaseUrl: goServerBaseUrl(),
      ...(siteBasePath ? { siteBasePath } : {}),
    };
  }
  return siteBasePath ? { ...resolved, siteBasePath } : resolved;
}

/** Sends a table request to the API's visitor routes. */
export async function forwardAppData(call: {
  readonly method: "POST" | "PATCH" | "DELETE";
  readonly path: string;
  readonly body: string | undefined;
  readonly headers: Readonly<Record<string, string>>;
}): Promise<{ readonly status: number; readonly body: unknown }> {
  const response = await fetch(`${goServerBaseUrl()}${call.path}`, {
    method: call.method,
    headers: {
      Accept: "application/json",
      ...(call.body === undefined ? {} : { "Content-Type": "application/json" }),
      ...call.headers,
    },
    body: call.body,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 204) return { status: 204, body: null };
  const text = await response.text().catch(() => "");
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = { error: "Something went wrong" };
    }
  }
  return { status: response.status, body };
}
