import { URLBuilder } from "@/utils/urlbuilder";
import { Page } from "@/features/pages";
import type { Project, PublishSnapshotSummary } from "@webbuilder/site-runtime/projects/project.interface";
import { API_ENDPOINTS } from "@/utils/shared/constants/endpoints";
import apiClient from "@/services/apiclient";
import type { PersistedCodePreamble } from "@webbuilder/site-runtime/types/site";
import { readPersistedCodePreamble } from "@webbuilder/site-runtime/preview/codeRuntimeContract";

export interface ProjectAccessResponse {
  userId: string;
  projectId: string;
  role: string;
  isOwner: boolean;
  isCollaborator: boolean;
}

/** Page as the Go API serializes it (camelCase). */
export interface ApiPage {
  id: string;
  projectId: string;
  name: string;
  slug?: string;
  type: Page["Type"];
  contentTypeId?: string | null;
  requireAuth?: boolean;
  allowedRoles?: string[];
  styles?: Page["Styles"];
  /** Interaction logic (variables and flows); absent until the page has some. */
  logic?: unknown;
  /** Untrusted JSON until read with readPersistedCodePreamble. */
  codePreamble?: unknown;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

/** Map the Go API's camelCase page to the app's `Page` shape. */
export function mapApiPageToPage(page: ApiPage): Page {
  return {
    Id: page.id,
    Name: page.name,
    Slug: page.slug,
    Type: page.type,
    ContentTypeId: page.contentTypeId ?? null,
    RequireAuth: Boolean(page.requireAuth),
    ...(Array.isArray(page.allowedRoles) && page.allowedRoles.length > 0
      ? { AllowedRoles: page.allowedRoles }
      : {}),
    Styles: page.styles ?? null,
    ...(page.codePreamble !== undefined
      ? { CodePreamble: readPersistedCodePreamble(page.codePreamble) }
      : {}),
    ProjectId: page.projectId,
    CreatedAt: new Date(page.createdAt),
    UpdatedAt: new Date(page.updatedAt),
    DeletedAt: page.deletedAt ? new Date(page.deletedAt) : null,
  };
}

const PROJECT_FONTS = ["Inter", "Lora", "JetBrains Mono"] as const;

export const projectService = {
  listUserProjects: (token: string): Promise<Project[]> => {
    const url = new URLBuilder("api")
      .setPath(API_ENDPOINTS.PROJECTS.GET_USER)
      .build();
    return apiClient.get<Project[]>(url, undefined, token);
  },

  getProjectById: (id: string, token: string): Promise<Project> => {
    const url = new URLBuilder("api")
      .setPath(API_ENDPOINTS.PROJECTS.GET_BY_ID(id))
      .build();
    return apiClient.get<Project>(url, undefined, token);
  },

  publishProject: (id: string, note: string | undefined, token: string): Promise<{ snapshot: PublishSnapshotSummary; project: Project }> => {
    const url = new URLBuilder("api").setPath(API_ENDPOINTS.PROJECTS.PUBLISH(id)).build();
    return apiClient.post<{ snapshot: PublishSnapshotSummary; project: Project }>(url, note ? { note } : {}, undefined, token);
  },

  unpublishProject: (id: string, token: string): Promise<Project> => {
    const url = new URLBuilder("api").setPath(API_ENDPOINTS.PROJECTS.UNPUBLISH(id)).build();
    return apiClient.post<Project>(url, {}, undefined, token);
  },

  listPublishSnapshots: (id: string, token: string): Promise<PublishSnapshotSummary[]> => {
    const url = new URLBuilder("api").setPath(API_ENDPOINTS.PROJECTS.PUBLISH_SNAPSHOTS(id)).build();
    return apiClient.get<PublishSnapshotSummary[]>(url, undefined, token);
  },

  rollbackPublishSnapshot: (id: string, snapshotId: string, token: string): Promise<Project> => {
    const url = new URLBuilder("api").setPath(API_ENDPOINTS.PROJECTS.ROLLBACK_SNAPSHOT(id, snapshotId)).build();
    return apiClient.post<Project>(url, {}, undefined, token);
  },

  updateCustomDomain: (id: string, customDomain: string, token: string): Promise<Project> => {
    const url = new URLBuilder("api").setPath(API_ENDPOINTS.PROJECTS.UPDATE_DOMAIN(id)).build();
    return apiClient.patch<Project>(url, { customDomain }, undefined, token);
  },

  verifyCustomDomain: (id: string, token: string): Promise<Project> => {
    const url = new URLBuilder("api").setPath(API_ENDPOINTS.PROJECTS.VERIFY_DOMAIN(id)).build();
    return apiClient.post<Project>(url, {}, undefined, token);
  },

  listProjectPages: (id: string, token: string): Promise<Page[]> => {
    return projectService.listProjectPagesWithLogic(id, token).then((pages) => pages.map(mapApiPageToPage));
  },

  listProjectPagesWithLogic: (id: string, token: string): Promise<ApiPage[]> => {
    const url = new URLBuilder("api")
      .setPath(API_ENDPOINTS.PROJECTS.GET_PAGES(id))
      .build();
    return apiClient.get<ApiPage[]>(url, undefined, token);
  },

  getPublicProject: (id: string): Promise<Project> => {
    const url = new URLBuilder("api")
      .setPath(API_ENDPOINTS.PROJECTS.GET_PUBLIC_BY_ID(id))
      .build();
    return apiClient.getPublic<Project>(url);
  },

  getPublicProjectBySubdomain: (subdomain: string): Promise<Project> => {
    const url = new URLBuilder("api")
      .setPath(API_ENDPOINTS.PROJECTS.GET_PUBLIC_BY_SUBDOMAIN(subdomain))
      .build();
    return apiClient.getPublic<Project>(url);
  },

  /** Pages of a published project, with their logic, for the preview. */
  listPublicPages: (id: string, { previewCache = false } = {}): Promise<ApiPage[]> => {
    const url = new URLBuilder("api")
      .setPath(API_ENDPOINTS.PAGES.GET_PUBLIC(id));
    if (previewCache) url.addQueryParam("previewCache", "1");
    return apiClient.getPublic<ApiPage[]>(url.build());
  },

  listPublicProjects: (): Promise<Project[]> => {
    const url = new URLBuilder("api")
      .setPath(API_ENDPOINTS.PROJECTS.GET_PUBLIC)
      .build();
    return apiClient.getPublic<Project[]>(url);
  },

  getFonts: async (): Promise<string[]> => {
    return [...PROJECT_FONTS];
  },

  createProject: (project: Project, token: string): Promise<Project> => {
    const url = new URLBuilder("api")
      .setPath(API_ENDPOINTS.PROJECTS.CREATE)
      .build();
    return apiClient.post<Project>(url, project, undefined, token);
  },

  updateProject: (project: Project, token: string): Promise<Project> => {
    const url = new URLBuilder("api")
      .setPath(API_ENDPOINTS.PROJECTS.UPDATE(project.id))
      .build();
    return apiClient.put<Project>(url, project, undefined, token);
  },

  updateProjectPartial: (
    projectId: string,
    updates: Partial<Project>,
    token: string,
  ): Promise<Project> => {
    const url = new URLBuilder("api")
      .setPath(API_ENDPOINTS.PROJECTS.UPDATE(projectId))
      .build();
    return apiClient.patch<Project>(url, updates, undefined, token);
  },

  deleteProject: (id: string, token: string): Promise<boolean> => {
    const url = new URLBuilder("api")
      .setPath(API_ENDPOINTS.PROJECTS.DELETE(id))
      .build();
    return apiClient.delete(url, undefined, token);
  },

  /** Create a project (with its first page) owned by the caller. */
  createProjectWithPage: (
    project: { id?: string; name: string; description?: string | null },
    token: string,
  ): Promise<Project> => {
    const url = new URLBuilder("api")
      .setPath(API_ENDPOINTS.PROJECTS.CREATE)
      .build();
    return apiClient.post<Project>(
      url,
      {
        ...project,
        // Empty optional text is absent data; the deployed API accepts null.
        description: project.description?.trim() ? project.description : null,
      },
      undefined,
      token,
    );
  },

  /** The caller's role on a project; rejects with 404 when they have none. */
  getProjectAccess: (projectId: string, token: string): Promise<ProjectAccessResponse> => {
    const url = new URLBuilder("api")
      .setPath(API_ENDPOINTS.PROJECTS.ACCESS(projectId))
      .build();
    return apiClient.get<ProjectAccessResponse>(url, undefined, token);
  },

  /** Create a page; the API requires owner or editor role on the project. */
  createPage: (
    projectId: string,
    page: {
      id?: string;
      name: string;
      slug?: string;
      type: Page["Type"];
      contentTypeId?: string | null;
      requireAuth?: boolean;
      allowedRoles?: string[];
      styles?: unknown;
    },
    token: string,
  ): Promise<ApiPage> => {
    const url = new URLBuilder("api")
      .setPath(API_ENDPOINTS.PAGES.CREATE(projectId))
      .build();
    return apiClient.post<ApiPage>(url, page, undefined, token);
  },

  renamePage: async (projectId: string, pageId: string, name: string, token: string): Promise<void> => {
    const url = new URLBuilder("api")
      .setPath(API_ENDPOINTS.PROJECTS.UPDATE_PAGE(projectId, pageId))
      .build();
    await apiClient.patch(url, { name }, undefined, token);
  },

  updatePage: (
    projectId: string,
    pageId: string,
    updates: {
      name?: string;
      slug?: string;
      type?: Page["Type"];
      contentTypeId?: string | null;
      requireAuth?: boolean;
      allowedRoles?: string[];
      codePreamble?: PersistedCodePreamble | null;
    },
    token: string,
  ): Promise<ApiPage> => {
    const url = new URLBuilder("api")
      .setPath(API_ENDPOINTS.PROJECTS.UPDATE_PAGE(projectId, pageId))
      .build();
    return apiClient.patch<ApiPage>(url, updates, undefined, token);
  },

  deletePage: (
    projectId: string,
    pageId: string,
    token: string,
  ): Promise<boolean> => {
    const url = new URLBuilder("api")
      .setPath(API_ENDPOINTS.PROJECTS.DELETE_PAGE(projectId, pageId))
      .build();
    return apiClient.delete(url, undefined, token);
  },
};
