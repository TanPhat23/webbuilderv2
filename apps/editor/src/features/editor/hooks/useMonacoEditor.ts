import { useCMSContentTypes } from "@/features/cms/hooks/useCMSContent";
import { contentTypesToSchemas } from "@/features/editor/lib/code/collectionTypes";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/features/auth/context/AuthContext";
import { useMonaco, type Monaco, type OnMount } from "@monaco-editor/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type * as monacoEditor from "monaco-editor";
import { toast } from "sonner";
import { MONACO_COMPILER_OPTIONS } from "@/features/editor/lib/monaco/constants";
import { registerPrettierFormatter } from "@/features/editor/lib/monaco/format";
import {
  loadMonacoTypes,
  updateMonacoComponentTypes,
  updateMonacoCollectionTypes,
} from "@/features/editor/lib/monaco/types";
import { contentChange } from "@/features/editor/lib/monaco/content-change";
import { useElements, useReplaceTree, useElementStore } from "@/features/editor";
import { useSelectedElementId } from "@/features/editor/store/selectors/selection-selectors";
import {
  findElementSubtree,
  replaceElementSubtree,
} from "@/features/editor/lib/code/scopedElement";
import { useEditorContext } from "@/features/editor/context/EditorContext";
import { useEditorPermissions } from "@/features/editor/hooks/useEditorPermissions";
import {
  projectComponentElementsKey,
  rememberPendingMaster,
  useProjectComponents,
} from "@/features/editor/hooks/useProjectComponents";
import { createComponentMaster } from "@/features/editor/services/component-master.service";
import { elementService } from "@/features/editor";
import { diffTrees } from "@/features/editor/utils/element/treeDiff";
import { isEqual } from "lodash-es";
import { readStoredPreamble, savePreamble, type Preamble } from "@/features/editor/lib/code/customCode";
import {
  buildComponentCatalog,
  MAX_CATALOG_COMPONENTS,
  type CatalogComponentInput,
} from "@/features/editor/lib/code/catalog";
import type { CodeDiagnostic } from "@/features/editor/lib/code/parseCode";
import {
  adoptServerPreamble,
  buildPersistOnCompileFailure,
  nextSaveFailureStreak,
  readPageCodePreamble,
  resolvePagePreamble,
  runtimeCompileDiagnostic,
  SAVE_FAILED_TOAST_ID,
  sameCodePreamble,
  toPersistedCodePreamble,
  type PreambleSync,
} from "@/features/editor/lib/code/runtimePersistence";
import type { PersistedCodePreamble } from "@webbuilder/site-runtime/types/site";
import { savePageCodePreamble } from "@/features/editor/services/code-runtime.service";
import { useActiveLogic } from "@/features/interactions/logic-hooks";
import type { Page } from "@/features/pages";
import { deleteProjectPage } from "@/features/projects/api/page.api";
import { getProjectById, updateProject } from "@/features/projects/api/project.api";
import { projectKeys } from "@/features/projects/hooks/useProjects";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";

