import { createServerFn } from "@tanstack/react-start";
import { projectService } from "@/features/projects/services/project.service";
import { auth } from "@clerk/tanstack-react-start/server";
import { newEntityId } from "@webbuilder/site-runtime/lib/entity-id";
import type { Page } from "@/features/pages";
import type { Project, PublishSnapshotSummary } from "@webbuilder/site-runtime/projects/project.interface";
import {
  CreateProjectInput,
  CreateProjectSchema,
  ProjectIdInput,
  ProjectIdSchema,
  ProjectUpdateFields,
  UpdateProjectInput,
  UpdateProjectSchema,
} from "../schema/project";
import { getAuthToken } from "@/features/auth/lib/gettoken";

export const getUserProjects = createServerFn({ method: "GET" }).handler(
  async (): Promise<Project[]> => {
    const { token } = await getAuthToken();
    return projectService.listUserProjects(token);
  },
);

export const getProjectById = createServerFn({ method: "GET" })
  .validator((data: ProjectIdInput) => ProjectIdSchema.parse(data))
  .handler(async ({ data }): Promise<Project> => {
    const { token } = await getAuthToken();
    return projectService.getProjectById(data.projectId, token);
  });

export const createProject = createServerFn({ method: "POST" })
  .validator((data: CreateProjectInput) => CreateProjectSchema.parse(data))
  .handler(async ({ data }): Promise<Project> => {
    const { token } = await getAuthToken();
    const created = await projectService.createProjectWithPage(
      {
        id: data.id ?? newEntityId(),
        name: data.name,
        description: data.description ?? null,
      },
      token,
    );
    return { ...created, views: created.views ?? 0 };
  });

export const updateProject = createServerFn({ method: "POST" })
  .validator((data: UpdateProjectInput) => UpdateProjectSchema.parse(data))
  .handler(async ({ data }): Promise<Project> => {
    const { token } = await getAuthToken();
    const updates: ProjectUpdateFields = data.updates;
    return projectService.updateProjectPartial(
      data.projectId,
      updates as Partial<Project>,
      token,
    );
  });

export const deleteProject = createServerFn({ method: "POST" })
  .validator((data: ProjectIdInput) => ProjectIdSchema.parse(data))
  .handler(async ({ data }) => {
    const { token } = await getAuthToken();
    await projectService.deleteProject(data.projectId, token);
    return { success: true };
  });

export const getProjectPages = createServerFn({ method: "GET" })
  .validator((data: ProjectIdInput) => ProjectIdSchema.parse(data))
  .handler(async ({ data }): Promise<Page[]> => {
    const { token } = await getAuthToken();
    return projectService.listProjectPages(data.projectId, token);
  });

export const publishProjectSnapshot = createServerFn({ method: "POST" })
  .validator((data: { projectId: string; note?: string }) => ({
    projectId: ProjectIdSchema.parse({ projectId: data.projectId }).projectId,
    note: typeof data.note === "string" ? data.note : undefined,
  }))
  .handler(async ({ data }): Promise<{ snapshot: PublishSnapshotSummary; project: Project }> => {
    const { token } = await getAuthToken();
    return projectService.publishProject(data.projectId, data.note, token);
  });

export const unpublishProject = createServerFn({ method: "POST" })
  .validator((data: ProjectIdInput) => ProjectIdSchema.parse(data))
  .handler(async ({ data }): Promise<Project> => {
    const { token } = await getAuthToken();
    return projectService.unpublishProject(data.projectId, token);
  });

export const listPublishSnapshots = createServerFn({ method: "GET" })
  .validator((data: ProjectIdInput) => ProjectIdSchema.parse(data))
  .handler(async ({ data }): Promise<PublishSnapshotSummary[]> => {
    const { token } = await getAuthToken();
    return projectService.listPublishSnapshots(data.projectId, token);
  });

export const rollbackPublishSnapshot = createServerFn({ method: "POST" })
  .validator((data: { projectId: string; snapshotId: string }) => ({
    projectId: ProjectIdSchema.parse({ projectId: data.projectId }).projectId,
    snapshotId: data.snapshotId.trim(),
  }))
  .handler(async ({ data }): Promise<Project> => {
    const { token } = await getAuthToken();
    return projectService.rollbackPublishSnapshot(data.projectId, data.snapshotId, token);
  });

export const updateProjectDomain = createServerFn({ method: "POST" })
  .validator((data: { projectId: string; customDomain: string }) => ({
    projectId: ProjectIdSchema.parse({ projectId: data.projectId }).projectId,
    customDomain: typeof data.customDomain === "string" ? data.customDomain : "",
  }))
  .handler(async ({ data }): Promise<Project> => {
    const { token } = await getAuthToken();
    return projectService.updateCustomDomain(data.projectId, data.customDomain, token);
  });

export const verifyProjectDomain = createServerFn({ method: "POST" })
  .validator((data: ProjectIdInput) => ProjectIdSchema.parse(data))
  .handler(async ({ data }): Promise<Project> => {
    const { token } = await getAuthToken();
    return projectService.verifyCustomDomain(data.projectId, token);
  });
