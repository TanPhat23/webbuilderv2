import { useEffect, useState } from "react";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import type {
  CommentAuthor,
  CommentThread,
  DraftPinAnchor,
} from "@/features/comments/interfaces/elementcomment.interface";
import {
  computeElementAnchor,
  computePageAnchor,
  isThreadOrphaned,
  projectThreadPinPosition,
} from "@/features/comments/utils/spatial";
import {
  parentClientToIframeClient,
  projectIframeRectToStage,
  type StageProjectionParams,
} from "@/features/editor/components/canvas/rectTracker";

function readProjection(
  stageEl: HTMLElement,
  iframeEl: HTMLIFrameElement,
  zoom: number,
): StageProjectionParams {
  return {
    stageRect: stageEl.getBoundingClientRect(),
    frameRect: iframeEl.getBoundingClientRect(),
    zoom,
  };
}

export interface StagePinPosition {
  readonly x: number;
  readonly y: number;
  readonly frameX: number;
  readonly frameY: number;
  readonly orphaned: boolean;
}

export function formatAuthorName(
  author: CommentAuthor | undefined,
  fallbackId: string,
): string {
  if (!author) return fallbackId || "Collaborator";
  const full = [author.firstName, author.lastName]
    .filter((v): v is string => Boolean(v && v.trim()))
    .join(" ")
    .trim();
  if (full) return full;
  if (author.email?.trim()) return author.email.trim();
  return author.id || fallbackId || "Collaborator";
}

export function formatAuthorInitials(
  author: CommentAuthor | undefined,
  fallbackId: string,
): string {
  const name = formatAuthorName(author, fallbackId);
  const parts = name.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || "?";
}

export function formatRelativeTime(value: string): string {
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return "just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(ms).toLocaleDateString();
}

export function getIframeScroll(iframeEl: HTMLIFrameElement): {
  readonly scrollX: number;
  readonly scrollY: number;
} {
  const win = iframeEl.contentWindow;
  if (!win) return { scrollX: 0, scrollY: 0 };
  return {
    scrollX: Number.isFinite(win.scrollX) ? win.scrollX : 0,
    scrollY: Number.isFinite(win.scrollY) ? win.scrollY : 0,
  };
}

export function resolveElementLabel(
  element: EditorElement | undefined,
  node: HTMLElement | null,
): string | undefined {
  if (element?.name?.trim()) return element.name.trim();
  if (element?.type) return element.type;
  const tag = node?.dataset.elementType;
  return tag?.trim() || undefined;
}

export function computeAnchorFromStageClientPoint(params: {
  readonly clientX: number;
  readonly clientY: number;
  readonly iframeEl: HTMLIFrameElement;
  readonly siteRoot: HTMLElement;
  readonly pageId: string;
  readonly zoom: number;
  readonly frameWidth: number;
  readonly elementMap: ReadonlyMap<string, EditorElement>;
}): DraftPinAnchor {
  const { iframeEl, siteRoot, pageId, zoom, frameWidth, elementMap } = params;
  const frameRect = iframeEl.getBoundingClientRect();
  const inFrame = parentClientToIframeClient(
    params.clientX,
    params.clientY,
    frameRect,
    zoom,
  );
  const { scrollX, scrollY } = getIframeScroll(iframeEl);
  const doc = siteRoot.ownerDocument;
  const hit = doc.elementFromPoint(inFrame.x, inFrame.y);
  const matchedNode =
    hit instanceof HTMLElement || hit instanceof SVGElement
      ? hit.closest<HTMLElement>("[data-element-id]")
      : null;
  const targetId = matchedNode?.dataset.elementId?.trim();

  if (matchedNode && targetId && matchedNode !== siteRoot) {
    const elRect = matchedNode.getBoundingClientRect();
    const element = elementMap.get(targetId);
    const elementAnchor = computeElementAnchor({
      clickFrameX: inFrame.x,
      clickFrameY: inFrame.y,
      frameWidth,
      elementId: targetId,
      elementLabel: resolveElementLabel(element, matchedNode),
      elementRect: {
        left: elRect.left,
        top: elRect.top,
        width: elRect.width,
        height: elRect.height,
      },
      pageId,
    });
    return {
      ...elementAnchor,
      x: Math.max(0, inFrame.x + scrollX),
      y: Math.max(0, inFrame.y + scrollY),
    };
  }

  return computePageAnchor({
    clickFrameX: Math.max(0, inFrame.x + scrollX),
    clickFrameY: Math.max(0, inFrame.y + scrollY),
    frameWidth,
    pageId,
  });
}

