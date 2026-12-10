import type { SiteApiPage } from "../types/site";
import type { Project } from "../projects/project.interface";
import type { EditorElement } from "../types/global.type";
import {
  readElementAuthRoles,
  readElementAuthVisibility,
  shouldRenderForAuthVisibility,
  type SiteAuthUser,
} from "../lib/site-auth";
import { resolveElements } from "../projects/resolve-elements";
import { ApiError, isApiError } from "../lib/api-error";
import { resolveRoutePage } from "../lib/site-routing";
import { readPersistedCodePreamble } from "./codeRuntimeContract";

export type { SiteApiPage, Project };

export class AuthRedirectError extends Error {
  readonly location: string;

  constructor(location: string) {
    super("Authentication required");
    this.name = "AuthRedirectError";
    this.location = location;
  }
}

export class AuthForbiddenError extends Error {
  readonly status = 403;

  constructor(message = "You do not have permission to view this page.") {
    super(message);
    this.name = "AuthForbiddenError";
  }
}

export interface ResolvedSiteAuthResult {
  readonly user: SiteAuthUser | null;
  readonly redirectTo?: string;
  readonly forbidden?: boolean;
}

export interface PreviewReads {
  preferDraft?: boolean;
  draftToken: () => Promise<string | null | undefined>;
  project: (id: string, token?: string) => Promise<Project>;
  pages: (id: string, token?: string) => Promise<SiteApiPage[]>;
  elements: (id: string, token?: string) => Promise<EditorElement[]>;
  cmsItem?: (
    contentTypeId: string,
    slug: string,
    token?: string,
    siteUser?: SiteAuthUser | null,
  ) => Promise<Record<string, unknown> | null>;
  resolveAuth?: (
    project: Project,
    page: SiteApiPage,
    matchedPath: string,
  ) => Promise<ResolvedSiteAuthResult>;
  compileCss?: (elements: readonly EditorElement[]) => Promise<string>;
}

export interface SubdomainSiteReads {
  projectBySubdomain: (subdomain: string) => Promise<Project>;
  pages: (id: string) => Promise<SiteApiPage[]>;
  elements: (id: string) => Promise<EditorElement[]>;
  cmsItem?: (
    contentTypeId: string,
    slug: string,
    siteUser?: SiteAuthUser | null,
  ) => Promise<Record<string, unknown> | null>;
  resolveAuth?: (
    project: Project,
    page: SiteApiPage,
    matchedPath: string,
  ) => Promise<ResolvedSiteAuthResult>;
  compileCss?: (elements: readonly EditorElement[]) => Promise<string>;
}

export interface LoadedSitePageData {
  readonly project: Project;
  readonly page: SiteApiPage;
  readonly pages: SiteApiPage[];
  readonly elements: EditorElement[];
  readonly generatedCss?: string;
  readonly params?: Readonly<Record<string, string>>;
  readonly itemSlug?: string;
  readonly matchedPath?: string;
  readonly cmsItem?: Record<string, unknown>;
  readonly user?: SiteAuthUser | null;
  /** Compiled code of component masters, by component page id; only those that have code. */
  readonly componentCode?: Readonly<Record<string, string>>;
  /** Collection items the server loaded for the page, by query key; seeds its collection cache. */
  readonly collections?: Readonly<Record<string, readonly Readonly<Record<string, unknown>>[]>>;
}

async function readProjectWithDraftFallback(
  id: string,
  reads: PreviewReads,
): Promise<{ project: Project; token?: string }> {
  if (reads.preferDraft) {
    const prefetchedToken = (await reads.draftToken()) ?? undefined;
    if (prefetchedToken) {
      try {
        return { project: await reads.project(id, prefetchedToken), token: prefetchedToken };
      } catch (draftError) {
        if (!isApiError(draftError) || ![401, 403, 404].includes(draftError.status)) {
          throw draftError;
        }
      }
    }
    return { project: await reads.project(id) };
  }

  try {
    return { project: await reads.project(id) };
  } catch (error) {
    if (!isApiError(error) || error.status !== 404) throw error;
    const token = (await reads.draftToken()) ?? undefined;
    if (!token) throw error;

    try {
      return { project: await reads.project(id, token), token };
    } catch (draftError) {
      if (isApiError(draftError) && [401, 403, 404].includes(draftError.status)) throw error;
      throw draftError;
    }
  }
}

function collectComponentIds(
  allPages: readonly SiteApiPage[],
  projectElements: readonly EditorElement[],
  hasToken: boolean,
): Set<string> {
  const knownPageIds = new Set(allPages.map(({ id }) => id));
  const componentIds = new Set(
    allPages
      .filter((page) => !page.deletedAt && page.type === "cp")
      .map(({ id }) => id),
  );
  if (!hasToken) {
    for (const element of projectElements) {
      if (!knownPageIds.has(element.pageId)) componentIds.add(element.pageId);
    }
  }
  return componentIds;
}

function collectComponentCode(allPages: readonly SiteApiPage[]): Record<string, string> {
  const code: Record<string, string> = {};
  for (const page of allPages) {
    if (page.deletedAt || page.type !== "cp") continue;
    const compiledJs = readPersistedCodePreamble(page.codePreamble)?.compiledJs;
    if (compiledJs?.trim()) code[page.id] = compiledJs;
  }
  return code;
}

