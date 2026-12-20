import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useAuth } from "@/features/auth/context/AuthContext";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import type { Page } from "@/features/pages";
import { useComponentActions } from "@/features/editor/hooks/useComponentActions";
import {
  projectComponentElementsKey,
  rememberPendingMaster,
} from "@/features/editor/hooks/useProjectComponents";
import { createComponentMaster } from "@/features/editor/services/component-master.service";
import {
  MAX_CATALOG_COMPONENTS,
  type CatalogComponentInput,
} from "@/features/editor/lib/code/catalog";
import { ElementStore } from "@/features/editor/store/element-store";
import { useSelectionStore } from "@/features/editor/store/selection-store";
import { useEditorContext } from "@/features/editor/context/EditorContext";
import { useCollaborationOptional } from "@/features/collaboration/context/CollaborationContext";
import { useEditorPermissions } from "@/features/editor/hooks/useEditorPermissions";
import { useActiveLogic } from "@/features/interactions/logic-hooks";
import { readStoredPreamble, savePreamble } from "@/features/editor/lib/code/customCode";
import { nextSaveFailureStreak, readPageCodePreamble, resolvePagePreamble, SAVE_FAILED_TOAST_ID, sameCodePreamble } from "@/features/editor/lib/code/runtimePersistence";
import { savePageCodePreamble } from "@/features/editor/services/code-runtime.service";
import { elementService } from "@/features/elements/services/element.service";
import { getProjectById, getProjectPages, updateProject } from "@/features/projects/api/project.api";
import { createPage, deleteProjectPage } from "@/features/projects/api/page.api";
import { componentRoots } from "@webbuilder/site-runtime/projects/components";
import { newEntityId } from "@webbuilder/site-runtime/lib/entity-id";
import { projectKeys } from "@/features/projects/hooks/useProjects";
import { registerAgentHost } from "./runtime";
import { cmsKeys } from "@/features/cms/query-keys";
import { listContentTypes } from "@/features/cms/api/cms.api";
import { contentTypesToSchemas } from "@/features/editor/lib/code/collectionTypes";
import { useAgentActivity } from "./activity";
import { liveEditPlayer } from "./liveEditPlayer";
import type { ProjectStylePatch } from "./executor";
import type { WorkspacePageSummary } from "@/features/editor/lib/workspace/virtualFs";
import { hasInteractionCode, toCode } from "@/features/interactions/codegen/interactions";
import { deletePageFromCache } from "@/features/editor/store/delete-page";

type Json = Record<string, unknown>;

/**
 * Registers this editor as the place CLI tool calls run. Renders nothing.
 *
 * Mounted once by the editor frame, so it lives as long as the project is open
 * and not just while a page's canvas is on screen: a CLI can switch pages and
 * change project styling without the bridge disappearing under it.
 */
