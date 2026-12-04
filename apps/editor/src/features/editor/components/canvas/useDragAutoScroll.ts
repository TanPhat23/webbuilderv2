import type React from "react";
import { useCallback, useEffect } from "react";
import type { ClientPoint } from "./useCanvasManipulation";
import { useAutoScroll } from "./useAutoScroll";
import { useFrameThrottledValue } from "./useFrameThrottledValue";
import type { SidebarDrop } from "./useSidebarDrop";

export interface UseDragAutoScrollOptions {
  readonly iframeRef: React.RefObject<HTMLIFrameElement | null>;
  readonly iframeWin: Window | null;
  readonly parentPointerY: (point: ClientPoint) => number;
  /** True while an element is being moved on the canvas. */
  readonly isMoving: boolean;
  readonly refreshMove: () => void;
  readonly sidebar: Pick<SidebarDrop, "pointerY" | "refresh">;
}

/** Edge auto-scroll for whichever drag is running: an element move or a sidebar drag. */
export function useDragAutoScroll({
  iframeRef,
  iframeWin,
  parentPointerY,
  isMoving,
  refreshMove,
  sidebar,
}: UseDragAutoScrollOptions): void {
  const [movingPointerY, setMovingPointerY] = useFrameThrottledValue();

  useEffect(() => {
    if (!isMoving) return;
    const wins = new Set<Window>([window]);
    if (iframeWin) wins.add(iframeWin);
    const onMove = (event: Event): void => {
      if (!("clientY" in event) || !("clientX" in event)) return;
      const point = event as Event & ClientPoint;
      setMovingPointerY(
        parentPointerY({
          clientX: point.clientX,
          clientY: point.clientY,
          view: "view" in event ? event.view : undefined,
        }),
      );
    };
    for (const win of wins) win.addEventListener("pointermove", onMove, true);
    return () => {
      for (const win of wins) win.removeEventListener("pointermove", onMove, true);
      setMovingPointerY(null);
    };
  }, [isMoving, iframeWin, parentPointerY, setMovingPointerY]);

  const refreshSidebarDrop = sidebar.refresh;
  const refreshAfterScroll = useCallback((): void => {
    if (isMoving) refreshMove();
    else refreshSidebarDrop();
  }, [isMoving, refreshMove, refreshSidebarDrop]);

  useAutoScroll(iframeRef, isMoving ? movingPointerY : sidebar.pointerY, refreshAfterScroll);
}
