import type React from "react";
import { useEffect } from "react";
import {
  computeEffectiveZoom,
  useCanvasViewportStore,
} from "@/features/editor/store/canvas-viewport-store";
import { wheelPointToStage } from "./rectTracker";

/** Zooms by the wheel delta, holding the point under the pointer still when it can be located. */
function zoomAtPointer(
  event: WheelEvent,
  stageEl: HTMLElement | null,
  frameEl: HTMLIFrameElement | null,
): void {
  if (!stageEl || !frameEl) {
    useCanvasViewportStore.getState().zoomByWheel(event.deltaY);
    return;
  }
  const target = event.target;
  const inIframe =
    target !== null &&
    typeof target === "object" &&
    "ownerDocument" in target &&
    target.ownerDocument !== stageEl.ownerDocument;
  const anchor = wheelPointToStage(event, inIframe ? "iframe" : "parent", {
    stageRect: stageEl.getBoundingClientRect(),
    frameRect: frameEl.getBoundingClientRect(),
    zoom: computeEffectiveZoom(useCanvasViewportStore.getState()),
  });
  useCanvasViewportStore.getState().zoomByWheel(event.deltaY, anchor);
}

/** Ctrl/Cmd+wheel zoom over the stage and inside the preview document. */
export function useCanvasWheelZoom(
  siteRoot: HTMLElement | null,
  stageEl: HTMLElement | null,
  iframeRef: React.RefObject<HTMLIFrameElement | null>,
): void {
  useEffect(() => {
    const onWheel = (event: Event): void => {
      const wheel = event as WheelEvent;
      if (!wheel.ctrlKey && !wheel.metaKey) return;
      wheel.preventDefault();
      zoomAtPointer(wheel, stageEl, iframeRef.current);
    };

    const targets: EventTarget[] = [];
    if (stageEl) targets.push(stageEl);
    if (siteRoot) targets.push(siteRoot.ownerDocument);
    for (const target of targets) {
      target.addEventListener("wheel", onWheel, { passive: false });
    }
    return () => {
      for (const target of targets) target.removeEventListener("wheel", onWheel);
    };
  }, [siteRoot, stageEl, iframeRef]);
}
