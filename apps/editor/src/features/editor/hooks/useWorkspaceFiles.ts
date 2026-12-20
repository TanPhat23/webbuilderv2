import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/features/auth/context/AuthContext";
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
  readonly activePageFile: VirtualFileEntry | undefined;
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

  const activePageFile = useMemo<VirtualFileEntry | undefined>(
    () => findVirtualFileByPageId(files, pageId),
    [files, pageId],
  );

  const activeFile = useMemo<VirtualFileEntry>(() => {
    if (activeNonPageFile) {
      const nonPage = findVirtualFileByPath(files, activeNonPageFile);
      if (nonPage) return nonPage;
    }
    if (activePageFile) return activePageFile;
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
  }, [activeNonPageFile, activePageFile, files, canEditProject]);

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
  const themeEditVersionRef = useRef(0);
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
      themeEditVersionRef.current += 1;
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
        if (!cssTimerRef.current && sanitizeProjectCss(cssValueRef.current) === nextCss) {
          cssDirtyRef.current = false;
        }
        return true;
      } catch (err: unknown) {
        if (!cssTimerRef.current && sanitizeProjectCss(cssValueRef.current) === nextCss) {
          cssDirtyRef.current = false;
        }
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
            const preUndoCss = cssValueRef.current;
            cssDirtyRef.current = true;
            void writeProjectCss(previousCss).then((reverted) => {
              if (
                reverted &&
                !cssTimerRef.current &&
                cssValueRef.current === preUndoCss
              ) {
                cssValueRef.current = previousCss;
                cssDirtyRef.current = false;
                setCssValue(previousCss);
              }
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
      cssValueRef.current = raw;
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
          if (!cssTimerRef.current && sanitizeProjectCss(cssValueRef.current) === sanitized) {
            cssDirtyRef.current = false;
          }
          return;
        }
        void persistCss(sanitized, previousCss);
      }, SAVE_DEBOUNCE_MS);
    },
    [canEditProject, projectId, queryClient, persistCss],
  );

  const writeProjectTheme = useCallback(
    async (nextStyles: JsonRecord, saveVersion: number): Promise<boolean> => {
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
        if (!themeTimerRef.current && themeEditVersionRef.current === saveVersion) {
          themeDirtyRef.current = false;
        }
        setThemeDiagnostic(null);
        return true;
      } catch (err: unknown) {
        if (!themeTimerRef.current && themeEditVersionRef.current === saveVersion) {
          themeDirtyRef.current = false;
        }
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
      saveVersion: number,
    ): Promise<void> => {
      const ok = await writeProjectTheme(nextStyles, saveVersion);
      if (!ok) return;
      toast.success(`Updated ${VIRTUAL_THEME_PATH}`, {
        action: {
          label: "Undo",
          onClick: () => {
            if (themeTimerRef.current) {
              clearTimeout(themeTimerRef.current);
              themeTimerRef.current = null;
            }
            themeEditVersionRef.current += 1;
            const undoVersion = themeEditVersionRef.current;
            themeDirtyRef.current = true;
            const restore = previousStyles ?? {};
            void writeProjectTheme(restore, undoVersion).then((reverted) => {
              if (
                reverted &&
                !themeTimerRef.current &&
                themeEditVersionRef.current === undoVersion
              ) {
                const nextTheme = generateThemeFile(restore);
                themeValueRef.current = nextTheme;
                setThemeValue(nextTheme);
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
      themeValueRef.current = raw;
      setThemeValue(raw);
      if (!canEditProject || !projectId) return;

      themeEditVersionRef.current += 1;
      const editVersion = themeEditVersionRef.current;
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
          if (!themeTimerRef.current && themeEditVersionRef.current === editVersion) {
            themeDirtyRef.current = false;
          }
          return;
        }
        void persistTheme(nextStyles, previousStyles, editVersion);
      }, SAVE_DEBOUNCE_MS);
    },
    [canEditProject, projectId, queryClient, persistTheme],
  );

  return {
    files,
    activeFile,
    activePageFile,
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