function useDebouncedValue<T>(value: T, delay = 50) {
  const [debounced, setDebounced] = useState<T>(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

/** How long typing pauses before the code is applied to the design. */
const APPLY_DELAY_MS = 500;
const MARKER_OWNER = "webbuilder-code";

export type CodeScope = "page" | "selected";

export function useMonacoEditor(initialValue: string = "") {
  const monaco = useMonaco();
  const elements = useElements();
  const { projectId, editor } = useEditorContext();
  const { data: contentTypes } = useCMSContentTypes(projectId ?? undefined);
  const collectionSchemas = useMemo(() => contentTypesToSchemas(contentTypes), [contentTypes]);
  const collectionSchemasRef = useRef(collectionSchemas);
  const permissions = useEditorPermissions(projectId);
  const { userId, getToken } = useAuth();
  const { pages: componentPages, roots: componentRootsMap } = useProjectComponents();
  // Variables and flows in scope on this page, so interactions generate with them.
  const { variables, flows } = useActiveLogic();
  const [value, setValue] = useState<string>(initialValue);
  const valueRef = useRef<string>(initialValue);
  valueRef.current = value;
  const [pendingComponentNames, setPendingComponentNames] = useState<readonly string[]>([]);
  const pendingComponentNamesRef = useRef<readonly string[]>([]);
  const updatePendingComponentNames = useCallback((names: readonly string[]) => {
    pendingComponentNamesRef.current = names;
    setPendingComponentNames(names);
  }, []);
  const [hasParseError, setHasParseError] = useState<boolean>(false);
  const hasParseErrorRef = useRef<boolean>(false);
  const updateParseError = useCallback((next: boolean): void => {
    hasParseErrorRef.current = next;
    setHasParseError(next);
  }, []);
  const [hasPendingCanvasUpdate, setHasPendingCanvasUpdate] = useState<boolean>(false);
  const pendingCodeRef = useRef<string | null>(null);
  const setPendingCode = useCallback((next: string | null): void => {
    pendingCodeRef.current = next;
    setHasPendingCanvasUpdate(next !== null);
  }, []);
  const [isCommitting, setIsCommitting] = useState(false);
  const isCommittingRef = useRef(false);
  const editorRef = useRef<monacoEditor.editor.IStandaloneCodeEditor | null>(
    null,
  );

  // The code panel sits outside the canvas's EditorFlagsProvider, so it derives edit access itself.
  const canEdit = !editor.isReadOnly && !editor.isLocked && permissions.canEditElements;
  const pageId = useElementStore((s) => s.activePage?.pageId);
  const isComponentPage = useElementStore((s) => s.isComponentPage);
  const selectedElementId = useSelectedElementId();
  const [codeScope, setCodeScopeState] = useState<CodeScope>("page");
  const [pinnedScopeId, setPinnedScopeId] = useState<string | null>(null);

  const liveSelectedSubtree = useMemo(
    () => (selectedElementId ? findElementSubtree(elements, selectedElementId) : null),
    [elements, selectedElementId],
  );
  // While holding a parse error in Selected scope, stay pinned to the element being edited so clicking away never swaps buffers.
  const effectiveScopedId =
    codeScope === "selected" && !isComponentPage
      ? (hasParseError && pinnedScopeId ? pinnedScopeId : selectedElementId ?? pinnedScopeId)
      : null;
  const activeScopedElement = useMemo(
    () => (effectiveScopedId ? findElementSubtree(elements, effectiveScopedId) : null),
    [elements, effectiveScopedId],
  );
  const activeScopedElementRef = useRef<EditorElement | null>(null);
  activeScopedElementRef.current = activeScopedElement;
  const codeScopeRef = useRef<CodeScope>("page");
  codeScopeRef.current = codeScope;

  const setCodeScope = useCallback((next: CodeScope): void => {
    setCodeScopeState(next);
    if (next === "selected") {
      setPinnedScopeId(selectedElementId ?? null);
    } else {
      setPinnedScopeId(null);
    }
    updateParseError(false);
    setPendingCode(null);
  }, [selectedElementId, setPendingCode, updateParseError]);

  useEffect(() => {
    if (codeScope === "selected" && !hasParseError && selectedElementId) {
      setPinnedScopeId(selectedElementId);
    }
  }, [codeScope, hasParseError, selectedElementId]);

  const catalogInputs = useMemo<CatalogComponentInput[]>(() => {
    const entries: CatalogComponentInput[] = [];
    for (const page of componentPages) {
      if (entries.length >= MAX_CATALOG_COMPONENTS) break;
      const root = componentRootsMap.get(page.Id);
      if (root) entries.push({ pageId: page.Id, name: page.Name, root });
    }
    return entries;
  }, [componentPages, componentRootsMap]);

  const catalog = useMemo(() => buildComponentCatalog(catalogInputs), [catalogInputs]);
  const catalogRef = useRef(catalog);
  catalogRef.current = catalog;

  const activeComponentName = useMemo(
    () => (isComponentPage && pageId ? componentPages.find((p) => p.Id === pageId)?.Name : undefined),
    [isComponentPage, pageId, componentPages],
  );
  const pageMeta = useMemo(
    () =>
      isComponentPage
        ? { isComponentPage: true, ...(activeComponentName ? { componentName: activeComponentName } : {}) }
        : undefined,
    [isComponentPage, activeComponentName],
  );
  const pageMetaRef = useRef(pageMeta);
  pageMetaRef.current = pageMeta;

  const queryClient = useQueryClient();

  const { data: projectDetail } = useQuery({
    queryKey: projectKeys.detail(projectId ?? ""),
    queryFn: () => getProjectById({ data: { projectId: projectId ?? "" } }),
    enabled: Boolean(projectId),
    refetchOnWindowFocus: false,
  });
  const autoCreateComponents = projectDetail?.header?.autoCreateComponents ?? true;
  const autoCreateComponentsRef = useRef(autoCreateComponents);
  autoCreateComponentsRef.current = autoCreateComponents;
  const [isUpdatingAutoCreate, setIsUpdatingAutoCreate] = useState(false);

  const toggleAutoCreateComponents = useCallback(async (): Promise<void> => {
    if (!projectId || !permissions.canEditProject || isUpdatingAutoCreate) return;
    const next = !autoCreateComponentsRef.current;
    setIsUpdatingAutoCreate(true);
    try {
      const latest =
        queryClient.getQueryData<typeof projectDetail>(projectKeys.detail(projectId)) ??
        (await getProjectById({ data: { projectId } }));
      const updated = await updateProject({
        data: {
          projectId,
          updates: {
            header: {
              ...latest?.header,
              autoCreateComponents: next,
            },
          },
        },
      });
      queryClient.setQueryData(projectKeys.detail(projectId), updated);
      toast.success(
        next
          ? "Auto-create components enabled for code"
          : "Auto-create components disabled (local helpers stay inline)",
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to update setting.");
    } finally {
      setIsUpdatingAutoCreate(false);
    }
  }, [isUpdatingAutoCreate, permissions.canEditProject, projectId, queryClient]);

  // Imports and hooks the user wrote around the JSX: the server's copy, else the one kept in this browser.
  const readInitialPreamble = useCallback(
    (id: string | undefined): Preamble =>
      resolvePagePreamble(
        projectId ? queryClient.getQueryData<Page[]>(projectKeys.pages(projectId)) : undefined,
        id,
        readStoredPreamble,
      ),
    [projectId, queryClient],
  );
  const [preamble, setPreamble] = useState<Preamble>(() => readInitialPreamble(pageId));
  const preambleRef = useRef(preamble);
  preambleRef.current = preamble;
  // Whether the preamble is the browser's copy because the server's was not loaded yet, and whether it has been edited since.
  const preambleSyncRef = useRef<PreambleSync>({ fromStorage: false, edited: false });
  useEffect(() => {
    if (applyTimerRef.current) {
      clearTimeout(applyTimerRef.current);
      applyTimerRef.current = null;
    }
    forceApplyTargetRef.current = null;
    updatePendingComponentNames([]);
    updateParseError(false);
    setPendingCode(null);
    setPinnedScopeId(null);
    const persisted = projectId
      ? readPageCodePreamble(queryClient.getQueryData<Page[]>(projectKeys.pages(projectId)), pageId)
      : undefined;
    preambleSyncRef.current = { fromStorage: !persisted, edited: false };
    setPreamble(readInitialPreamble(pageId));
  }, [pageId, projectId, queryClient, readInitialPreamble, updatePendingComponentNames, updateParseError, setPendingCode]);
  // The pages can load after the editor opens: switch to the server's copy unless the user has edited since.
  useEffect(() => {
    if (!projectId) return;
    const adopt = (): void => {
      const persisted = readPageCodePreamble(queryClient.getQueryData<Page[]>(projectKeys.pages(projectId)), pageId);
      const adopted = adoptServerPreamble(preambleSyncRef.current, persisted, preambleRef.current);
      if (persisted) preambleSyncRef.current = { ...preambleSyncRef.current, fromStorage: false };
      if (!adopted || !pageId) return;
      savePreamble(pageId, adopted);
      setPreamble(adopted);
    };
    adopt();
    return queryClient.getQueryCache().subscribe((event) => {
      if (event.type === "updated" && isEqual(event.query.queryKey, projectKeys.pages(projectId))) adopt();
    });
  }, [pageId, projectId, queryClient]);
  const replaceTree = useReplaceTree();
  const monacoRef = useRef<Monaco | null>(null);
  const applyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Always the latest, so a delayed apply reads the current page, not the one it was scheduled on.
  const elementsRef = useRef(elements);
  elementsRef.current = elements;
  const generatedCodeRef = useRef<string | undefined>(undefined);

  const isEditorFocusedRef = useRef(false);
  const forceApplyTargetRef = useRef<EditorElement[] | null>(null);
  const lastAppliedCodeRef = useRef<string | null>(null);

  // The "cannot run live" warning stays until a compile succeeds, even when other diagnostics are cleared.
  const runtimeWarningRef = useRef<CodeDiagnostic | null>(null);
  // True while saves to the server are failing, so the user is told once per streak.
  const saveFailingRef = useRef(false);

  const setDiagnosticMarker = useCallback((diagnostic: CodeDiagnostic) => {
    const model = editorRef.current?.getModel();
    const currentMonaco = monacoRef.current;
    if (!model || !currentMonaco) return;
    currentMonaco.editor.setModelMarkers(model, MARKER_OWNER, [
      {
        severity: currentMonaco.MarkerSeverity.Error,
        message: diagnostic.message,
        startLineNumber: diagnostic.line,
        startColumn: diagnostic.column,
        endLineNumber: diagnostic.endLine,
        endColumn: Math.max(diagnostic.endColumn, diagnostic.column + 1),
      },
    ]);
  }, []);

  const clearDiagnostics = useCallback(() => {
    const model = editorRef.current?.getModel();
    if (model && monacoRef.current) {
      monacoRef.current.editor.setModelMarkers(model, MARKER_OWNER, []);
    }
    if (runtimeWarningRef.current) setDiagnosticMarker(runtimeWarningRef.current);
  }, [setDiagnosticMarker]);

  /**
   * Keeps the page's code in this browser right away and, once it compiles, on
   * the server, so Preview and the live site run it. Code that cannot compile
   * is marked in the editor; the server gets its source and keeps running the
   * last good compiled code.
   */
  const persistPageCode = useCallback(
    async (
      activePageId: string | undefined,
      nextPreamble: Preamble,
      nextElements: readonly EditorElement[],
      // The preamble the page runs, which leaves out local components drawn inline until they are ported.
      runtimePreamble: Preamble,
    ): Promise<void> => {
      if (!activePageId) return;
      if (!isEqual(nextPreamble, preambleRef.current)) {
        preambleSyncRef.current = { ...preambleSyncRef.current, edited: true };
        savePreamble(activePageId, nextPreamble);
        setPreamble(nextPreamble);
      }
      try {
        const { compilePageRuntime } = await import("@/features/editor/lib/code/compileRuntime");
        const compiled = compilePageRuntime(runtimePreamble, nextElements);
        if (compiled.ok && runtimeWarningRef.current) {
          runtimeWarningRef.current = null;
          clearDiagnostics();
        }
        if (!compiled.ok) {
          runtimeWarningRef.current = runtimeCompileDiagnostic(compiled.error);
          setDiagnosticMarker(runtimeWarningRef.current);
        }
        if (!projectId) return;
        const pages = queryClient.getQueryData<Page[]>(projectKeys.pages(projectId));
        const current = readPageCodePreamble(pages, activePageId);
        // Code that cannot compile still saves its source, with the last good compiled code, so it is never lost and the live site keeps running.
        const next: PersistedCodePreamble | null = compiled.ok
          ? toPersistedCodePreamble(nextPreamble, compiled.compiledJs, compiled.program)
          : buildPersistOnCompileFailure(current, nextPreamble);
        if (sameCodePreamble(current, next)) return;
        await savePageCodePreamble(queryClient, projectId, activePageId, next);
        saveFailingRef.current = nextSaveFailureStreak(saveFailingRef.current, "saved").failing;
      } catch (err: unknown) {
        console.error("Failed to save the page code", err);
        const streak = nextSaveFailureStreak(saveFailingRef.current, "failed");
        saveFailingRef.current = streak.failing;
        if (streak.notify) {
          toast.error("Couldn't save the page code. Preview and the live site keep the last saved version.", {
            id: SAVE_FAILED_TOAST_ID,
          });
        }
      }
    },
    [clearDiagnostics, projectId, queryClient, setDiagnosticMarker],
  );

  const commitComponents = useCallback(async () => {
    if (!canEdit || isCommittingRef.current) return;
    if (applyTimerRef.current) {
      clearTimeout(applyTimerRef.current);
      applyTimerRef.current = null;
    }

    const currentCode = editorRef.current?.getValue() ?? valueRef.current;
    const activePageId = useElementStore.getState().activePage?.pageId;
    const scopedTarget = codeScopeRef.current === "selected" ? activeScopedElementRef.current : null;
    const { parseCode, bindExtractedComponentInstances } = await import(
      "@/features/editor/lib/code/parseCode"
    );
    if (useElementStore.getState().activePage?.pageId !== activePageId) return;

    const result = parseCode(currentCode, scopedTarget ? [scopedTarget] : elementsRef.current, activePageId, {
      catalog: catalogRef.current,
      mode: "commit",
      autoCreateComponents: autoCreateComponentsRef.current,
      isComponentPage: pageMetaRef.current?.isComponentPage,
      componentName: pageMetaRef.current?.componentName,
    });
    if (!result.ok) {
      updateParseError(true);
      setDiagnosticMarker(result.diagnostic);
      return;
    }

    if (scopedTarget && result.elements.length !== 1) {
      updateParseError(true);
      setDiagnosticMarker({
        line: 1,
        column: 1,
        endLine: 1,
        endColumn: 2,
        message: "Keep a single root element while editing in Selected scope.",
      });
      return;
    }

    updateParseError(false);
    if (result.extractedComponents.length === 0) {
      clearDiagnostics();
      updatePendingComponentNames([]);
      const nextElements = scopedTarget
        ? [...replaceElementSubtree(elementsRef.current, scopedTarget.id, result.elements[0]!)]
        : result.elements;
      const nextPreamble = scopedTarget ? preambleRef.current : result.preamble;
      const nextRuntimePreamble = scopedTarget ? preambleRef.current : result.runtimePreamble;
      void persistPageCode(activePageId, nextPreamble, nextElements, nextRuntimePreamble);
      if (diffTrees(elementsRef.current, nextElements).length > 0) {
        replaceTree(nextElements);
      }
      return;
    }

    if (!projectId || !userId || !permissions.canCreatePages) {
      toast.error("You cannot create components in this project.");
      return;
    }

    isCommittingRef.current = true;
    setIsCommitting(true);
    const createdMasters: Array<{
      page: Page;
      root: EditorElement;
      pascalName: string;
      nodeIds?: ReadonlyMap<string, string>;
    }> = [];
    try {
      for (const spec of result.extractedComponents) {
        const res = await createComponentMaster({
          projectId,
          name: spec.name,
          source: spec.root,
          session: { userId, getToken },
        });
        if (!res.root) {
          throw new Error(`Created component "${spec.name}" is missing its root element.`);
        }
        createdMasters.push({ page: res.page, root: res.root, pascalName: spec.pascalName, nodeIds: res.nodeIds });
      }

      const createdMap = new Map(
        createdMasters.map((m) => [m.pascalName, { pageId: m.page.Id, rootId: m.root.id, nodeIds: m.nodeIds }]),
      );
      const boundElements = bindExtractedComponentInstances(
        result.elements,
        result.pendingInstances,
        createdMap,
      );

      await queryClient.cancelQueries({ queryKey: projectKeys.pages(projectId), exact: true });
      queryClient.setQueryData<Page[]>(projectKeys.pages(projectId), (pages) => {
        const createdIds = new Set(createdMasters.map((m) => m.page.Id));
        return [
          ...(pages ?? []).filter((p) => !createdIds.has(p.Id)),
          ...createdMasters.map((m) => m.page),
        ];
      });
      for (const master of createdMasters) {
        rememberPendingMaster(projectId, master.page.Id, [master.root]);
      }
      void queryClient.invalidateQueries({ queryKey: projectComponentElementsKey(projectId) });

      if (useElementStore.getState().activePage?.pageId !== activePageId) return;

      clearDiagnostics();
      updatePendingComponentNames([]);
      void persistPageCode(activePageId, result.preamble, boundElements, result.runtimePreamble);
      if (createdMasters.length > 0) {
        forceApplyTargetRef.current = boundElements;
      }
      replaceTree(boundElements);
      toast.success(
        `Ported ${createdMasters.length} component${createdMasters.length === 1 ? "" : "s"}`,
      );
    } catch (err: unknown) {
      await Promise.allSettled(
        createdMasters.map((m) => deleteProjectPage({ data: { projectId, pageId: m.page.Id } })),
      );
      toast.error(err instanceof Error ? err.message : "Failed to port components.");
    } finally {
      isCommittingRef.current = false;
      setIsCommitting(false);
    }
  }, [
    canEdit,
    clearDiagnostics,
    getToken,
    permissions.canCreatePages,
    persistPageCode,
    projectId,
    queryClient,
    replaceTree,
    setDiagnosticMarker,
    updateParseError,
    updatePendingComponentNames,
    userId,
  ]);

  const commitComponentsRef = useRef(commitComponents);
  commitComponentsRef.current = commitComponents;

  const handleBeforeMount = (monaco: Monaco) => {
    monaco.languages.typescript.typescriptDefaults.setCompilerOptions(
      MONACO_COMPILER_OPTIONS,
    );
    registerPrettierFormatter(monaco);
  };

  const handleMount: OnMount = async (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;

    editor.onDidChangeModelContent((e) => contentChange(e, editor));
    editor.onDidFocusEditorWidget(() => (isEditorFocusedRef.current = true));
    editor.onDidBlurEditorWidget(() => {
      isEditorFocusedRef.current = false;
      if (
        hasParseErrorRef.current ||
        pendingComponentNamesRef.current.length > 0 ||
        isCommittingRef.current
      ) {
        return;
      }
      const pending = pendingCodeRef.current;
      if (pending && editorRef.current) {
        try {
          if (applyTimerRef.current) {
            clearTimeout(applyTimerRef.current);
            applyTimerRef.current = null;
          }
          lastAppliedCodeRef.current = pending;
          editorRef.current.setValue(pending);
          setValue(pending);
        } catch (err) {
          console.error("Failed to apply pending generated code on blur", err);
        }
        setPendingCode(null);
      }
    });

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      void commitComponentsRef.current();
    });

    loadMonacoTypes(monaco)
      .then(() => {
        updateMonacoComponentTypes(monaco, catalogRef.current);
        updateMonacoCollectionTypes(monaco, collectionSchemasRef.current);
      })
      .catch((err) => {
        console.error("Failed to load Monaco types", err);
      });

    const cached = queryClient.getQueryData<{ code?: string }>([
      "generatedCode",
      elements,
      variables,
      flows,
      preamble,
      catalogInputs,
      pageMeta,
    ]);
    if (cached?.code) {
      try {
        setValue(cached.code);
        if (editorRef.current) {
          lastAppliedCodeRef.current = cached.code;
          editorRef.current.setValue(cached.code);
        }
      } catch (err) {
        console.error("Failed to set initial generated code on mount", err);
      }
    }
  };

  useEffect(() => {
    if (monacoRef.current) {
      updateMonacoComponentTypes(monacoRef.current, catalog);
    }
  }, [catalog]);

  useEffect(() => {
    collectionSchemasRef.current = collectionSchemas;
    if (monacoRef.current) updateMonacoCollectionTypes(monacoRef.current, collectionSchemas);
  }, [collectionSchemas]);

  const sourceElements = useMemo(
    () => (activeScopedElement ? [activeScopedElement] : elements),
    [activeScopedElement, elements],
  );
  const debouncedElements = useDebouncedValue(sourceElements, 50);

  const {
    data: generated,
    isFetching,
    error,
    refetch: retryGeneration,
  } = useQuery<
    { code?: string; interactions?: string | null },
    unknown,
    { code?: string; interactions?: string | null }
  >({
    queryKey: [
      "generatedCode",
      debouncedElements,
      variables,
      flows,
      preamble,
      catalogInputs,
      pageMeta,
    ],
    queryFn: async ({ signal }: { signal?: AbortSignal }) =>
      elementService.generateCode(
        debouncedElements,
        { signal },
        { variables, flows },
        preamble,
        catalogInputs,
        pageMeta,
      ),
    refetchOnWindowFocus: false,
    retry: false,
  });

  useEffect(() => {
    if (!error) return;
    if (error instanceof Error && error.name === "AbortError") return;
    console.error("Failed to generate code from server", error);
  }, [error]);

  const cancelGeneration = (silent = true) => {
    try {
      queryClient.cancelQueries({ queryKey: ["generatedCode"] }, { silent });
    } catch (err) {
      console.debug("cancelGeneration failed", err);
    }
  };

  useEffect(() => {
    return () => {
      cancelGeneration(true);
    };
  }, [queryClient]);

  useEffect(() => {
    if (!generated) return;
    const code = generated.code ?? "";
    generatedCodeRef.current = code;
    // By content: the store hands back an equal tree, not the same array, after a port.
    const shouldForce =
      forceApplyTargetRef.current !== null &&
      !isFetching &&
      diffTrees(debouncedElements, forceApplyTargetRef.current).length === 0;
    if (
      ((hasParseErrorRef.current || pendingComponentNamesRef.current.length > 0) && !shouldForce) ||
      isCommittingRef.current
    ) {
      if (editorRef.current) {
        setPendingCode(code);
      }
      return;
    }
    if ((!isEditorFocusedRef.current || shouldForce) && editorRef.current) {
      try {
        if (shouldForce) {
          forceApplyTargetRef.current = null;
        }
        if (applyTimerRef.current) {
          clearTimeout(applyTimerRef.current);
          applyTimerRef.current = null;
        }
        // Set first: the editor reports this write as a change, which must not
        // be mistaken for typing.
        lastAppliedCodeRef.current = code;
        setValue(code);
        editorRef.current.setValue(code);
        setPendingCode(null);
        updateParseError(false);
        updatePendingComponentNames([]);
        clearDiagnostics();
      } catch (err) {
        console.error("Failed to apply generated code to editor", err);
      }
    } else if (editorRef.current) {
      // Being typed in: hold the regenerated code until the editor loses focus.
      setPendingCode(code);
    } else {
      setValue(code);
    }
  }, [generated, isFetching, debouncedElements, clearDiagnostics, updatePendingComponentNames, updateParseError, setPendingCode]);

  const syncPendingCode = useCallback((): void => {
    const next = pendingCodeRef.current ?? generatedCodeRef.current;
    if (next === undefined) return;
    if (applyTimerRef.current) {
      clearTimeout(applyTimerRef.current);
      applyTimerRef.current = null;
    }
    updateParseError(false);
    updatePendingComponentNames([]);
    clearDiagnostics();
    setPendingCode(null);
    lastAppliedCodeRef.current = next;
    setValue(next);
    if (editorRef.current) {
      try {
        editorRef.current.setValue(next);
      } catch (err) {
        console.error("Failed to sync pending generated code", err);
      }
    }
  }, [clearDiagnostics, setPendingCode, updateParseError, updatePendingComponentNames]);

  /** Reads the edited code back into the design, or marks what it couldn't read. */
  const applyCode = useCallback(async (code: string): Promise<void> => {
    const { parseCode } = await import("@/features/editor/lib/code/parseCode");
    // The page may have changed, or the code been edited again, while loading.
    if (editorRef.current && editorRef.current.getValue() !== code) return;

    const activePageId = useElementStore.getState().activePage?.pageId;
    const scopedTarget = codeScopeRef.current === "selected" ? activeScopedElementRef.current : null;
    const result = parseCode(code, scopedTarget ? [scopedTarget] : elementsRef.current, activePageId, {
      catalog: catalogRef.current,
      mode: "preview",
      autoCreateComponents: autoCreateComponentsRef.current,
      isComponentPage: pageMetaRef.current?.isComponentPage,
      componentName: pageMetaRef.current?.componentName,
    });
    if (!result.ok) {
      updateParseError(true);
      setDiagnosticMarker(result.diagnostic);
      return;
    }
    if (scopedTarget && result.elements.length !== 1) {
      updateParseError(true);
      setDiagnosticMarker({
        line: 1,
        column: 1,
        endLine: 1,
        endColumn: 2,
        message: "Keep a single root element while editing in Selected scope.",
      });
      return;
    }
    updateParseError(false);
    clearDiagnostics();
    updatePendingComponentNames(result.pendingComponentNames);
    const nextElements = scopedTarget
      ? [...replaceElementSubtree(elementsRef.current, scopedTarget.id, result.elements[0]!)]
      : result.elements;
    const nextPreamble = scopedTarget ? preambleRef.current : result.preamble;
    const nextRuntimePreamble = scopedTarget ? preambleRef.current : result.runtimePreamble;
    // Code around the JSX (imports, hooks) is kept for the page so regenerating keeps it.
    void persistPageCode(activePageId, nextPreamble, nextElements, nextRuntimePreamble);
    if (diffTrees(elementsRef.current, nextElements).length === 0) return;
    replaceTree(nextElements);
  }, [clearDiagnostics, persistPageCode, replaceTree, setDiagnosticMarker, updateParseError, updatePendingComponentNames]);

  useEffect(() => {
    if (!editorRef.current) return;
    void applyCode(editorRef.current.getValue());
  }, [applyCode, autoCreateComponents]);

  const handleValueChange = (newValue: string | undefined) => {
    const next = newValue ?? "";
    setValue(next);
    // Writes from the generator are not edits.
    if (next === lastAppliedCodeRef.current || next === generatedCodeRef.current) return;
    if (!canEdit) return;
    if (applyTimerRef.current) clearTimeout(applyTimerRef.current);
    applyTimerRef.current = setTimeout(() => {
      applyTimerRef.current = null;
      applyCode(next).catch((err) => console.error("Failed to apply code edits", err));
    }, APPLY_DELAY_MS);
  };

  useEffect(
    () => () => {
      if (applyTimerRef.current) clearTimeout(applyTimerRef.current);
    },
    [],
  );

  return {
    value,
    setValue,
    editorRef,
    handleBeforeMount,
    monaco,
    handleMount,
    handleValueChange,
    cancelGeneration,
    isFetching,
    generationError: error instanceof Error && error.name !== "AbortError" ? error.message : error ? String(error) : null,
    retryGeneration: () => {
      void retryGeneration();
    },
    generated,
    canEdit,
    canEditProject: permissions.canEditProject,
    autoCreateComponents,
    isUpdatingAutoCreate,
    toggleAutoCreateComponents,
    pendingComponentNames,
    hasParseError,
    hasPendingCanvasUpdate,
    syncPendingCode,
    codeScope,
    setCodeScope,
    scopedElementName: activeScopedElement?.name || activeScopedElement?.type || null,
    hasSelectedElement: Boolean(liveSelectedSubtree),
    commitComponents,
    isCommitting,
  };
}
