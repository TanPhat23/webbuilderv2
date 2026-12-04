import type React from "react";
import { useCallback, useEffect, useRef } from "react";
import { useCanvasViewportStore } from "@/features/editor/store/canvas-viewport-store";
import { useSelectionStore } from "@/features/editor/store/selection-store";
import { isTypingTarget } from "@/features/editor/components/layout/isTypingTarget";

interface ScreenPoint {
  readonly screenX: number;
  readonly screenY: number;
}

function isScreenPointEvent(event: Event): event is Event & ScreenPoint {
  return "screenX" in event && "screenY" in event;
}

const ACTIVATABLE_SELECTOR =
  "button, a[href], summary, select, [role='button'], [role='menuitem'], [role='checkbox'], [role='switch'], [role='tab'], [role='option'], [role='radio'], [role='link']";

/** True for controls that use Space to activate (buttons, menu items, ...). */
function isActivatableTarget(target: EventTarget | null): boolean {
  if (target === null || typeof target !== "object") return false;
  if (!("closest" in target) || typeof target.closest !== "function") return false;
  return (target as Element).closest(ACTIVATABLE_SELECTOR) !== null;
}

function isSpaceKey(event: KeyboardEvent): boolean {
  return event.code === "Space" || event.key === " ";
}

/**
 * Space+drag panning of the canvas viewport. Returns the press handler: while
 * Space is held it starts a pan, claims the press and returns true.
 */
export function useSpaceDragPan(
  siteRoot: HTMLElement | null,
  stageEl: HTMLElement | null,
): (event: React.PointerEvent) => boolean {
  const iframeWin = siteRoot?.ownerDocument.defaultView ?? null;
  const spaceHeldRef = useRef(false);
  const pointerOverCanvasRef = useRef(false);
  const stopPanRef = useRef<(() => void) | null>(null);

  const startPan = useCallback(
    (origin: ScreenPoint): void => {
      stopPanRef.current?.();
      let lastX = origin.screenX;
      let lastY = origin.screenY;
      const wins = new Set<Window>([window]);
      if (iframeWin) wins.add(iframeWin);

      const onMove = (event: Event): void => {
        if (!isScreenPointEvent(event)) return;
        useCanvasViewportStore
          .getState()
          .panBy(event.screenX - lastX, event.screenY - lastY);
        lastX = event.screenX;
        lastY = event.screenY;
      };
      const stop = (): void => {
        for (const win of wins) {
          win.removeEventListener("pointermove", onMove, true);
          win.removeEventListener("pointerup", stop, true);
          win.removeEventListener("pointercancel", stop, true);
          win.removeEventListener("blur", stop);
        }
        if (stopPanRef.current === stop) stopPanRef.current = null;
      };
      for (const win of wins) {
        win.addEventListener("pointermove", onMove, true);
        win.addEventListener("pointerup", stop, true);
        win.addEventListener("pointercancel", stop, true);
        win.addEventListener("blur", stop);
      }
      stopPanRef.current = stop;
    },
    [iframeWin],
  );

  useEffect(() => () => stopPanRef.current?.(), []);

  useEffect(() => {
    const docs = new Set<Document>([document]);
    if (siteRoot) docs.add(siteRoot.ownerDocument);

    const onKeyDown = (event: KeyboardEvent): void => {
      if (!isSpaceKey(event)) return;
      // Space only pans while the pointer is over the canvas, and never takes
      // the key from typing or from activatable chrome (buttons, menu items).
      if (
        !pointerOverCanvasRef.current ||
        isTypingTarget(event.target) ||
        isActivatableTarget(event.target) ||
        useSelectionStore.getState().editingElementId !== undefined
      ) {
        return;
      }
      spaceHeldRef.current = true;
      event.preventDefault();
    };
    const onEnter = (): void => {
      pointerOverCanvasRef.current = true;
    };
    const onLeave = (): void => {
      pointerOverCanvasRef.current = false;
    };
    const onKeyUp = (event: KeyboardEvent): void => {
      if (isSpaceKey(event)) spaceHeldRef.current = false;
    };
    const onBlur = (): void => {
      spaceHeldRef.current = false;
    };

    for (const doc of docs) {
      doc.addEventListener("keydown", onKeyDown, true);
      doc.addEventListener("keyup", onKeyUp, true);
      doc.defaultView?.addEventListener("blur", onBlur);
    }
    // The iframe document is not inside the stage in DOM terms, so its root
    // element reports hover separately.
    const hoverTargets: EventTarget[] = [];
    if (stageEl) hoverTargets.push(stageEl);
    if (siteRoot) hoverTargets.push(siteRoot.ownerDocument.documentElement);
    for (const target of hoverTargets) {
      target.addEventListener("pointerenter", onEnter);
      target.addEventListener("pointerleave", onLeave);
    }
    return () => {
      spaceHeldRef.current = false;
      pointerOverCanvasRef.current = false;
      for (const target of hoverTargets) {
        target.removeEventListener("pointerenter", onEnter);
        target.removeEventListener("pointerleave", onLeave);
      }
      for (const doc of docs) {
        doc.removeEventListener("keydown", onKeyDown, true);
        doc.removeEventListener("keyup", onKeyUp, true);
        doc.defaultView?.removeEventListener("blur", onBlur);
      }
    };
  }, [siteRoot, stageEl]);

  return (event: React.PointerEvent): boolean => {
    if (!spaceHeldRef.current) return false;
    event.preventDefault();
    startPan(event);
    return true;
  };
}
