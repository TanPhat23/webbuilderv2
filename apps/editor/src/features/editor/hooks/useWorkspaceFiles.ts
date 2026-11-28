import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@clerk/tanstack-react-start";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { isEqual } from "lodash-es";
import { toast } from "sonner";
import type { Page } from "@/features/pages";
import { createPage, deleteProjectPage } from "@/features/projects/api/page.api";
import { updateProject } from "@/features/projects/api/project.api";
import {
  projectKeys,
  useProject,
  useProjectPages,
} from "@/features/projects/hooks/useProjects";
import type { JsonRecord } from "@/features/projects/schema/project";
import { newEntityId } from "@webbuilder/site-runtime/lib/entity-id";
import { usageCount } from "@webbuilder/site-runtime/projects/components";
import { sanitizeProjectCss } from "@webbuilder/site-runtime/projects/project-css";
import type { Project } from "@webbuilder/site-runtime/projects/project.interface";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { useEditorContext } from "../context/EditorContext";
import type { CodeDiagnostic } from "../lib/code/astLiterals";
import { generateThemeFile, parseThemeFile } from "../lib/workspace/themeFile";
import {
  buildVirtualFileTree,
  findVirtualFileByPageId,
  findVirtualFileByPath,
  normalizeVirtualPath,
  parseNewVirtualFilePath,
  VIRTUAL_CSS_PATH,
  VIRTUAL_THEME_PATH,
  type VirtualFileEntry,
} from "../lib/workspace/virtualFs";
import { createComponentMaster } from "../services/component-master.service";
import { deletePageFromCache } from "../store/delete-page";
import { useElementStore } from "../store/element-store";
import { useEditorPermissions } from "./useEditorPermissions";
import {
  projectComponentElementsKey,
  projectElementsKey,
  useProjectComponents,
} from "./useProjectComponents";

const SAVE_DEBOUNCE_MS = 500;

export type CreateWorkspaceFileResult =
  | { readonly ok: true; readonly path: string }
  | { readonly ok: false; readonly error: string };

export type DeleteWorkspaceFileResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: string };

export interface UseWorkspaceFilesReturn {
  readonly files: readonly VirtualFileEntry[];
  readonly activeFile: VirtualFileEntry;
  readonly activeNonPageFile: string | null;
  readonly cssValue: string;
  readonly themeValue: string;
  readonly themeDiagnostic: CodeDiagnostic | null;
  readonly canCreatePages: boolean;
  readonly canDeletePages: boolean;
  readonly canEditProject: boolean;
  readonly openFile: (path: string) => void;
  readonly createFile: (rawPath: string) => Promise<CreateWorkspaceFileResult>;
  readonly deleteFile: (path: string) => Promise<DeleteWorkspaceFileResult>;
  readonly getComponentUsageCount: (pageIdOrPath: string) => number;
  readonly handleCssChange: (value: string | undefined) => void;
  readonly handleThemeChange: (value: string | undefined) => void;
}

function toJsonThemeRecord(source: Record<string, unknown>): JsonRecord {
  const out: JsonRecord = {};
  for (const [key, val] of Object.entries(source)) {
    if (
      typeof val === "string" ||
      typeof val === "number" ||
      typeof val === "boolean" ||
      val === null
    ) {
      out[key] = val;
    }
  }
  return out;
}

