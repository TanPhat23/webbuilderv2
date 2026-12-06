import type React from "react";
import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { Check, MessageSquarePlus } from "lucide-react";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { useProjectComments } from "@/features/comments/hooks/useProjectComments";
import { filterCommentThreads } from "@/features/comments/utils/cache";
import { useEditorContext } from "@/features/editor/context/EditorContext";
import { useCommentUiStore } from "@/features/editor/store/element-comment-store";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import {
  computeAnchorFromStageClientPoint,
  formatAuthorInitials,
  projectDocumentPointToStage,
  useStagePinPositions,
} from "./commentPinStage";

interface CanvasCommentPinsProps {
  readonly siteRoot: HTMLElement;
  readonly stageEl: HTMLElement;
  readonly iframeEl: HTMLIFrameElement;
  readonly zoom: number;
  readonly frameWidth: number;
  readonly instances: ReadonlyMap<string, EditorElement>;
}

interface DragState {
  readonly threadId: string;
  readonly startClientX: number;
  readonly startClientY: number;
  readonly currentClientX: number;
  readonly currentClientY: number;
  readonly moved: boolean;
}

export function CanvasCommentPins({
  siteRoot,
  stageEl,
  iframeEl,
  zoom,
  frameWidth,
  instances,
}: CanvasCommentPinsProps): ReactElement {
  const { projectId, pageId } = useEditorContext();
  const activeProjectId = projectId ?? "";
  const activePageId = pageId ?? "";

  const isCommentMode = useCommentUiStore((s) => s.isCommentMode);
  const showPinsOnCanvas = useCommentUiStore((s) => s.showPinsOnCanvas);
  const activeThreadId = useCommentUiStore((s) => s.activeThreadId);
  const pendingFocusThreadId = useCommentUiStore((s) => s.pendingFocusThreadId);
  const draftPin = useCommentUiStore((s) => s.draftPin);
  const statusFilter = useCommentUiStore((s) => s.statusFilter);
  const setDraftPin = useCommentUiStore((s) => s.setDraftPin);
  const setActiveThreadId = useCommentUiStore((s) => s.setActiveThreadId);
  const setPendingFocusThreadId = useCommentUiStore(
    (s) => s.setPendingFocusThreadId,
  );

  const { threads, updateThread, canMoveThread } =
    useProjectComments(activeProjectId);

  const pageThreads = useMemo(
    () =>
      filterCommentThreads(threads, {
        scope: "page",
        pageId: activePageId,
        status: statusFilter,
      }),
    [threads, activePageId, statusFilter],
  );

  const storeElementIds = useMemo(
    () => new Set<string>(instances.keys()),
    [instances],
  );

  const pinPositions = useStagePinPositions({
    threads: pageThreads,
    siteRoot,
    stageEl,
    iframeEl,
    zoom,
    frameWidth,
    storeElementIds,
    enabled: showPinsOnCanvas || pendingFocusThreadId !== null || activeThreadId !== null,
  });

  // Scroll pin smoothly into view when user clicks a thread card in the sidebar.
  useEffect(() => {
    if (!pendingFocusThreadId) return;
    const match = threads.find((t) => t.id === pendingFocusThreadId);
    if (!match || match.pageId !== activePageId) return;
    const pos = pinPositions.get(match.id);
    if (!pos) return;
    iframeEl.contentWindow?.scrollTo({
      top: Math.max(0, pos.frameY - iframeEl.clientHeight / 3),
      behavior: "smooth",
    });
    setActiveThreadId(match.id);
    setPendingFocusThreadId(null);
  }, [
    pendingFocusThreadId,
    threads,
    activePageId,
    pinPositions,
    iframeEl,
    setActiveThreadId,
    setPendingFocusThreadId,
  ]);

  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const isDragging = drag !== null;

  useEffect(() => {
    if (!isDragging) return;

    const handleMove = (e: PointerEvent): void => {
      const prev = dragRef.current;
      if (!prev) return;
      const dx = e.clientX - prev.startClientX;
      const dy = e.clientY - prev.startClientY;
      const moved = prev.moved || Math.hypot(dx, dy) > 4;
      const next: DragState = {
        ...prev,
        currentClientX: e.clientX,
        currentClientY: e.clientY,
        moved,
      };
      dragRef.current = next;
      setDrag(next);
    };

    const handleUp = (e: PointerEvent): void => {
      const current = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (!current) return;
      if (!current.moved) {
        setActiveThreadId(
          activeThreadId === current.threadId ? null : current.threadId,
        );
        return;
      }

      const anchor = computeAnchorFromStageClientPoint({
        clientX: e.clientX,
        clientY: e.clientY,
        iframeEl,
        siteRoot,
        pageId: activePageId,
        zoom,
        frameWidth,
        elementMap: instances,
      });

      void updateThread(current.threadId, {
        anchorType: anchor.anchorType,
        elementId: anchor.anchorType === "element" ? (anchor.elementId ?? null) : null,
        elementLabel: anchor.anchorType === "element" ? (anchor.elementLabel ?? null) : null,
        x: anchor.x,
        y: anchor.y,
        offsetX: anchor.anchorType === "element" ? (anchor.offsetX ?? null) : null,
        offsetY: anchor.anchorType === "element" ? (anchor.offsetY ?? null) : null,
        anchorWidth: anchor.anchorWidth,
      });
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp, { once: true });
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [
    isDragging,
    activeThreadId,
    activePageId,
    iframeEl,
    siteRoot,
    zoom,
    frameWidth,
    instances,
    setActiveThreadId,
    updateThread,
  ]);

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>): void => {
    if (!isCommentMode || !activePageId) return;
    e.stopPropagation();
    e.preventDefault();
    const anchor = computeAnchorFromStageClientPoint({
      clientX: e.clientX,
      clientY: e.clientY,
      iframeEl,
      siteRoot,
      pageId: activePageId,
      zoom,
      frameWidth,
      elementMap: instances,
    });
    setDraftPin(anchor);
  };

  const draftStagePoint =
    draftPin && draftPin.pageId === activePageId
      ? projectDocumentPointToStage({
          docX: draftPin.x,
          docY: draftPin.y,
          stageEl,
          iframeEl,
          zoom,
        })
      : null;

  const stageRect = stageEl.getBoundingClientRect();

  return (
    <>
      {isCommentMode && (
        <div
          role="button"
          tabIndex={0}
          aria-label="Click anywhere on canvas to drop a comment pin"
          onClick={handleStageClick}
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto absolute inset-0 z-10 cursor-crosshair bg-primary/5"
        />
      )}

      {showPinsOnCanvas &&
        pageThreads.map((thread) => {
          const basePos = pinPositions.get(thread.id);
          if (!basePos) return null;

          const isDraggingThis = drag?.threadId === thread.id && drag.moved;
          const pinX = isDraggingThis
            ? drag.currentClientX - stageRect.left
            : basePos.x;
          const pinY = isDraggingThis
            ? drag.currentClientY - stageRect.top
            : basePos.y;
          const isActive = activeThreadId === thread.id;
          const canDrag = canMoveThread(thread);

          return (
            <button
              key={thread.id}
              type="button"
              aria-label={`Comment thread by ${thread.author?.email ?? thread.authorId}`}
              onPointerDown={(e) => {
                e.stopPropagation();
                if (!canDrag) {
                  setActiveThreadId(isActive ? null : thread.id);
                  return;
                }
                const nextDrag: DragState = {
                  threadId: thread.id,
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  currentClientX: e.clientX,
                  currentClientY: e.clientY,
                  moved: false,
                };
                dragRef.current = nextDrag;
                setDrag(nextDrag);
              }}
              onClick={(e) => {
                e.stopPropagation();
              }}
              style={{ left: pinX, top: pinY }}
              className={cn(
                "pointer-events-auto absolute z-20 flex -translate-x-1/2 -translate-y-full items-center gap-1 rounded-full rounded-bl-sm border px-2 py-1 text-[11px] font-semibold shadow-md transition-transform hover:scale-105",
                thread.resolved
                  ? "border-emerald-600/40 bg-card/95 text-emerald-700 opacity-75"
                  : isActive
                    ? "border-primary bg-primary text-primary-foreground ring-4 ring-primary/20"
                    : "border-border bg-card text-foreground hover:border-primary/60",
                basePos.orphaned && !thread.resolved && "border-amber-500/70",
                canDrag && "cursor-grab active:cursor-grabbing",
              )}
            >
              {thread.resolved ? (
                <Check className="h-3 w-3 shrink-0" />
              ) : (
                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[9px] font-bold">
                  {formatAuthorInitials(thread.author, thread.authorId)}
                </span>
              )}
              {thread.replyCount > 0 && (
                <span className="text-[10px] leading-none opacity-85">
                  +{thread.replyCount}
                </span>
              )}
            </button>
          );
        })}

      {draftStagePoint && (
        <div
          style={{ left: draftStagePoint.x, top: draftStagePoint.y }}
          className="pointer-events-none absolute z-30 flex -translate-x-1/2 -translate-y-full items-center justify-center rounded-full rounded-bl-sm border-2 border-primary bg-primary p-1.5 text-primary-foreground shadow-lg"
        >
          <MessageSquarePlus className="h-3.5 w-3.5" />
        </div>
      )}
    </>
  );
}
