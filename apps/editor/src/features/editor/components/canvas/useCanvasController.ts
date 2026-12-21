import type React from "react";
import { useCallback } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { elementUtils } from "@webbuilder/site-runtime/elements/lib/elementhelper";
import {
  computeEffectiveZoom,
  useCanvasViewportStore,
} from "@/features/editor/store/canvas-viewport-store";
import { useEditorChromeStore } from "@/features/editor/store/editor-chrome-store";
import { useElementStore } from "@/features/editor/store/element-store";
import { useSelectionStore } from "@/features/editor/store/selection-store";
import { showErrorToast } from "@/utils/errors/errorToast";
import { useTranslation } from "@/features/i18n";
import {
  describeDataBinding,
} from "@/features/editor/components/elements/shared/canvasCodeBindings";
import type { CanvasDropResolution, ManipulationSession } from "./canvasTypes";
import {
  findElement,
  findElementNodeFromTarget,
  isTypingInCanvas,
  setCanvasSelection,
} from "./canvasDom";
import { requestCaretAtPoint } from "@/features/editor/components/elements/shared/caretRequest";
import { useCanvasPickMode } from "./useCanvasPickMode";
import {
  clientToIframeClient,
  isEditableOrBlockedTarget,
  readGeometry,
  useCanvasManipulation,
  type ClientPoint,
  type UseCanvasManipulationResult,
} from "./useCanvasManipulation";
import { useCanvasWheelZoom } from "./useCanvasWheelZoom";
import { useDragAutoScroll } from "./useDragAutoScroll";
import { useSidebarDrop } from "./useSidebarDrop";
import { useSpaceDragPan } from "./useSpaceDragPan";

export interface UseCanvasControllerOptions {
  /** The site root (`#wb-site-root`) rendered inside the preview iframe. */
  readonly siteRoot: HTMLElement | null;
  /** Canvas stage that hosts the scaled iframe. */
  readonly stageEl: HTMLElement | null;
  readonly iframeRef: React.RefObject<HTMLIFrameElement | null>;
  readonly canEdit: boolean;
  readonly canCreate: boolean;
  readonly isCodeMode?: boolean;
  readonly queryClient: QueryClient;
  readonly projectId: string | null;
  readonly pageId?: string | null;
  readonly userId: string | null;
}

/** Handlers to spread onto the element wrapping the site root. */
export interface CanvasSiteHandlers {
  readonly onMouseDownCapture: (event: React.MouseEvent) => void;
  readonly onMouseUpCapture: (event: React.MouseEvent) => void;
  readonly onContextMenuCapture: (event: React.MouseEvent) => void;
  readonly onClickCapture: (event: React.MouseEvent) => void;
  readonly onDoubleClickCapture: (event: React.MouseEvent) => void;
  readonly onPointerDown: (event: React.PointerEvent) => void;
  readonly onMouseOver: (event: React.MouseEvent) => void;
  readonly onMouseLeave: () => void;
  readonly onDoubleClick: (event: React.MouseEvent) => void;
  readonly onContextMenu: (event: React.MouseEvent) => void;
  readonly onDragEnter: (event: React.DragEvent) => void;
  readonly onDragOver: (event: React.DragEvent) => void;
  readonly onDragLeave: (event: React.DragEvent) => void;
  readonly onDrop: (event: React.DragEvent) => void;
  readonly onDragEnd: () => void;
}

/** Handlers to spread onto the stage backdrop around the iframe. */
export interface CanvasStageHandlers {
  readonly onPointerDown: (event: React.PointerEvent) => void;
}

export interface CanvasController {
  readonly picking: boolean;
  readonly session: ManipulationSession;
  /** Sidebar drag-and-drop target: the root, a relative slot, or nothing. */
  readonly drop: CanvasDropResolution;
  readonly startResize: UseCanvasManipulationResult["startResize"];
  readonly startSpacing: UseCanvasManipulationResult["startSpacing"];
  readonly cancel: () => void;
  readonly siteHandlers: CanvasSiteHandlers;
  readonly stageHandlers: CanvasStageHandlers;
}