function errorMessageFrom(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

/**
 * Coordinates virtual React workspace files (`src/pages/*`, `src/components/*`,
 * `src/styles/globals.css`, `src/theme.ts`, `src/interactions.ts`) with
 * TanStack Router page selection and project persistence.
 */
export function useWorkspaceFiles(hasInteractions: boolean): UseWorkspaceFilesReturn {
  const { projectId, pageId: contextPageId } = useEditorContext();
  const storePageId = useElementStore((s) => s.activePage?.pageId);
  const pageId = storePageId ?? contextPageId ?? undefined;

  const { userId, getToken } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const permissions = useEditorPermissions(projectId);

  const { data: project } = useProject(projectId);
  const { data: pages = [] } = useProjectPages(projectId);
  const { elements: componentElements } = useProjectComponents();

  const canCreatePages = permissions.canCreatePages;
  const canDeletePages = permissions.canDeletePages;
  const canEditProject = permissions.canEditProject;
  const canEditElements = permissions.canEditElements;

  const pageSummaries = useMemo(
    () =>
      pages.map((page) => ({
        id: page.Id,
        name: page.Name,
        slug: page.Slug ?? null,
        type: page.Type,
        deletedAt: page.DeletedAt ? String(page.DeletedAt) : null,
      })),
    [pages],
  );

  const files = useMemo(
    () =>
      buildVirtualFileTree(pageSummaries, {
        canEditElements,
        canEditProject,
        hasInteractions,
      }),
    [pageSummaries, canEditElements, canEditProject, hasInteractions],
  );

  const [selectedNonPagePath, setSelectedNonPagePath] = useState<string | null>(null);

  const activeNonPageFile = useMemo(() => {
    if (!selectedNonPagePath) return null;
    const found = findVirtualFileByPath(files, selectedNonPagePath);
    if (!found) return null;
    return found.kind === "css" || found.kind === "theme" || found.kind === "interactions"
      ? found.path
      : null;
  }, [selectedNonPagePath, files]);

  const activeFile = useMemo<VirtualFileEntry>(() => {
    if (activeNonPageFile) {
      const nonPage = findVirtualFileByPath(files, activeNonPageFile);
      if (nonPage) return nonPage;
    }
    const currentPageFile = findVirtualFileByPageId(files, pageId);
    if (currentPageFile) return currentPageFile;
    const firstPage = files.find((entry) => entry.kind === "page");
    if (firstPage) return firstPage;
    const first = files[0];
    if (first) return first;
    return {
      path: VIRTUAL_CSS_PATH,
      kind: "css",
      language: "css",
      readOnly: !canEditProject,
      label: "globals.css",
    };
  }, [activeNonPageFile, files, pageId, canEditProject]);

  const serverCss = project?.header?.cssStyles ?? "";
  const generatedTheme = useMemo(
    () => generateThemeFile(project?.styles),
    [project?.styles],
  );

  const [cssValue, setCssValue] = useState<string>(serverCss);
  const [themeValue, setThemeValue] = useState<string>(generatedTheme);
  const [themeDiagnostic, setThemeDiagnostic] = useState<CodeDiagnostic | null>(null);

  const cssValueRef = useRef(cssValue);
  const themeValueRef = useRef(themeValue);
  const projectRef = useRef(project);

  const cssDirtyRef = useRef(false);
  const themeDirtyRef = useRef(false);
  const cssTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const themeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastProjectIdRef = useRef<string | null>(projectId);

  useEffect(() => {
    cssValueRef.current = cssValue;
    themeValueRef.current = themeValue;
    projectRef.current = project;
  }, [cssValue, themeValue, project]);

  useEffect(() => {
    if (lastProjectIdRef.current !== projectId) {
      lastProjectIdRef.current = projectId;
      cssDirtyRef.current = false;
      themeDirtyRef.current = false;
      if (cssTimerRef.current) {
        clearTimeout(cssTimerRef.current);
        cssTimerRef.current = null;
      }
      if (themeTimerRef.current) {
        clearTimeout(themeTimerRef.current);
        themeTimerRef.current = null;
      }
      setSelectedNonPagePath(null);
      setCssValue(serverCss);
      setThemeValue(generatedTheme);
      setThemeDiagnostic(null);
      return;
    }
    if (!cssDirtyRef.current && cssValueRef.current !== serverCss) {
      setCssValue(serverCss);
    }
    if (!themeDirtyRef.current && themeValueRef.current !== generatedTheme) {
      setThemeValue(generatedTheme);
      setThemeDiagnostic(null);
    }
  }, [projectId, serverCss, generatedTheme]);

  useEffect(
    () => () => {
      if (cssTimerRef.current) clearTimeout(cssTimerRef.current);
      if (themeTimerRef.current) clearTimeout(themeTimerRef.current);
    },
    [],
  );

  const openFile = useCallback(
    (path: string): void => {
      const entry = findVirtualFileByPath(files, path);
      if (!entry) return;

      if (entry.kind === "page" || entry.kind === "component") {
        setSelectedNonPagePath(null);
        if (entry.pageId && projectId && entry.pageId !== pageId) {
          void navigate({
            to: "/editor/$id",
            params: { id: projectId },
            search: { page: entry.pageId },
          });
        }
        return;
      }

      setSelectedNonPagePath(entry.path);
    },
    [files, projectId, pageId, navigate],
  );

  const createFile = useCallback(
    async (rawPath: string): Promise<CreateWorkspaceFileResult> => {
      const parsed = parseNewVirtualFilePath(rawPath);
      if (!parsed.ok) {
        return { ok: false, error: parsed.message };
      }
      if (!projectId || !canCreatePages) {
        return {
          ok: false,
          error: "You do not have permission to create files in this project.",
        };
      }
      const normalized = normalizeVirtualPath(rawPath);
      if (findVirtualFileByPath(files, normalized)) {
        return { ok: false, error: `File "${normalized}" already exists.` };
      }

      try {
        if (parsed.kind === "page") {
          const created = await createPage({
            data: {
              Id: newEntityId(),
              Name: parsed.name,
              Slug: parsed.slug,
              Type: parsed.pageType,
              ProjectId: projectId,
              Styles: {},
            },
          });
          await queryClient.cancelQueries({
            queryKey: projectKeys.pages(projectId),
            exact: true,
          });
          queryClient.setQueryData<Page[]>(
            projectKeys.pages(projectId),
            (existing) => [
              ...(existing ?? []).filter((item) => item.Id !== created.Id),
              created,
            ],
          );
          setSelectedNonPagePath(null);
          void navigate({
            to: "/editor/$id",
            params: { id: projectId },
            search: { page: created.Id },
          });
          return { ok: true, path: normalized };
        }

        if (!userId) {
          return { ok: false, error: "Sign in to create components." };
        }
        const created = await createComponentMaster({
          projectId,
          name: parsed.name,
          session: { userId, getToken },
        });
        await queryClient.cancelQueries({
          queryKey: projectKeys.pages(projectId),
          exact: true,
        });
        queryClient.setQueryData<Page[]>(
          projectKeys.pages(projectId),
          (existing) => [
            ...(existing ?? []).filter((item) => item.Id !== created.page.Id),
            created.page,
          ],
        );
        void queryClient.invalidateQueries({
          queryKey: projectComponentElementsKey(projectId),
        });
        setSelectedNonPagePath(null);
        void navigate({
          to: "/editor/$id",
          params: { id: projectId },
          search: { page: created.page.Id },
        });
        return { ok: true, path: normalized };
      } catch (err: unknown) {
        const message = errorMessageFrom(err, "Failed to create file.");
        toast.error(message);
        return { ok: false, error: message };
      }
    },
    [
      projectId,
      canCreatePages,
      files,
      queryClient,
      navigate,
      userId,
      getToken,
    ],
  );

  const deleteFile = useCallback(
    async (path: string): Promise<DeleteWorkspaceFileResult> => {
      const entry = findVirtualFileByPath(files, path);
      if (
        !entry ||
        !entry.pageId ||
        (entry.kind !== "page" && entry.kind !== "component")
      ) {
        return { ok: false, error: "Only page or component files can be deleted." };
      }
      if (!projectId || !canDeletePages) {
        return {
          ok: false,
          error: "You do not have permission to delete files.",
        };
      }
      if (entry.kind === "page") {
        const activeRoutePages = files.filter((item) => item.kind === "page");
        if (activeRoutePages.length <= 1) {
          const msg = "Cannot delete the last page in the project.";
          toast.error(msg);
          return { ok: false, error: msg };
        }
      }

      try {
        const remaining = await deletePageFromCache(
          queryClient,
          projectKeys.pages(projectId),
          projectId,
          entry.pageId,
          async (pid, targetPageId) => {
            await deleteProjectPage({
              data: { projectId: pid, pageId: targetPageId },
            });
          },
          pages,
        );
        if (entry.kind === "component") {
          void queryClient.invalidateQueries({
            queryKey: projectComponentElementsKey(projectId),
          });
        }
        if (entry.pageId === pageId) {
          const next = remaining.find(
            (item) => item.Type !== "cp" && !item.DeletedAt,
          );
          setSelectedNonPagePath(null);
          void navigate({
            to: "/editor/$id",
            params: { id: projectId },
            search: { page: next?.Id },
          });
        }
        return { ok: true };
      } catch (err: unknown) {
        const message = errorMessageFrom(err, "Failed to delete file.");
        toast.error(message);
        return { ok: false, error: message };
      }
    },
    [files, projectId, canDeletePages, queryClient, pages, pageId, navigate],
  );

  const getComponentUsageCount = useCallback(
    (pageIdOrPath: string): number => {
      const byPath = findVirtualFileByPath(files, pageIdOrPath);
      const targetPageId = byPath?.pageId ?? pageIdOrPath;
      if (!targetPageId) return 0;
      const cachedAll = projectId
        ? queryClient.getQueryData<EditorElement[]>(projectElementsKey(projectId))
        : undefined;
      const source = cachedAll ?? componentElements;
      return usageCount(source, targetPageId);
    },
    [files, projectId, queryClient, componentElements],
  );

  const writeProjectCss = useCallback(
    async (nextCss: string): Promise<boolean> => {
      if (!projectId) return false;
      const latest =
        queryClient.getQueryData<Project>(projectKeys.detail(projectId)) ??
        projectRef.current;
      try {
        const updated = await updateProject({
          data: {
            projectId,
            updates: {
              header: {
                ...(latest?.header ?? {}),
                cssStyles: nextCss,
              },
            },
          },
        });
        queryClient.setQueryData<Project>(projectKeys.detail(projectId), updated);
        cssDirtyRef.current = false;
        return true;
      } catch (err: unknown) {
        cssDirtyRef.current = false;
        toast.error(errorMessageFrom(err, `Failed to save ${VIRTUAL_CSS_PATH}.`));
        return false;
      }
    },
    [projectId, queryClient],
  );

  const persistCss = useCallback(
    async (nextCss: string, previousCss: string): Promise<void> => {
      const ok = await writeProjectCss(nextCss);
      if (!ok) return;
      toast.success(`Updated ${VIRTUAL_CSS_PATH}`, {
        action: {
          label: "Undo",
          onClick: () => {
            if (cssTimerRef.current) {
              clearTimeout(cssTimerRef.current);
              cssTimerRef.current = null;
            }
            cssDirtyRef.current = true;
            void writeProjectCss(previousCss).then((reverted) => {
              if (reverted) setCssValue(previousCss);
            });
          },
        },
      });
    },
    [writeProjectCss],
  );

  const handleCssChange = useCallback(
    (next: string | undefined): void => {
      const raw = next ?? "";
      setCssValue(raw);
      if (!canEditProject || !projectId) return;

      cssDirtyRef.current = true;
      if (cssTimerRef.current) clearTimeout(cssTimerRef.current);
      cssTimerRef.current = setTimeout(() => {
        cssTimerRef.current = null;
        const latest =
          queryClient.getQueryData<Project>(projectKeys.detail(projectId)) ??
          projectRef.current;
        const previousCss = latest?.header?.cssStyles ?? "";
        const sanitized = sanitizeProjectCss(raw);
        if (sanitized === previousCss) {
          cssDirtyRef.current = false;
          return;
        }
        void persistCss(sanitized, previousCss);
      }, SAVE_DEBOUNCE_MS);
    },
    [canEditProject, projectId, queryClient, persistCss],
  );

  const writeProjectTheme = useCallback(
    async (nextStyles: JsonRecord): Promise<boolean> => {
      if (!projectId) return false;
      try {
        const updated = await updateProject({
          data: {
            projectId,
            updates: {
              styles: nextStyles,
            },
          },
        });
        queryClient.setQueryData<Project>(projectKeys.detail(projectId), updated);
        themeDirtyRef.current = false;
        setThemeDiagnostic(null);
        return true;
      } catch (err: unknown) {
        themeDirtyRef.current = false;
        toast.error(errorMessageFrom(err, `Failed to save ${VIRTUAL_THEME_PATH}.`));
        return false;
      }
    },
    [projectId, queryClient],
  );

  const persistTheme = useCallback(
    async (
      nextStyles: JsonRecord,
      previousStyles: JsonRecord | null,
    ): Promise<void> => {
      const ok = await writeProjectTheme(nextStyles);
      if (!ok) return;
      toast.success(`Updated ${VIRTUAL_THEME_PATH}`, {
        action: {
          label: "Undo",
          onClick: () => {
            if (themeTimerRef.current) {
              clearTimeout(themeTimerRef.current);
              themeTimerRef.current = null;
            }
            themeDirtyRef.current = true;
            const restore = previousStyles ?? {};
            void writeProjectTheme(restore).then((reverted) => {
              if (reverted) {
                setThemeValue(generateThemeFile(restore));
                setThemeDiagnostic(null);
              }
            });
          },
        },
      });
    },
    [writeProjectTheme],
  );

  const handleThemeChange = useCallback(
    (next: string | undefined): void => {
      const raw = next ?? "";
      setThemeValue(raw);
      if (!canEditProject || !projectId) return;

      themeDirtyRef.current = true;
      if (themeTimerRef.current) clearTimeout(themeTimerRef.current);
      themeTimerRef.current = setTimeout(() => {
        themeTimerRef.current = null;
        const parsed = parseThemeFile(raw);
        if (!parsed.ok) {
          setThemeDiagnostic(parsed.diagnostic);
          return;
        }
        setThemeDiagnostic(null);
        const latest =
          queryClient.getQueryData<Project>(projectKeys.detail(projectId)) ??
          projectRef.current;
        const previousStyles = latest?.styles
          ? toJsonThemeRecord(latest.styles)
          : null;
        const nextStyles = toJsonThemeRecord(parsed.theme);
        if (isEqual(nextStyles, previousStyles ?? {})) {
          themeDirtyRef.current = false;
          return;
        }
        void persistTheme(nextStyles, previousStyles);
      }, SAVE_DEBOUNCE_MS);
    },
    [canEditProject, projectId, queryClient, persistTheme],
  );

  return {
    files,
    activeFile,
    activeNonPageFile,
    cssValue,
    themeValue,
    themeDiagnostic,
    canCreatePages,
    canDeletePages,
    canEditProject,
    openFile,
    createFile,
    deleteFile,
    getComponentUsageCount,
    handleCssChange,
    handleThemeChange,
  };
}
