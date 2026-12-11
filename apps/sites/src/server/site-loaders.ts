import { notFound, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import {
  appendResponseHeader,
  getRequestHeader,
  getRequestProtocol,
  setResponseHeader,
  setResponseStatus,
} from "@tanstack/react-start/server";
import {
  AuthForbiddenError,
  AuthRedirectError,
  fetchPreviewSite,
  fetchSubdomainSite,
  type Project,
  type ResolvedSiteAuthResult,
  type SiteApiPage,
} from "@webbuilder/site-runtime/data";
import {
  buildSiteHref,
  isValidSubdomainLabel,
  type SiteRoutingMode,
} from "@webbuilder/site-runtime/routing";
import {
  buildLoginRedirectHref,
  hasAnyRequiredRole,
  isPageAuthProtected,
  normalizeAllowedRoles,
  parseProjectAuthConfig,
  resolveMissingAuthConfigOutcome,
} from "@webbuilder/site-runtime/auth";
import { resolveSiteSessionFromCookie } from "@webbuilder/site-runtime/supabase-auth";
import { compileProjectTailwindCss } from "@webbuilder/site-runtime/tailwind-ssr";
import { isApiError } from "@webbuilder/site-runtime/api-error";
import {
  buildVisitorAuthHeaders,
  fetchPreviewCmsItem,
  fetchPreviewElements,
  fetchPreviewPages,
  fetchPreviewProject,
  fetchProjectCmsItem,
  fetchPublicCmsItem,
  fetchPublicElements,
  fetchPublicPages,
  fetchPublicProject,
  fetchPublicProjectByDomain,
  fetchPublicProjectBySubdomain,
  readPreviewTokenFromCookieHeader,
} from "./go-api";
import { runDraftQuery, runProjectQuery, withPrefetchedCollections } from "./collection-query";
import { coerceOneWith, draftSchema, projectSchema } from "./collection-schema";

async function resolveSiteAuthForRequest(
  project: Project,
  page: SiteApiPage,
  matchedPath: string,
  mode: SiteRoutingMode,
): Promise<{ readonly auth: ResolvedSiteAuthResult; readonly accessToken?: string }> {
  const requiredRoles = normalizeAllowedRoles(page.allowedRoles);
  const requiresAuth = isPageAuthProtected(page);
  const cfg = parseProjectAuthConfig(project.authConfig);
  if (!cfg || !project.id) {
    const fallback = resolveMissingAuthConfigOutcome(page);
    if (fallback.forbidden) {
      setResponseHeader("Cache-Control", "private, no-store");
    }
    return { auth: fallback };
  }

  setResponseHeader("Cache-Control", "private, no-store");
  const cookieHeader = getRequestHeader("cookie");
  const forwardedProto = getRequestHeader("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  const secure =
    forwardedProto === "https" ||
    (!forwardedProto && getRequestProtocol() === "https");

  const session = await resolveSiteSessionFromCookie(
    cfg,
    project.id,
    cookieHeader,
    secure,
  );
  if (session.setCookieHeader) {
    appendResponseHeader("Set-Cookie", session.setCookieHeader);
  }

  if (requiresAuth && !session.user) {
    const loginHref = buildLoginRedirectHref(mode, cfg.loginPath, matchedPath);
    const currentHref = buildSiteHref(mode, matchedPath);
    if (loginHref !== currentHref) {
      return { auth: { user: null, redirectTo: loginHref } };
    }
  }

  if (
    requiredRoles.length > 0 &&
    !hasAnyRequiredRole(session.user, requiredRoles)
  ) {
    return {
      auth: { user: session.user, forbidden: true },
      ...(session.accessToken ? { accessToken: session.accessToken } : {}),
    };
  }

  return {
    auth: { user: session.user },
    ...(session.accessToken ? { accessToken: session.accessToken } : {}),
  };
}

const isId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);

const isOptionalTarget = (value: unknown): value is string | undefined =>
  value === undefined ||
  (typeof value === "string" && value.length <= 255 && !value.includes(".."));

export const getPreviewSite = createServerFn({
  method: "GET",
  strict: { output: false },
})
  .validator((data: { id: string; pageId?: string; pageTarget?: string }) => {
    if (
      !isId(data?.id) ||
      (data.pageId !== undefined && !isId(data.pageId)) ||
      !isOptionalTarget(data?.pageTarget)
    ) {
      throw notFound();
    }
    return data;
  })
  .handler(async ({ data: { id, pageId, pageTarget } }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const cookieHeader = getRequestHeader("cookie");
    const previewToken = readPreviewTokenFromCookieHeader(cookieHeader, id);
    let resolvedAccessToken: string | undefined;

    try {
      const data = await fetchPreviewSite(
        id,
        {
          preferDraft: Boolean(previewToken),
          draftToken: async () => previewToken,
          project: (projectId, token) =>
            token
              ? fetchPreviewProject(projectId, token)
              : fetchPublicProject(projectId),
          pages: (projectId, token) =>
            token
              ? fetchPreviewPages(projectId, token)
              : fetchPublicPages(projectId, !previewToken),
          elements: (projectId, token) =>
            token
              ? fetchPreviewElements(projectId, token)
              : fetchPublicElements(projectId, !previewToken),
          cmsItem: async (contentTypeId, slug, token, siteUser) => {
            if (token) {
              try {
                return await coerceOneWith(
                  draftSchema(id, contentTypeId, token),
                  fetchPreviewCmsItem(id, contentTypeId, slug, token),
                );
              } catch (error) {
                if (isApiError(error) && error.status === 404) return null;
                throw error;
              }
            }
            try {
              const visitorHeaders = siteUser
                ? await buildVisitorAuthHeaders(
                    id,
                    siteUser,
                    cookieHeader,
                    resolvedAccessToken,
                  )
                : {};
              return await coerceOneWith(
                projectSchema(id, contentTypeId),
                fetchProjectCmsItem(id, contentTypeId, slug, visitorHeaders),
              );
            } catch (error) {
              if (isApiError(error) && error.status === 404) return null;
              throw error;
            }
          },
          resolveAuth: async (project, page, matchedPath) => {
            const outcome = await resolveSiteAuthForRequest(project, page, matchedPath, {
              kind: "preview",
              projectId: id,
            });
            resolvedAccessToken = outcome.accessToken;
            return outcome.auth;
          },
          compileCss: (elements) => compileProjectTailwindCss(elements),
        },
        pageTarget ?? pageId,
      );
      const visitorHeaders = data.user
        ? await buildVisitorAuthHeaders(id, data.user, cookieHeader, resolvedAccessToken).catch(() => ({}))
        : {};
      return await withPrefetchedCollections(data, (query) =>
        previewToken
          ? runDraftQuery(id, query, previewToken).catch(() => runProjectQuery(id, query, visitorHeaders))
          : runProjectQuery(id, query, visitorHeaders),
      );
    } catch (error) {
      if (error instanceof AuthRedirectError) {
        throw redirect({ href: error.location });
      }
      if (error instanceof AuthForbiddenError) {
        setResponseStatus(403);
        throw error;
      }
      if (isApiError(error) && error.status === 404) throw notFound();
      throw error;
    }
  });

async function loadPublishedSiteByLookup(
  lookupKey: string,
  lookupProject: (key: string) => Promise<Project>,
  pathname?: string,
) {
  setResponseHeader(
    "Cache-Control",
    "public, max-age=30, stale-while-revalidate=60",
  );
  let resolvedProjectId = "";
  let resolvedAccessToken: string | undefined;
  const data = await fetchSubdomainSite(
    lookupKey,
    {
      projectBySubdomain: async (key) => {
        const project = await lookupProject(key);
        resolvedProjectId = project.id ?? "";
        return project;
      },
      pages: (projectId) => fetchPublicPages(projectId, true),
      elements: (projectId) => fetchPublicElements(projectId, true),
      cmsItem: async (contentTypeId, slug, siteUser) => {
        try {
          if (resolvedProjectId) {
            const cookieHeader = getRequestHeader("cookie");
            const visitorHeaders = siteUser
              ? await buildVisitorAuthHeaders(
                  resolvedProjectId,
                  siteUser,
                  cookieHeader,
                  resolvedAccessToken,
                )
              : {};
            return await coerceOneWith(
              projectSchema(resolvedProjectId, contentTypeId),
              fetchProjectCmsItem(resolvedProjectId, contentTypeId, slug, visitorHeaders),
            );
          }
          return await fetchPublicCmsItem(contentTypeId, slug);
        } catch (error) {
          if (isApiError(error) && error.status === 404) return null;
          throw error;
        }
      },
      resolveAuth: async (project, page, matchedPath) => {
        const outcome = await resolveSiteAuthForRequest(project, page, matchedPath, {
          kind: "domain",
          subdomain: lookupKey,
        });
        resolvedAccessToken = outcome.accessToken;
        return outcome.auth;
      },
      compileCss: (elements) => compileProjectTailwindCss(elements),
    },
    pathname,
  );
  const projectId = resolvedProjectId || data.project.id || "";
  if (!projectId) return data;
  const visitorHeaders = data.user
    ? await buildVisitorAuthHeaders(projectId, data.user, getRequestHeader("cookie"), resolvedAccessToken).catch(() => ({}))
    : {};
  return await withPrefetchedCollections(data, (query) => runProjectQuery(projectId, query, visitorHeaders));
}

function isCustomDomainHost(hostHeader: string | undefined): string | null {
  if (!hostHeader) return null;
  const host = hostHeader.split(":")[0]?.trim().toLowerCase() ?? "";
  if (
    !host ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.endsWith(".localhost") ||
    host.endsWith(".up.railway.app")
  ) {
    return null;
  }
  return host;
}

export const getCustomDomainSite = createServerFn({
  method: "GET",
  strict: { output: false },
}).handler(async () => {
  const domain = isCustomDomainHost(getRequestHeader("host"));
  if (!domain) return null;
  try {
    return await loadPublishedSiteByLookup(domain, fetchPublicProjectByDomain);
  } catch (error) {
    if (error instanceof AuthRedirectError) {
      throw redirect({ href: error.location });
    }
    if (error instanceof AuthForbiddenError) {
      setResponseStatus(403);
      throw error;
    }
    if (isApiError(error) && error.status === 404) return null;
    throw error;
  }
});

export const getSubdomainSite = createServerFn({
  method: "GET",
  strict: { output: false },
})
  .validator((data: { subdomain: string; pathname?: string }) => {
    const clean =
      typeof data?.subdomain === "string"
        ? data.subdomain.trim().toLowerCase()
        : "";
    if (!isValidSubdomainLabel(clean) || !isOptionalTarget(data?.pathname)) {
      throw notFound();
    }
    return { subdomain: clean, pathname: data?.pathname };
  })
  .handler(async ({ data: { subdomain, pathname } }) => {
    try {
      return await loadPublishedSiteByLookup(subdomain, fetchPublicProjectBySubdomain, pathname);
    } catch (error) {
      if (error instanceof AuthRedirectError) {
        throw redirect({ href: error.location });
      }
      if (error instanceof AuthForbiddenError) {
        setResponseStatus(403);
        throw error;
      }
      if (isApiError(error) && error.status === 404) throw notFound();
      throw error;
    }
  });
