import type React from "react";
import { useCallback, useRef, useState } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { resolveInsertedElement } from "@/features/editor/lib/dropElement";
import { useElementStore } from "@/features/editor/store/element-store";
import {
  clearActiveDragPayload,
  readDropPayload,
  type DropPayload,
} from "@/features/editor/utils/element/dragPayload";
import { showErrorToast, PERMISSION_ERRORS } from "@/utils/errors/errorToast";
import type { CanvasDropResolution } from "./canvasTypes";
import {
  findElement,
  hasElementDragPayload,
  isSameDropIndicator,
  setCanvasSelection,
} from "./canvasDom";
import { resolveCanvasDropTarget } from "./canvasHitTest";
import { useFrameThrottledValue } from "./useFrameThrottledValue";
import {
  clientToIframeClient,
  readGeometry,
  type ClientPoint,
} from "./useCanvasManipulation";

interface InsertContext {
  readonly queryClient: QueryClient;
  readonly projectId: string | null;
  /** Page to insert into when neither the drop anchor nor the store names one. */
  readonly contextPageId: string | null;
  readonly userId: string | null;
}

export interface UseSidebarDropOptions extends InsertContext {
  readonly siteRoot: HTMLElement | null;
  readonly canCreate: boolean;
  readonly geometry: () => ReturnType<typeof readGeometry>;
  readonly parentPointerY: (point: ClientPoint) => number;
}

export interface SidebarDrop {
  readonly drop: CanvasDropResolution;
  /** Parent-window Y of the drag, for edge auto-scroll; null when no drag is over the site. */
  readonly pointerY: number | null;
  /** Resolves the target again for a pointer that stayed put while the page scrolled. */
  readonly refresh: () => void;
  readonly handlers: {
    readonly onDragEnter: (event: React.DragEvent) => void;
    readonly onDragOver: (event: React.DragEvent) => void;
    readonly onDragLeave: (event: React.DragEvent) => void;
    readonly onDrop: (event: React.DragEvent) => void;
    readonly onDragEnd: () => void;
  };
}

function isSameDrop(a: CanvasDropResolution, b: CanvasDropResolution): boolean {
  if (a === b) return true;
  if (a === null || b === null || a.kind !== b.kind) return false;
  if (a.kind === "root" || b.kind === "root") return true;
  return isSameDropIndicator(a.indicator, b.indicator);
}

/** Creates the element a sidebar payload describes, places it at the target and selects it. */
function insertDroppedElement(
  payload: Exclude<DropPayload, { kind: "move" }>,
  target: NonNullable<CanvasDropResolution>,
  { queryClient, projectId, contextPageId, userId }: InsertContext,
): void {
  const store = useElementStore.getState();
  const anchorId = target.kind === "relative" ? target.indicator.targetId : undefined;
  const pageId =
    (anchorId ? findElement(anchorId)?.pageId : undefined) ||
    store.activePage?.pageId ||
    contextPageId ||
    "";
  const newElement = resolveInsertedElement(payload, pageId, queryClient, projectId, userId);
  if (!newElement) return;
  if (target.kind === "relative") {
    store.insertElementRelative(
      newElement,
      target.indicator.targetId,
      target.indicator.position,
    );
  } else {
    store.addElement(newElement);
  }
  if (payload.kind !== "template" && findElement(newElement.id)) {
    setCanvasSelection({ selectedElementId: newElement.id });
  }
}

/** HTML5 drag-and-drop from the sidebar onto the canvas. */
export function useSidebarDrop({
  siteRoot,
  canCreate,
  geometry,
  parentPointerY,
  queryClient,
  projectId,
  contextPageId,
  userId,
}: UseSidebarDropOptions): SidebarDrop {
  const [drop, setDrop] = useState<CanvasDropResolution>(null);
  const dropRef = useRef<CanvasDropResolution>(null);
  const [pointerY, setPointerY] = useFrameThrottledValue();
  const lastPointRef = useRef<ClientPoint | null>(null);

  const updateDrop = useCallback((next: CanvasDropResolution): void => {
    if (isSameDrop(dropRef.current, next)) return;
    dropRef.current = next;
    setDrop(next);
  }, []);

  const clearTracking = useCallback((): void => {
    lastPointRef.current = null;
    setPointerY(null);
    updateDrop(null);
  }, [updateDrop, setPointerY]);

  const endDrag = useCallback((): void => {
    clearActiveDragPayload();
    clearTracking();
  }, [clearTracking]);

  const resolveDropAt = useCallback(
    (point: ClientPoint): CanvasDropResolution => {
      if (!siteRoot || !canCreate) return null;
      const iframePoint = clientToIframeClient(point, geometry());
      const { elements, isComponentPage } = useElementStore.getState();
      return resolveCanvasDropTarget({
        siteRoot,
        doc: siteRoot.ownerDocument,
        iframeClientX: iframePoint.x,
        iframeClientY: iframePoint.y,
        elements,
        canCreate,
        isComponentPage,
      });
    },
    [siteRoot, canCreate, geometry],
  );

  const refresh = useCallback((): void => {
    const point = lastPointRef.current;
    if (point) updateDrop(resolveDropAt(point));
  }, [resolveDropAt, updateDrop]);

  const onDragOver = (event: React.DragEvent): void => {
    if (!siteRoot || !hasElementDragPayload(event.dataTransfer)) {
      updateDrop(null);
      return;
    }
    if (!canCreate) return;
    const point: ClientPoint = {
      clientX: event.clientX,
      clientY: event.clientY,
      view: event.view,
    };
    lastPointRef.current = point;
    setPointerY(parentPointerY(point));
    const resolution = resolveDropAt(point);
    if (resolution === null) {
      updateDrop(null);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "copy";
    updateDrop(resolution);
  };

  const onDragLeave = (event: React.DragEvent): void => {
    if (!siteRoot?.contains(event.relatedTarget as Node | null)) clearTracking();
  };

  const onDrop = (event: React.DragEvent): void => {
    const target =
      dropRef.current ??
      (hasElementDragPayload(event.dataTransfer)
        ? resolveDropAt({ clientX: event.clientX, clientY: event.clientY, view: event.view })
        : null);
    if (!target) {
      endDrag();
      return;
    }
    event.preventDefault();
    event.stopPropagation();

    try {
      const payload = readDropPayload(event.dataTransfer);
      if (!payload || payload.kind === "move") return;
      if (!canCreate) {
        showErrorToast(PERMISSION_ERRORS.cannotAdd);
        return;
      }
      insertDroppedElement(payload, target, { queryClient, projectId, contextPageId, userId });
    } catch (error) {
      console.warn("Failed to handle canvas drop", error);
    } finally {
      endDrag();
    }
  };

  return {
    drop,
    pointerY,
    refresh,
    handlers: { onDragEnter: onDragOver, onDragOver, onDragLeave, onDrop, onDragEnd: endDrag },
  };
}
