import type React from "react";
import { useEffect } from "react";
import {
  computeEffectiveZoom,
  useCanvasViewportStore,
} from "@/features/editor/store/canvas-viewport-store";
import { wheelPointToStage } from "./rectTracker";

interface ScrollZoomState {
  pendingScrollTop: number | null;
  lastZoom: number | null;
  rafId: number | null;
}

/**
 * Computes the actually rendered CSS scale of the preview iframe so rapid
 * wheel ticks fired before React commits a new transform stay aligned with the
 * browser's hit-test coordinates.
 */
function renderedIframeZoom(
  frameEl: HTMLIFrameElement,
  frameRect: DOMRect,
  fallbackZoom: number,
): number {
  if (frameEl.offsetWidth > 0 && frameRect.width > 0) {
    return frameRect.width / frameEl.offsetWidth;
  }
  return fallbackZoom;
}

function getIframeScroller(siteRoot: HTMLElement | null): Element | null {
  if (!siteRoot) return null;
  const doc = siteRoot.ownerDocument;
  return doc.scrollingElement ?? doc.documentElement;
}

/** Zooms by the wheel delta, holding the point under the pointer still when it can be located. */
function zoomAtPointer(
  event: WheelEvent,
  stageEl: HTMLElement | null,
  frameEl: HTMLIFrameElement | null,
  siteRoot: HTMLElement | null,
  scrollState: ScrollZoomState,
): void {
  const store = useCanvasViewportStore.getState();
  if (!stageEl || !frameEl) {
    store.zoomByWheel(event.deltaY);
    return;
  }
  const prevZoom = computeEffectiveZoom(store);
  const stageRect = stageEl.getBoundingClientRect();
  const frameRect = frameEl.getBoundingClientRect();
  const target = event.target;
  const inIframe =
    target !== null &&
    typeof target === "object" &&
    "ownerDocument" in target &&
    target.ownerDocument !== stageEl.ownerDocument;
  const domZoom = inIframe
    ? renderedIframeZoom(frameEl, frameRect, prevZoom)
    : prevZoom;
  const anchor = wheelPointToStage(event, inIframe ? "iframe" : "parent", {
    stageRect,
    frameRect,
    zoom: domZoom,
  });

  store.zoomByWheel(event.deltaY, anchor);

  if (!inIframe) return;
  const nextZoom = computeEffectiveZoom(useCanvasViewportStore.getState());
  if (nextZoom === prevZoom || prevZoom <= 0 || nextZoom <= 0) return;

  const scroller = getIframeScroller(siteRoot);
  if (!scroller) return;

  // Keep the hovered document Y offset anchored by adjusting iframe scrollTop
  // instead of shifting the viewport box off-screen via panY.
  const screenYInFrame = event.clientY * domZoom;
  const baseScrollTop =
    scrollState.pendingScrollTop !== null && scrollState.lastZoom === prevZoom
      ? scrollState.pendingScrollTop
      : scroller.scrollTop;
  const nextScrollTop = Math.max(
    0,
    baseScrollTop + screenYInFrame * (1 / prevZoom - 1 / nextZoom),
  );
  scrollState.pendingScrollTop = nextScrollTop;
  scrollState.lastZoom = nextZoom;
  scroller.scrollTop = nextScrollTop;

  // Re-apply once after React commits the resized iframe height so zooming in
  // isn't prematurely clamped to the old scroll range.
  const win = scroller.ownerDocument.defaultView;
  if (win) {
    if (scrollState.rafId === null) {
      scrollState.rafId = win.requestAnimationFrame(() => {
        scrollState.rafId = null;
        const targetScroll = scrollState.pendingScrollTop;
        scrollState.pendingScrollTop = null;
        scrollState.lastZoom = null;
        if (targetScroll !== null) {
          scroller.scrollTop = targetScroll;
        }
      });
    }
  } else {
    scrollState.pendingScrollTop = null;
    scrollState.lastZoom = null;
  }
}

/** Ctrl/Cmd+wheel zoom over the stage and inside the preview document. */
export function useCanvasWheelZoom(
  siteRoot: HTMLElement | null,
  stageEl: HTMLElement | null,
  iframeRef: React.RefObject<HTMLIFrameElement | null>,
): void {
  useEffect(() => {
    const scrollState: ScrollZoomState = {
      pendingScrollTop: null,
      lastZoom: null,
      rafId: null,
    };
    const onWheel = (event: Event): void => {
      const wheel = event as WheelEvent;
      if (!wheel.ctrlKey && !wheel.metaKey) return;
      wheel.preventDefault();
      zoomAtPointer(wheel, stageEl, iframeRef.current, siteRoot, scrollState);
    };

    const targets: EventTarget[] = [];
    if (stageEl) targets.push(stageEl);
    if (siteRoot) targets.push(siteRoot.ownerDocument);
    for (const target of targets) {
      target.addEventListener("wheel", onWheel, { passive: false });
    }
    return () => {
      if (scrollState.rafId !== null) {
        siteRoot?.ownerDocument.defaultView?.cancelAnimationFrame(scrollState.rafId);
      }
      for (const target of targets) target.removeEventListener("wheel", onWheel);
    };
  }, [siteRoot, stageEl, iframeRef]);
}
