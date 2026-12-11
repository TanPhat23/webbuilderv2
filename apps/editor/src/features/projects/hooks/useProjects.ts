import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, useSearch } from "@tanstack/react-router";
import type { Project } from "@webbuilder/site-runtime/projects/project.interface";
import {
  getUserProjects,
  getProjectById,
  getProjectPages,
  createProject,
  updateProject,
  deleteProject,
  publishProjectSnapshot,
  unpublishProject,
  listPublishSnapshots,
  rollbackPublishSnapshot,
  updateProjectDomain,
  verifyProjectDomain,
} from "@/features/projects/api/project.api";
import { QUERY_CONFIG } from "@/utils/query/queryConfig";
import { showSuccessToast } from "@/utils/errors/errorToast";
import { createMutationErrorHandler } from "@/hooks/utils/mutationUtils";
import type {
  CreateProjectInput,
  ProjectUpdateFields,
} from "../schema/project";

export const projectKeys = {
  all: ["projects"] as const,
  lists: () => [...projectKeys.all, "list"] as const,
  list: (filters?: Record<string, unknown>) =>
    [...projectKeys.lists(), filters] as const,
  details: () => [...projectKeys.all, "detail"] as const,
  detail: (id: string) => [...projectKeys.details(), id] as const,
  userProjects: () => [...projectKeys.all, "user"] as const,
  pages: (projectId: string) =>
    [...projectKeys.detail(projectId), "pages"] as const,
  publishSnapshots: (projectId: string) =>
    [...projectKeys.detail(projectId), "publishSnapshots"] as const,
};

export function useUserProjects() {
  return useQuery({
    queryKey: projectKeys.userProjects(),
    queryFn: () => getUserProjects(),
    ...QUERY_CONFIG.DEFAULT,
  });
}

export function useProject(projectId: string | null) {
  return useQuery<Project>({
    queryKey: projectKeys.detail(projectId || ""),
    queryFn: () => getProjectById({ data: { projectId: projectId! } }),
    enabled: !!projectId,
  });
}

export function useCurrentProject() {
  const { id } = useParams({ strict: false });
  return useProject(id ?? null);
}

function projectPagesOptions(projectId: string | null) {
  return {
    queryKey: projectKeys.pages(projectId || ""),
    queryFn: () => getProjectPages({ data: { projectId: projectId! } }),
    enabled: !!projectId,
    ...QUERY_CONFIG.DEFAULT,
  };
}

export function useProjectPages(projectId: string | null, refetchInterval: number | false = false) {
  return useQuery({ ...projectPagesOptions(projectId), refetchInterval });
}

/** Site pages shown in navigation and route pickers. */
export function useProjectRoutePages(projectId: string | null) {
  return useQuery({
    ...projectPagesOptions(projectId),
    select: (pages) => pages.filter((page) => page.Type !== "cp" && !page.DeletedAt),
  });
}

export function useCurrentPage() {
  const { id } = useParams({ strict: false });
  const search = useSearch({ strict: false }) as { page?: string };
  const { data: pages } = useProjectPages(id ?? null);
  return pages?.find((page) => page.Id === search.page) ?? null;
}

export function useCreateProject() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (project: CreateProjectInput) =>
      createProject({
        data: {
          ...project,
          description: project.description ?? undefined,
        },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: projectKeys.userProjects() });
      showSuccessToast("Project created successfully!");
    },
    onError: createMutationErrorHandler("Failed to create project"),
  });
}

export function useUpdateProject() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      projectId,
      updates,
    }: {
      projectId: string;
      updates: ProjectUpdateFields;
    }) => updateProject({ data: { projectId, updates } }),
    onSuccess: (data, { projectId }) => {
      queryClient.setQueryData(projectKeys.detail(projectId), data);
      queryClient.invalidateQueries({ queryKey: projectKeys.userProjects() });
      showSuccessToast("Project updated successfully!");
    },
    onError: createMutationErrorHandler("Failed to update project"),
  });
}

export function useDeleteProject() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (projectId: string) => deleteProject({ data: { projectId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: projectKeys.userProjects() });
      showSuccessToast("Project deleted successfully!");
    },
    onError: createMutationErrorHandler("Failed to delete project"),
  });
}

export function usePublishProject() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      projectId,
      publish,
      note,
    }: {
      projectId: string;
      publish: boolean;
      note?: string;
    }) => {
      if (publish) {
        const res = await publishProjectSnapshot({ data: { projectId, note } });
        return res.project;
      }
      return unpublishProject({ data: { projectId } });
    },
    onSuccess: (data, { projectId, publish }) => {
      queryClient.setQueryData(projectKeys.detail(projectId), data);
      queryClient.invalidateQueries({ queryKey: projectKeys.userProjects() });
      queryClient.invalidateQueries({ queryKey: projectKeys.publishSnapshots(projectId) });
      showSuccessToast(
        publish
          ? "Site published successfully!"
          : "Project unpublished successfully!",
      );
    },
    onError: createMutationErrorHandler("Failed to update publish status"),
  });
}

export function usePublishSnapshots(projectId: string | null, enabled = true) {
  return useQuery({
    queryKey: projectKeys.publishSnapshots(projectId || ""),
    queryFn: () => listPublishSnapshots({ data: { projectId: projectId! } }),
    enabled: Boolean(projectId) && enabled,
  });
}

export function useRollbackPublishSnapshot() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ projectId, snapshotId }: { projectId: string; snapshotId: string }) =>
      rollbackPublishSnapshot({ data: { projectId, snapshotId } }),
    onSuccess: (data, { projectId }) => {
      queryClient.setQueryData(projectKeys.detail(projectId), data);
      queryClient.invalidateQueries({ queryKey: projectKeys.publishSnapshots(projectId) });
      showSuccessToast("Rolled back to selected version!");
    },
    onError: createMutationErrorHandler("Failed to rollback version"),
  });
}

export function useUpdateCustomDomain() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ projectId, customDomain }: { projectId: string; customDomain: string }) =>
      updateProjectDomain({ data: { projectId, customDomain } }),
    onSuccess: (data, { projectId }) => {
      queryClient.setQueryData(projectKeys.detail(projectId), data);
      showSuccessToast("Custom domain saved");
    },
    onError: createMutationErrorHandler("Failed to save custom domain"),
  });
}

export function useVerifyCustomDomain() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (projectId: string) => verifyProjectDomain({ data: { projectId } }),
    onSuccess: (data, projectId) => {
      queryClient.setQueryData(projectKeys.detail(projectId), data);
      showSuccessToast("Custom domain verified!");
    },
    onError: createMutationErrorHandler("DNS verification failed"),
  });
}