function filterElementsByAuthVisibility(
  elements: readonly EditorElement[],
  user: SiteAuthUser | null,
): EditorElement[] {
  const out: EditorElement[] = [];
  for (const element of elements) {
    if (
      !shouldRenderForAuthVisibility(
        readElementAuthVisibility(element.settings),
        user,
        readElementAuthRoles(element.settings),
      )
    ) {
      continue;
    }
    if ("elements" in element && Array.isArray(element.elements)) {
      out.push({
        ...element,
        elements: filterElementsByAuthVisibility(element.elements, user),
      });
    } else {
      out.push(element);
    }
  }
  return out;
}

function resolvePageTree(
  project: Project,
  allPages: SiteApiPage[],
  projectElements: EditorElement[],
  hasToken: boolean,
  target?: string,
  cmsItem?: Record<string, unknown>,
  user?: SiteAuthUser | null,
  generatedCss?: string,
): LoadedSitePageData {
  const pages = allPages.filter((page) => !page.deletedAt && page.type !== "cp");
  const matched = resolveRoutePage(pages, target);
  if (!matched) throw new ApiError("Page not found", 404, "not_found");

  const { page, params, itemSlug, matchedPath } = matched;
  const pageElements = projectElements.filter((element) => element.pageId === page.id);
  const routeIds = new Set(pages.map(({ id: routeId }) => routeId));
  const componentIds = collectComponentIds(allPages, projectElements, hasToken);
  const resolved = resolveElements({
    page: pageElements,
    project: projectElements,
    pageIds: routeIds,
    componentIds,
  });
  const elements =
    !hasToken && user !== undefined
      ? filterElementsByAuthVisibility(resolved, user)
      : resolved;
  const componentCode = collectComponentCode(allPages);
  return {
    project,
    page,
    pages,
    elements,
    ...(Object.keys(componentCode).length > 0 ? { componentCode } : {}),
    ...(generatedCss !== undefined ? { generatedCss } : {}),
    ...(Object.keys(params).length > 0 ? { params } : {}),
    ...(itemSlug ? { itemSlug } : {}),
    matchedPath,
    ...(cmsItem ? { cmsItem } : {}),
    ...(user !== undefined ? { user } : {}),
  };
}

async function resolveMatchedSitePage(params: {
  readonly project: Project;
  readonly allPages: SiteApiPage[];
  readonly hasToken: boolean;
  readonly target?: string;
  readonly resolveAuth?: (
    project: Project,
    page: SiteApiPage,
    matchedPath: string,
  ) => Promise<ResolvedSiteAuthResult>;
  readonly loadCmsItem?: (
    contentTypeId: string,
    itemSlug: string,
    user: SiteAuthUser | null | undefined,
  ) => Promise<Record<string, unknown> | null>;
  readonly loadElements: () => Promise<EditorElement[]>;
  readonly compileCss?: (elements: readonly EditorElement[]) => Promise<string>;
}): Promise<LoadedSitePageData> {
  const {
    project,
    allPages,
    hasToken,
    target,
    resolveAuth,
    loadCmsItem,
    loadElements,
    compileCss,
  } = params;
  const pages = allPages.filter((page) => !page.deletedAt && page.type !== "cp");
  const matched = resolveRoutePage(pages, target);
  if (!matched) throw new ApiError("Page not found", 404, "not_found");

  let user: SiteAuthUser | null | undefined;
  if (resolveAuth) {
    const authOutcome = await resolveAuth(
      project,
      matched.page,
      matched.matchedPath,
    );
    if (authOutcome.redirectTo) {
      throw new AuthRedirectError(authOutcome.redirectTo);
    }
    if (authOutcome.forbidden) {
      throw new AuthForbiddenError();
    }
    user = authOutcome.user;
  }

  let cmsItem: Record<string, unknown> | undefined;
  if (
    matched.page.type === "dp" &&
    matched.page.contentTypeId &&
    matched.itemSlug &&
    loadCmsItem
  ) {
    const loaded = await loadCmsItem(
      matched.page.contentTypeId,
      matched.itemSlug,
      user,
    );
    if (!loaded) throw new ApiError("Content item not found", 404, "not_found");
    cmsItem = loaded;
  }

  const projectElements = await loadElements();
  const resolved = resolvePageTree(
    project,
    allPages,
    projectElements,
    hasToken,
    target,
    cmsItem,
    user,
  );
  if (!compileCss) return resolved;

  const generatedCss = await compileCss(resolved.elements);
  return { ...resolved, generatedCss };
}

export async function fetchPreviewSite(
  id: string,
  reads: PreviewReads,
  pageTarget?: string,
): Promise<LoadedSitePageData> {
  const { project, token } = await readProjectWithDraftFallback(id, reads);
  const allPages = await reads.pages(id, token);
  const loadCms = reads.cmsItem;
  return resolveMatchedSitePage({
    project,
    allPages,
    hasToken: Boolean(token),
    target: pageTarget,
    resolveAuth: reads.resolveAuth,
    loadCmsItem: loadCms
      ? (contentTypeId, itemSlug, user) =>
          loadCms(contentTypeId, itemSlug, token, user)
      : undefined,
    loadElements: () => reads.elements(id, token),
    compileCss: reads.compileCss,
  });
}

export async function fetchSubdomainSite(
  subdomain: string,
  reads: SubdomainSiteReads,
  pathname?: string,
): Promise<LoadedSitePageData> {
  const project = await reads.projectBySubdomain(subdomain);
  const projectId = project.id;
  if (!projectId) throw new ApiError("Project not found", 404, "not_found");

  const allPages = await reads.pages(projectId);
  return resolveMatchedSitePage({
    project,
    allPages,
    hasToken: false,
    target: pathname,
    resolveAuth: reads.resolveAuth,
    loadCmsItem: reads.cmsItem,
    loadElements: () => reads.elements(projectId),
    compileCss: reads.compileCss,
  });
}