export function projectDocumentPointToStage(params: {
  readonly docX: number;
  readonly docY: number;
  readonly stageEl: HTMLElement;
  readonly iframeEl: HTMLIFrameElement;
  readonly zoom: number;
}): { readonly x: number; readonly y: number } {
  const { scrollX, scrollY } = getIframeScroll(params.iframeEl);
  const proj = readProjection(params.stageEl, params.iframeEl, params.zoom);
  const stageRect = projectIframeRectToStage(
    {
      left: params.docX - scrollX,
      top: params.docY - scrollY,
      width: 0,
      height: 0,
    },
    proj,
  );
  return { x: stageRect.left, y: stageRect.top };
}

export function useStagePinPositions(params: {
  readonly threads: readonly CommentThread[];
  readonly siteRoot: HTMLElement | null;
  readonly stageEl: HTMLElement | null;
  readonly iframeEl: HTMLIFrameElement | null;
  readonly zoom: number;
  readonly frameWidth: number;
  readonly storeElementIds: ReadonlySet<string>;
  readonly enabled: boolean;
}): ReadonlyMap<string, StagePinPosition> {
  const [tick, setTick] = useState(0);
  const {
    threads,
    siteRoot,
    stageEl,
    iframeEl,
    zoom,
    frameWidth,
    storeElementIds,
    enabled,
  } = params;

  useEffect(() => {
    if (!enabled || !siteRoot || !iframeEl) return;
    const bump = (): void => {
      setTick((t) => t + 1);
    };
    const resizeObs = new ResizeObserver(bump);
    resizeObs.observe(siteRoot);
    if (stageEl) resizeObs.observe(stageEl);

    const mutObs = new MutationObserver(bump);
    mutObs.observe(siteRoot, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["style", "class", "data-element-id"],
    });

    const iframeWin = iframeEl.contentWindow;
    iframeWin?.addEventListener("scroll", bump, { passive: true });
    window.addEventListener("resize", bump);
    return () => {
      resizeObs.disconnect();
      mutObs.disconnect();
      iframeWin?.removeEventListener("scroll", bump);
      window.removeEventListener("resize", bump);
    };
  }, [enabled, siteRoot, stageEl, iframeEl]);

  const map = new Map<string, StagePinPosition>();
  if (!enabled || !siteRoot || !stageEl || !iframeEl || threads.length === 0) {
    return map;
  }

  void tick;
  const proj = readProjection(stageEl, iframeEl, zoom);
  const { scrollX, scrollY } = getIframeScroll(iframeEl);

  const nodeMap = new Map<string, HTMLElement>();
  const domIds = new Set<string>();
  const nodes = siteRoot.querySelectorAll<HTMLElement>("[data-element-id]");
  for (const node of nodes) {
    const eid = node.dataset.elementId?.trim();
    if (eid) {
      domIds.add(eid);
      if (!nodeMap.has(eid)) nodeMap.set(eid, node);
    }
  }

  for (const thread of threads) {
    const domNode =
      thread.anchorType === "element" && thread.elementId
        ? (nodeMap.get(thread.elementId) ?? null)
        : null;
    const domRect = domNode ? domNode.getBoundingClientRect() : null;

    const framePos = projectThreadPinPosition({
      thread,
      elementRect: domRect
        ? {
            left: domRect.left + scrollX,
            top: domRect.top + scrollY,
            width: domRect.width,
            height: domRect.height,
          }
        : null,
      frameWidth,
    });

    const stagePt = projectIframeRectToStage(
      {
        left: framePos.x - scrollX,
        top: framePos.y - scrollY,
        width: 0,
        height: 0,
      },
      proj,
    );

    const orphaned = isThreadOrphaned(thread, domIds, storeElementIds);
    map.set(thread.id, {
      x: stagePt.left,
      y: stagePt.top,
      frameX: framePos.x,
      frameY: framePos.y,
      orphaned,
    });
  }

  return map;
}
