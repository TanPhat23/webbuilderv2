import { useMemo, useState, type ReactElement } from "react";
import {
  AlertTriangle,
  Check,
  Pencil,
  RotateCcw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { useProjectComments } from "@/features/comments/hooks/useProjectComments";
import { useEditorContext } from "@/features/editor/context/EditorContext";
import { useCommentUiStore } from "@/features/editor/store/element-comment-store";
import {
  formatAuthorInitials,
  formatAuthorName,
  formatRelativeTime,
  projectDocumentPointToStage,
  useStagePinPositions,
} from "./commentPinStage";

interface CommentThreadPopoverProps {
  readonly siteRoot: HTMLElement;
  readonly stageEl: HTMLElement;
  readonly iframeEl: HTMLIFrameElement;
  readonly zoom: number;
  readonly frameWidth: number;
  readonly stageWidth: number;
  readonly stageHeight: number;
  readonly instances: ReadonlyMap<string, EditorElement>;
}

const POPOVER_WIDTH = 320;
const POPOVER_HEIGHT_ESTIMATE = 340;

function clampPopoverPosition(
  anchorX: number,
  anchorY: number,
  stageWidth: number,
  stageHeight: number,
): { readonly left: number; readonly top: number } {
  const preferRight = anchorX + 20 + POPOVER_WIDTH <= stageWidth - 12;
  const left = preferRight
    ? Math.max(12, anchorX + 18)
    : Math.max(12, anchorX - POPOVER_WIDTH - 18);
  const top = Math.min(
    Math.max(12, anchorY - 24),
    Math.max(12, stageHeight - POPOVER_HEIGHT_ESTIMATE - 12),
  );
  return { left, top };
}

export function CommentThreadPopover({
  siteRoot,
  stageEl,
  iframeEl,
  zoom,
  frameWidth,
  stageWidth,
  stageHeight,
  instances,
}: CommentThreadPopoverProps): ReactElement | null {
  const { projectId, pageId } = useEditorContext();
  const activeProjectId = projectId ?? "";
  const activePageId = pageId ?? "";

  const activeThreadId = useCommentUiStore((s) => s.activeThreadId);
  const draftPin = useCommentUiStore((s) => s.draftPin);
  const setDraftPin = useCommentUiStore((s) => s.setDraftPin);
  const setActiveThreadId = useCommentUiStore((s) => s.setActiveThreadId);
  const setCommentMode = useCommentUiStore((s) => s.setCommentMode);

  const {
    threads,
    createThread,
    updateThread,
    deleteThread,
    addMessage,
    updateMessage,
    deleteMessage,
    canEditMessage,
    canDeleteMessage,
    canDeleteThread,
    canResolveThread,
  } = useProjectComments(activeProjectId);

  const activeThread = useMemo(
    () =>
      threads.find(
        (t) => t.id === activeThreadId && t.pageId === activePageId,
      ) ?? null,
    [threads, activeThreadId, activePageId],
  );

  const storeElementIds = useMemo(
    () => new Set<string>(instances.keys()),
    [instances],
  );

  const activeThreadArr = useMemo(
    () => (activeThread ? [activeThread] : []),
    [activeThread],
  );

  const positions = useStagePinPositions({
    threads: activeThreadArr,
    siteRoot,
    stageEl,
    iframeEl,
    zoom,
    frameWidth,
    storeElementIds,
    enabled: Boolean(activeThread),
  });

  const [draftContent, setDraftContent] = useState("");
  const [replyContent, setReplyContent] = useState("");
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (draftPin && draftPin.pageId === activePageId) {
    const pt = projectDocumentPointToStage({
      docX: draftPin.x,
      docY: draftPin.y,
      stageEl,
      iframeEl,
      zoom,
    });
    const pos = clampPopoverPosition(pt.x, pt.y, stageWidth, stageHeight);

    const handleSubmitDraft = async (): Promise<void> => {
      if (!draftContent.trim() || submitting) return;
      setSubmitting(true);
      try {
        const created = await createThread({
          pageId: draftPin.pageId,
          anchorType: draftPin.anchorType,
          elementId: draftPin.elementId ?? null,
          elementLabel: draftPin.elementLabel ?? null,
          x: draftPin.x,
          y: draftPin.y,
          offsetX: draftPin.offsetX ?? null,
          offsetY: draftPin.offsetY ?? null,
          anchorWidth: draftPin.anchorWidth,
          content: draftContent.trim(),
        });
        if (created) {
          setDraftContent("");
          setDraftPin(null);
          setActiveThreadId(created.id);
          setCommentMode(false);
        }
      } finally {
        setSubmitting(false);
      }
    };

    return (
      <div
        role="dialog"
        aria-label="New comment thread"
        style={{ left: pos.left, top: pos.top, width: POPOVER_WIDTH }}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="pointer-events-auto absolute z-40 rounded-lg border border-border bg-card p-3 text-card-foreground shadow-xl"
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <Badge variant="secondary" className="max-w-[220px] truncate text-[11px]">
            {draftPin.anchorType === "element"
              ? (draftPin.elementLabel ?? "Element pin")
              : "Page pin"}
          </Badge>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            aria-label="Cancel draft comment"
            onClick={() => {
              setDraftContent("");
              setDraftPin(null);
            }}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>

        <Textarea
          autoFocus
          rows={3}
          value={draftContent}
          onChange={(e) => setDraftContent(e.target.value)}
          placeholder="Add a comment… (Ctrl/Cmd + Enter to post)"
          className="mb-2 resize-none text-xs"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setDraftContent("");
              setDraftPin(null);
            } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void handleSubmitDraft();
            }
          }}
        />

        <div className="flex items-center justify-end gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2.5 text-xs"
            onClick={() => {
              setDraftContent("");
              setDraftPin(null);
            }}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!draftContent.trim() || submitting}
            className="h-7 gap-1 px-3 text-xs"
            onClick={() => void handleSubmitDraft()}
          >
            <Send className="h-3 w-3" />
            Post
          </Button>
        </div>
      </div>
    );
  }

  if (!activeThread) return null;
  const threadPos = positions.get(activeThread.id);
  if (!threadPos) return null;

  const pos = clampPopoverPosition(
    threadPos.x,
    threadPos.y,
    stageWidth,
    stageHeight,
  );
  const messages = activeThread.messages ?? [];
  const canResolve = canResolveThread();

  const handleReply = async (): Promise<void> => {
    if (!replyContent.trim() || submitting) return;
    setSubmitting(true);
    try {
      const msg = await addMessage(activeThread.id, replyContent.trim());
      if (msg) setReplyContent("");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEdit = async (messageId: string): Promise<void> => {
    if (!editingText.trim() || submitting) return;
    setSubmitting(true);
    try {
      const updated = await updateMessage(messageId, editingText.trim());
      if (updated) {
        setEditingMsgId(null);
        setEditingText("");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Comment thread"
      style={{ left: pos.left, top: pos.top, width: POPOVER_WIDTH }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="pointer-events-auto absolute z-40 flex max-h-[420px] flex-col rounded-lg border border-border bg-card text-card-foreground shadow-xl"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <Badge variant="outline" className="max-w-[140px] truncate text-[11px]">
            {activeThread.anchorType === "element"
              ? (activeThread.elementLabel ?? "Element")
              : "Page pin"}
          </Badge>
          {threadPos.orphaned && (
            <Badge
              variant="secondary"
              className="gap-1 bg-amber-500/15 text-[10px] text-amber-700"
            >
              <AlertTriangle className="h-3 w-3" />
              Removed
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-1">
          {canResolve && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              title={activeThread.resolved ? "Reopen thread" : "Resolve thread"}
              aria-label={activeThread.resolved ? "Reopen thread" : "Resolve thread"}
              onClick={() =>
                void updateThread(activeThread.id, {
                  resolved: !activeThread.resolved,
                })
              }
            >
              {activeThread.resolved ? (
                <RotateCcw className="h-3.5 w-3.5" />
              ) : (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              )}
            </Button>
          )}
          {canDeleteThread(activeThread) && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-destructive hover:text-destructive"
              title="Delete thread"
              aria-label="Delete thread"
              onClick={() => {
                void deleteThread(activeThread.id).then((ok) => {
                  if (ok) setActiveThreadId(null);
                });
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            aria-label="Close thread"
            onClick={() => setActiveThreadId(null)}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto px-3 py-2.5">
        {messages.map((msg) => {
          const isEditingThis = editingMsgId === msg.id;
          return (
            <div key={msg.id} className="group space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[9px] font-bold text-primary">
                    {formatAuthorInitials(msg.author, msg.authorId)}
                  </span>
                  <span className="truncate text-xs font-medium">
                    {formatAuthorName(msg.author, msg.authorId)}
                  </span>
                  <span className="shrink-0 text-[10px] text-muted-foreground">
                    {formatRelativeTime(msg.createdAt)}
                  </span>
                </div>

                {!isEditingThis && (
                  <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                    {canEditMessage(msg) && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-5 w-5"
                        aria-label="Edit message"
                        onClick={() => {
                          setEditingMsgId(msg.id);
                          setEditingText(msg.content);
                        }}
                      >
                        <Pencil className="h-3 w-3" />
                      </Button>
                    )}
                    {canDeleteMessage(msg) && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-5 w-5 text-destructive hover:text-destructive"
                        aria-label="Delete message"
                        onClick={() => void deleteMessage(msg.id)}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {isEditingThis ? (
                <div className="space-y-1.5 pl-6">
                  <Textarea
                    rows={2}
                    value={editingText}
                    onChange={(e) => setEditingText(e.target.value)}
                    className="resize-none text-xs"
                  />
                  <div className="flex justify-end gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-[11px]"
                      onClick={() => setEditingMsgId(null)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={!editingText.trim() || submitting}
                      className="h-6 px-2 text-[11px]"
                      onClick={() => void handleSaveEdit(msg.id)}
                    >
                      Save
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="whitespace-pre-wrap break-words pl-6 text-xs leading-relaxed text-foreground">
                  {msg.content}
                  {msg.editedAt && (
                    <span className="ml-1 text-[10px] text-muted-foreground">
                      (edited)
                    </span>
                  )}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <div className="border-t border-border p-2.5">
        <div className="flex items-end gap-1.5">
          <Textarea
            rows={2}
            value={replyContent}
            onChange={(e) => setReplyContent(e.target.value)}
            placeholder="Reply… (Ctrl/Cmd + Enter)"
            className="min-h-[54px] flex-1 resize-none text-xs"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void handleReply();
              }
            }}
          />
          <Button
            type="button"
            size="icon"
            disabled={!replyContent.trim() || submitting}
            aria-label="Send reply"
            className="h-8 w-8 shrink-0"
            onClick={() => void handleReply()}
          >
            <Send className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