/**
 * The one controller for the editor canvas: click select, Alt+click parent
 * select, backdrop deselect, double-click inline text edit, pick mode,
 * Ctrl/Cmd+wheel zoom, Space+drag pan, resize/spacing/move manipulation, and
 * the sidebar HTML5 drop, all against one drop hit-tester.
 */
export function useCanvasController({
  siteRoot,
  stageEl,
  iframeRef,
  canEdit,
  canCreate,
  isCodeMode = false,
  queryClient,
  projectId,
  pageId: contextPageId = null,
  userId,
}: UseCanvasControllerOptions): CanvasController {
  const { t } = useTranslation();
  const getZoom = useCallback(
    (): number => computeEffectiveZoom(useCanvasViewportStore.getState()),
    [],
  );

  const pick = useCanvasPickMode(siteRoot);
  const manipulation = useCanvasManipulation({
    root: siteRoot,
    canEdit,
    picking: pick.picking,
    getZoom,
    stageEl,
    iframeRef,
  });
  const { session, handleCanvasPointerDown, refreshMove } = manipulation;

  const iframeWin = siteRoot?.ownerDocument.defaultView ?? null;
  const geometry = useCallback(
    () => readGeometry(iframeWin ?? window, iframeRef, getZoom),
    [iframeWin, iframeRef, getZoom],
  );

  const startPanIfSpaceHeld = useSpaceDragPan(siteRoot, stageEl);
  useCanvasWheelZoom(siteRoot, stageEl, iframeRef);

  const parentPointerY = useCallback(
    (point: ClientPoint): number => {
      const geo = geometry();
      const iframeRealm =
        geo.iframeWin !== null && geo.iframeWin !== window && point.view === geo.iframeWin;
      if (!iframeRealm) return point.clientY;
      const frameTop = geo.frameEl?.getBoundingClientRect().top ?? 0;
      return frameTop + point.clientY * geo.zoom;
    },
    [geometry],
  );

  const sidebar = useSidebarDrop({
    siteRoot,
    canCreate,
    geometry,
    parentPointerY,
    queryClient,
    projectId,
    contextPageId,
    userId,
  });
  useDragAutoScroll({
    iframeRef,
    iframeWin,
    parentPointerY,
    isMoving: session.kind === "moving",
    refreshMove,
    sidebar,
  });

  // ---- Pointer, hover, selection ---------------------------------------
  const onPointerDown = (event: React.PointerEvent): void => {
    if (event.button !== 0) return;
    if (startPanIfSpaceHeld(event)) return;
    if (pick.picking || !canEdit || isEditableOrBlockedTarget(event.target)) return;
    if (!findElementNodeFromTarget(siteRoot, event.target)) {
      // Backdrop: clicking empty canvas clears the selection.
      setCanvasSelection({ selectedElementId: undefined });
      return;
    }
    handleCanvasPointerDown(event);
  };

  const onStagePointerDown = (event: React.PointerEvent): void => {
    if (event.button !== 0) return;
    if (startPanIfSpaceHeld(event)) return;
    if (canEdit && event.target === event.currentTarget) {
      setCanvasSelection({ selectedElementId: undefined });
    }
  };

  // A press that pick mode swallows (the second press of the double click that
  // completed a pick) must not select the element when it is released.
  const onMouseDownCapture = (event: React.MouseEvent): void => {
    pick.blockPickPointer(event);
    if (event.isPropagationStopped()) manipulation.cancel();
  };

  const onMouseOver = (event: React.MouseEvent): void => {
    if (session.kind !== "idle" || isTypingInCanvas(siteRoot)) return;
    const id = findElementNodeFromTarget(siteRoot, event.target)?.dataset.elementId;
    if (useSelectionStore.getState().hoveredElementId !== id) {
      setCanvasSelection({ hoveredElementId: id });
    }
  };

  const onMouseLeave = (): void => {
    if (session.kind !== "idle" || isTypingInCanvas(siteRoot)) return;
    setCanvasSelection({ hoveredElementId: undefined });
  };

  const onDoubleClick = (event: React.MouseEvent): void => {
    const targetNode = findElementNodeFromTarget(siteRoot, event.target);
    const id = targetNode?.dataset.elementId;
    if (!id || !targetNode) return;
    // Inside the element instance being edited, double click selects a word natively.
    const selectionState = useSelectionStore.getState();
    if (
      selectionState.editingElementId === id &&
      (selectionState.editingElementNode === null ||
        selectionState.editingElementNode === targetNode)
    ) {
      return;
    }
    event.preventDefault();
    if (!canEdit) {
      showErrorToast(
        isCodeMode
          ? t("editor.canvas.cannotEditInCodeMode")
          : t("editor.canvas.cannotEditReadOnly"),
      );
      return;
    }
    const element = findElement(id);
    if (element !== undefined) {
      const binding = describeDataBinding(useElementStore.getState().elements, element);
      if (binding.isDynamicText) {
        useEditorChromeStore.getState().openInspectorTab("settings");
        toast.info(
          binding.isInsideRepeat
            ? t("editor.canvas.openedSettingsCard")
            : t("editor.canvas.openedSettingsDynamic"),
          {
            id: "dynamic-text-edit-hint",
            description: binding.isInsideRepeat
              ? t("editor.canvas.editItemValuesHint", { source: binding.sourceLabel ?? "CMS/Data" })
              : t("editor.canvas.editSourceDataHint"),
            duration: 4000,
          },
        );
        setCanvasSelection({
          selectedElementId: id,
          selectedElementNode: targetNode,
          editingElementId: undefined,
          editingElementNode: null,
        });
        return;
      }
    }
    const editable = element !== undefined && elementUtils.isEditableElement(element);
    if (editable) {
      const point = clientToIframeClient(
        { clientX: event.clientX, clientY: event.clientY, view: event.view },
        geometry(),
      );
      requestCaretAtPoint(id, point);
    }
    setCanvasSelection({
      selectedElementId: id,
      selectedElementNode: targetNode,
      editingElementId: editable ? id : undefined,
      editingElementNode: editable ? targetNode : null,
    });
  };

  const onContextMenu = (event: React.MouseEvent): void => {
    // On macOS Ctrl+click is pointerdown, contextmenu, pointerup: the menu
    // owns the gesture, so the pending press must not select on release.
    manipulation.cancel();
    const shared = (event.target as Element | null)?.closest<HTMLElement>(
      "[data-shared-section-id]",
    );
    const targetNode = findElementNodeFromTarget(siteRoot, event.target);
    const id = shared?.dataset.sharedSectionId ?? targetNode?.dataset.elementId;
    if (!id) {
      event.preventDefault();
      return;
    }
    setCanvasSelection({
      selectedElementId: id,
      selectedElementNode: shared ? null : targetNode,
    });
  };

  return {
    picking: pick.picking,
    session,
    drop: sidebar.drop,
    startResize: manipulation.startResize,
    startSpacing: manipulation.startSpacing,
    cancel: manipulation.cancel,
    siteHandlers: {
      onMouseDownCapture,
      onMouseUpCapture: pick.blockPickPointer,
      onContextMenuCapture: pick.blockPickPointer,
      onClickCapture: pick.handleClickCapture,
      onDoubleClickCapture: pick.handleDoubleClickCapture,
      onPointerDown,
      onMouseOver,
      onMouseLeave,
      onDoubleClick,
      onContextMenu,
      ...sidebar.handlers,
    },
    stageHandlers: { onPointerDown: onStagePointerDown },
  };
}