export function AgentHost(): null {
  const { editor, editingMode, projectId } = useEditorContext();
  const permissions = useEditorPermissions(projectId);
  const { userId, getToken } = useAuth();
  const collab = useCollaborationOptional();
  const logic = useActiveLogic();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { createComponent } = useComponentActions();
  const componentAction = useRef(createComponent);
  componentAction.current = createComponent;
  const saveFailing = useRef(false);

  const canEdit = !editor.isReadOnly && !editor.isLocked && editingMode !== "code" && !!permissions?.canEditElements;
  const ready = !editor.isLoading && (collab ? collab.isSynced : true);
  const live = useRef({ permissionsLoading: !!permissions?.isLoading, codeMode: editingMode === "code", locked: !!editor.isLocked, canEdit, ready, logic, projectId, userId, getToken, canEditProject: !!permissions?.canEditProject, canCreatePages: !!permissions?.canCreatePages, canDeletePages: !!permissions?.canDeletePages });
  live.current = { permissionsLoading: !!permissions?.isLoading, codeMode: editingMode === "code", locked: !!editor.isLocked, canEdit, ready, logic, projectId, userId, getToken, canEditProject: !!permissions?.canEditProject, canCreatePages: !!permissions?.canCreatePages, canDeletePages: !!permissions?.canDeletePages };

  useEffect(() => {
    const broadcaster = collab?.sendAgentPresence ?? null;
    liveEditPlayer.setPresenceBroadcaster(broadcaster);
    return () => {
      liveEditPlayer.setPresenceBroadcaster(null);
    };
  }, [collab?.sendAgentPresence]);

  useEffect(() => {
    return () => {
      liveEditPlayer.flush();
    };
  }, [logic.pageId]);

  useEffect(() => {
    const pageOf = () => live.current.logic.pageId ?? undefined;

    /** The project's saved styling is read fresh: the settings panel may have changed it. */
    async function setProjectStyle(patch: ProjectStylePatch): Promise<ProjectStylePatch> {
      const id = live.current.projectId;
      if (!id) throw new Error("No project is open.");
      const project = await getProjectById({ data: { projectId: id } });
      const styles = { ...((project.styles as Json | null) ?? {}) };
      const before: ProjectStylePatch = {
        ...(patch.css !== undefined ? { css: project.header?.cssStyles ?? "" } : {}),
        ...(patch.autoCreateComponents !== undefined
          ? { autoCreateComponents: project.header?.autoCreateComponents ?? true }
          : {}),
      };
      if (patch.theme) {
        before.theme = {};
        for (const [key, value] of Object.entries(patch.theme)) {
          before.theme[key] = key in styles ? styles[key] : null;
          if (value === null) delete styles[key];
          else styles[key] = value;
        }
      }
      const hasHeaderPatch = patch.css !== undefined || patch.autoCreateComponents !== undefined;
      const updated = await updateProject({
        data: {
          projectId: id,
          updates: {
            ...(hasHeaderPatch && {
              header: {
                ...project.header,
                ...(patch.css !== undefined ? { cssStyles: patch.css } : {}),
                ...(patch.autoCreateComponents !== undefined
                  ? { autoCreateComponents: patch.autoCreateComponents }
                  : {}),
              },
            }),
            ...(patch.theme && { styles: styles as never }),
          },
        },
      });
      queryClient.setQueryData(projectKeys.detail(id), updated);
      return before;
    }

    registerAgentHost({
      isComponentPage: () => ElementStore.getState().isComponentPage,
      createComponent: (name, fromElementId) => componentAction.current(name, { fromElementId }),
      createComponentFromTree: async (name, root) => {
        const id = live.current.projectId;
        const uid = live.current.userId;
        if (!id || !uid) throw new Error("No active project session.");
        const res = await createComponentMaster({
          projectId: id,
          name,
          source: root,
          session: { userId: uid, getToken: live.current.getToken },
        });
        if (!res.root) {
          throw new Error(`Created component "${name}" is missing its root element.`);
        }
        await queryClient.cancelQueries({ queryKey: projectKeys.pages(id), exact: true });
        queryClient.setQueryData<Page[]>(projectKeys.pages(id), (pages) => [
          ...(pages ?? []).filter((p) => p.Id !== res.page.Id),
          res.page,
        ]);
        rememberPendingMaster(id, res.page.Id, [res.root]);
        void queryClient.invalidateQueries({ queryKey: projectComponentElementsKey(id) });
        return { id: res.page.Id, name: res.page.Name, rootId: res.root.id, nodeIds: res.nodeIds };
      },
      deleteComponentMaster: async (cpPageId) => {
        const id = live.current.projectId;
        if (!id) throw new Error("No project is open.");
        await deleteProjectPage({ data: { projectId: id, pageId: cpPageId } });
        await queryClient.cancelQueries({ queryKey: projectKeys.pages(id), exact: true });
        queryClient.setQueryData<Page[]>(projectKeys.pages(id), (pages) =>
          (pages ?? []).filter((p) => p.Id !== cpPageId),
        );
        void queryClient.invalidateQueries({ queryKey: projectComponentElementsKey(id) });
      },
      getComponents: async () => {
        const id = live.current.projectId;
        if (!id) throw new Error("No project is open.");
        const [pages, saved] = await Promise.all([
          queryClient.fetchQuery({ queryKey: projectKeys.pages(id), queryFn: () => getProjectPages({ data: { projectId: id } }), staleTime: 0 }),
          elementService.listProjectElements(id),
        ]);
        const state = ElementStore.getState();
        const current = pageOf();
        const elements = current && live.current.ready && state.activePage?.projectId === id && state.activePage.pageId === current
          ? [...saved.filter((element) => element.pageId !== current), ...state.elements]
          : saved;
        const components = pages.filter(({ Type, DeletedAt }) => Type === "cp" && !DeletedAt).map(({ Id, Name }) => ({ id: Id, name: Name }));
        return { pages: components, pageIds: new Set(components.map(({ id }) => id)), elements };
      },
      getElements: () => ElementStore.getState().elements,
      getPageId: pageOf,
      isReady: () => {
        const first = ElementStore.getState().elements[0] as { pageId?: string } | undefined;
        // The previous page's tree stays in the store until the new one syncs.
        return live.current.ready && (!first?.pageId || first.pageId === pageOf());
      },
      canEdit: () => live.current.canEdit,
      whyNotEditable: () => {
        const l = live.current;
        if (l.permissionsLoading) return { code: "editor_not_ready", message: "The editor is still checking the user's permissions. Try again in a moment." };
        if (l.codeMode) return { code: "editor_locked", message: "The editor is in code mode, which is read-only for edits from the CLI. Ask the user to switch back to visual mode, then try again." };
        if (l.locked) return { code: "editor_locked", message: "This page is locked in the editor. Ask the user to unlock it, then try again." };
        return { code: "forbidden", message: "The user has read-only access to this project." };
      },
      canEditProject: () => live.current.canEditProject,
      canCreatePages: () => live.current.canCreatePages,
      canDeletePages: () => live.current.canDeletePages,
      getWorkspacePages: async (): Promise<readonly WorkspacePageSummary[]> => {
        const id = live.current.projectId;
        if (!id) throw new Error("No project is open.");
        const pages = await queryClient.fetchQuery({
          queryKey: projectKeys.pages(id),
          queryFn: () => getProjectPages({ data: { projectId: id } }),
          staleTime: 0,
        });
        return pages.map((page) => ({
          id: page.Id,
          name: page.Name,
          slug: page.Slug ?? null,
          type: page.Type,
          deletedAt: page.DeletedAt ? String(page.DeletedAt) : null,
        }));
      },
      getProjectStyles: async (): Promise<{ readonly css: string; readonly theme: Record<string, unknown> }> => {
        const id = live.current.projectId;
        if (!id) throw new Error("No project is open.");
        const project = await getProjectById({ data: { projectId: id } });
        queryClient.setQueryData(projectKeys.detail(id), project);
        const theme: Record<string, unknown> = {};
        if (project.styles && typeof project.styles === "object" && !Array.isArray(project.styles)) {
          for (const [key, value] of Object.entries(project.styles)) {
            theme[key] = value;
          }
        }
        return {
          css: project.header?.cssStyles ?? "",
          theme,
        };
      },
      getAutoCreateComponents: async (): Promise<boolean> => {
        const id = live.current.projectId;
        if (!id) return true;
        const project = await getProjectById({ data: { projectId: id } });
        queryClient.setQueryData(projectKeys.detail(id), project);
        return project.header?.autoCreateComponents ?? true;
      },
      getInteractionsCode: async (): Promise<string | null> => {
        const { variables, flows } = live.current.logic;
        const input = {
          elements: ElementStore.getState().elements,
          variables,
          flows,
        };
        return hasInteractionCode(input) ? toCode(input) : null;
      },
      deletePage: async (targetPageId: string): Promise<void> => {
        const id = live.current.projectId;
        if (!id) throw new Error("No project is open.");
        const pages = await queryClient.fetchQuery({
          queryKey: projectKeys.pages(id),
          queryFn: () => getProjectPages({ data: { projectId: id } }),
          staleTime: 0,
        });
        const target = pages.find((page) => page.Id === targetPageId);
        await deletePageFromCache(
          queryClient,
          projectKeys.pages(id),
          id,
          targetPageId,
          async (pid, pageIdToDelete) => {
            await deleteProjectPage({ data: { projectId: pid, pageId: pageIdToDelete } });
          },
          pages,
        );
        if (target?.Type === "cp") {
          void queryClient.invalidateQueries({
            queryKey: projectComponentElementsKey(id),
          });
        }
      },
      createPage: async (name, options) => {
        const id = live.current.projectId;
        if (!id) throw new Error("No project is open.");
        const page = await createPage({
          data: {
            Id: newEntityId(),
            Name: name,
            ...(options?.slug !== undefined ? { Slug: options.slug } : {}),
            ...(options?.contentTypeId !== undefined ? { ContentTypeId: options.contentTypeId } : {}),
            ...(options?.requireAuth !== undefined ? { RequireAuth: options.requireAuth } : {}),
            ...(options?.allowedRoles !== undefined ? { AllowedRoles: [...options.allowedRoles] } : {}),
            ProjectId: id,
            Styles: {},
            Type: options?.type ?? "sp",
          },
        });
        await queryClient.cancelQueries({ queryKey: projectKeys.pages(id), exact: true });
        queryClient.setQueryData<(typeof page)[]>(projectKeys.pages(id), (pages) => [...(pages ?? []), page]);
        return {
          id: page.Id,
          name: page.Name,
          slug: page.Slug,
          type: page.Type,
          contentTypeId: page.ContentTypeId,
          requireAuth: page.RequireAuth,
          allowedRoles: page.AllowedRoles,
        };
      },
      openPage: async (pageId) => {
        const id = live.current.projectId;
        if (!id) return false;
        const pages = await queryClient.fetchQuery({ queryKey: projectKeys.pages(id), queryFn: () => getProjectPages({ data: { projectId: id } }), staleTime: 0 });
        if (!pages.some((p: { Id: string }) => p.Id === pageId)) return false;
        // Answer first: the collaboration socket is rebuilt for the new page, and
        // a reply sent after that would go nowhere.
        setTimeout(() => void navigate({ to: `/editor/${id}?page=${pageId}` }), 100);
        return true;
      },
      setProjectStyle,
      notifyProjectChanged: (summary, undo) => {
        useAgentActivity.getState().mark(false);
        toast("Your CLI changed the project", { description: summary, ...(undo && { action: { label: "Undo", onClick: undo } }) });
      },
      replaceTree: (next) => {
        useAgentActivity.getState().mark(true);
        ElementStore.getState().replaceTree(next);
      },
      playTreeChange: (before, next, summary) => {
        useAgentActivity.getState().mark(true);
        liveEditPlayer.play({
          beforeTree: before,
          afterTree: next,
          agentName: "MCP Agent",
          summary,
          onComplete: () => {
            useAgentActivity.getState().mark(false);
            toast("Your CLI changed the page", {
              description: summary,
              action: {
                label: "Undo",
                onClick: () => ElementStore.getState().undo(),
              },
            });
          },
        });
      },
      flushPlayback: () => {
        liveEditPlayer.flush();
      },
      getSelectedId: () => useSelectionStore.getState().selectedElementId,
      generateCode: async () => {
        const id = live.current.projectId;
        const { variables, flows, pageId } = live.current.logic;
        let components: CatalogComponentInput[] = [];
        let componentName: string | undefined;
        const isComponentPage = ElementStore.getState().isComponentPage;
        if (id) {
          const pages = await queryClient.fetchQuery({
            queryKey: projectKeys.pages(id),
            queryFn: () => getProjectPages({ data: { projectId: id } }),
            staleTime: 0,
          });
          const cpPages = pages.filter(({ Type, DeletedAt }) => Type === "cp" && !DeletedAt);
          if (isComponentPage && pageId) {
            componentName = cpPages.find((p) => p.Id === pageId)?.Name;
          }
          const cpPageIds = cpPages.map((p) => p.Id);
          const saved = cpPageIds.length > 0 ? await elementService.listElementsByPages(id, cpPageIds) : [];
          const state = ElementStore.getState();
          const elements = pageId && live.current.ready && state.activePage?.projectId === id && state.activePage.pageId === pageId
            ? [...saved.filter((el) => el.pageId !== pageId), ...state.elements]
            : saved;
          const roots = componentRoots({ elements, pageIds: new Set(cpPageIds) });
          components = cpPages
            .flatMap((cp) => {
              const root = roots.get(cp.Id);
              return root ? [{ pageId: cp.Id, name: cp.Name, root }] : [];
            })
            .slice(0, MAX_CATALOG_COMPONENTS);
        }
        const pageMeta = isComponentPage
          ? { isComponentPage: true, ...(componentName ? { componentName } : {}) }
          : undefined;
        const result = await elementService.generateCode(
          ElementStore.getState().elements,
          {},
          { variables, flows },
          resolvePagePreamble(
            id ? queryClient.getQueryData<Page[]>(projectKeys.pages(id)) : undefined,
            pageId ?? undefined,
            readStoredPreamble,
          ),
          components,
          pageMeta,
        );
        return result.code;
      },
      getPreamble: () => {
        const { projectId } = live.current;
        return resolvePagePreamble(
          projectId ? queryClient.getQueryData<Page[]>(projectKeys.pages(projectId)) : undefined,
          pageOf(),
          readStoredPreamble,
        );
      },
      setPreamble: (next) => savePreamble(pageOf(), next),
      getCollectionSchemas: async () => {
        const { projectId } = live.current;
        if (!projectId) return [];
        const types = await queryClient.fetchQuery({
          queryKey: cmsKeys.contentTypes(projectId),
          queryFn: () => listContentTypes({ data: { projectId } }),
          staleTime: 30_000,
        });
        return contentTypesToSchemas(types);
      },
      getPersistedCode: (pageId) => {
        const { projectId } = live.current;
        if (!projectId) return undefined;
        return readPageCodePreamble(queryClient.getQueryData<Page[]>(projectKeys.pages(projectId)), pageId);
      },
      persistCodeRuntime: (pageId, codePreamble) => {
        const { projectId } = live.current;
        if (!projectId) return;
        const pages = queryClient.getQueryData<Page[]>(projectKeys.pages(projectId));
        if (sameCodePreamble(readPageCodePreamble(pages, pageId), codePreamble)) return;
        savePageCodePreamble(queryClient, projectId, pageId, codePreamble).then(
          () => {
            saveFailing.current = nextSaveFailureStreak(saveFailing.current, "saved").failing;
          },
          (err: unknown) => {
            console.error("Failed to save the page code", err);
            const streak = nextSaveFailureStreak(saveFailing.current, "failed");
            saveFailing.current = streak.failing;
            if (streak.notify) toast.error("Couldn't save the page code from your CLI.", { id: SAVE_FAILED_TOAST_ID });
          },
        );
      },
      notifyChanged: (summary) => {
        useAgentActivity.getState().mark(false);
        toast("Your CLI changed the page", {
          description: summary,
          action: { label: "Undo", onClick: () => ElementStore.getState().undo() },
        });
      },
    });
    return () => {
      liveEditPlayer.flush();
      registerAgentHost(null);
    };
  }, [navigate, queryClient]);

  return null;
}
