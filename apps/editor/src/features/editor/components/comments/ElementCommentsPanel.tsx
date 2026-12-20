import { useMemo, type ReactElement } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  Check,
  Eye,
  EyeOff,
  MapPin,
  MessageSquare,
  RotateCcw,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useProjectComments } from "@/features/comments/hooks/useProjectComments";
import type {
  CommentScopeFilter,
  CommentSortOrder,
  CommentStatusFilter,
  CommentThread,
} from "@/features/comments/interfaces/elementcomment.interface";
import {
  filterCommentThreads,
  sortCommentThreads,
} from "@/features/comments/utils/cache";
import { useEditorContext } from "@/features/editor/context/EditorContext";
import { useCommentUiStore } from "@/features/editor/store/element-comment-store";
import { useProjectPages } from "@/features/projects/hooks/useProjects";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import {
  formatAuthorInitials,
  formatAuthorName,
  formatRelativeTime,
} from "./commentPinStage";

function parseSortOrder(value: string): CommentSortOrder {
  switch (value) {
    case "newest":
    case "oldest":
      return value;
    default:
      return "activity";
  }
}

/**
 * Docked comments sidebar displayed inside EditorLayout when `sidebarOpen` is true.
 * Never alters active canvas selection on background updates; navigates/scrolls only on click.
 */
export function ElementCommentsPanel(): ReactElement | null {
  const navigate = useNavigate();
  const { projectId, pageId } = useEditorContext();
  const activeProjectId = projectId ?? "";
  const activePageId = pageId ?? "";

  const sidebarOpen = useCommentUiStore((s) => s.sidebarOpen);
  const showPinsOnCanvas = useCommentUiStore((s) => s.showPinsOnCanvas);
  const activeThreadId = useCommentUiStore((s) => s.activeThreadId);
  const scopeFilter = useCommentUiStore((s) => s.scopeFilter);
  const statusFilter = useCommentUiStore((s) => s.statusFilter);
  const sortBy = useCommentUiStore((s) => s.sortBy);

  const setSidebarOpen = useCommentUiStore((s) => s.setSidebarOpen);
  const togglePinsOnCanvas = useCommentUiStore((s) => s.togglePinsOnCanvas);
  const setActiveThreadId = useCommentUiStore((s) => s.setActiveThreadId);
  const setPendingFocusThreadId = useCommentUiStore(
    (s) => s.setPendingFocusThreadId,
  );
  const setScopeFilter = useCommentUiStore((s) => s.setScopeFilter);
  const setStatusFilter = useCommentUiStore((s) => s.setStatusFilter);
  const setSortBy = useCommentUiStore((s) => s.setSortBy);

  const { threads, openCount, isLoading, updateThread, canResolveThread } =
    useProjectComments(activeProjectId);
  const { data: pages = [] } = useProjectPages(activeProjectId);

  const pageNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of pages) {
      map.set(p.Id, p.Name?.trim() || (p.Slug ? `/${p.Slug}` : "Home"));
    }
    return map;
  }, [pages]);

  const visibleThreads = useMemo(
    () =>
      sortCommentThreads(
        filterCommentThreads(threads, {
          scope: scopeFilter,
          pageId: activePageId,
          status: statusFilter,
        }),
        sortBy,
      ),
    [threads, scopeFilter, activePageId, statusFilter, sortBy],
  );

  if (!sidebarOpen) return null;

  const handleJumpToThread = (thread: CommentThread): void => {
    setPendingFocusThreadId(thread.id);
    if (thread.pageId !== activePageId && activeProjectId) {
      void navigate({ to: `/editor/${activeProjectId}?page=${thread.pageId}` });
    } else {
      setActiveThreadId(thread.id);
    }
  };

  return (
    <aside
      aria-label="Comments sidebar"
      className="absolute right-3 top-3 bottom-3 z-40 flex w-80 max-w-[calc(100%-24px)] flex-col overflow-hidden rounded-xl border border-border bg-card/95 text-card-foreground shadow-xl backdrop-blur-sm"
    >
      <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-primary" />
          <span className="text-sm font-semibold">Comments</span>
          {openCount > 0 && (
            <Badge variant="secondary" className="h-5 px-1.5 text-[11px]">
              {openCount}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            title={showPinsOnCanvas ? "Hide canvas pins" : "Show canvas pins"}
            aria-label={
              showPinsOnCanvas ? "Hide canvas pins" : "Show canvas pins"
            }
            onClick={togglePinsOnCanvas}
          >
            {showPinsOnCanvas ? (
              <Eye className="h-3.5 w-3.5" />
            ) : (
              <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />
            )}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            aria-label="Close comments sidebar"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="space-y-2 border-b border-border px-3 py-2">
        <div className="grid grid-cols-2 gap-1 rounded-md bg-muted/60 p-0.5">
          {(["page", "project"] as readonly CommentScopeFilter[]).map((scope) => (
            <button
              key={scope}
              type="button"
              onClick={() => setScopeFilter(scope)}
              className={cn(
                "rounded px-2 py-1 text-xs font-medium transition-colors",
                scopeFilter === scope
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {scope === "page" ? "This page" : "All pages"}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {(["open", "resolved", "all"] as readonly CommentStatusFilter[]).map(
              (status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={cn(
                    "rounded-md px-2 py-0.5 text-[11px] font-medium capitalize transition-colors",
                    statusFilter === status
                      ? "bg-primary/15 text-primary"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {status}
                </button>
              ),
            )}
          </div>

          <select
            aria-label="Sort comments"
            value={sortBy}
            onChange={(e) => setSortBy(parseSortOrder(e.target.value))}
            className="rounded border border-border bg-background px-1.5 py-0.5 text-[11px] text-foreground"
          >
            <option value="activity">Recent activity</option>
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
          </select>
        </div>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="space-y-2 p-3">
          {isLoading ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              Loading comments…
            </p>
          ) : visibleThreads.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-6 text-center">
              <MapPin className="mx-auto mb-2 h-5 w-5 text-muted-foreground" />
              <p className="text-xs font-medium text-foreground">
                No {statusFilter === "all" ? "" : statusFilter} threads
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Press <kbd className="rounded border px-1 font-mono">C</kbd> and
                click anywhere on the canvas to drop a pin.
              </p>
            </div>
          ) : (
            visibleThreads.map((thread) => {
              const rootMsg = thread.messages?.[0];
              const isSelected = activeThreadId === thread.id;
              const pageLabel = pageNameById.get(thread.pageId) ?? "Page";
              return (
                <div
                  key={thread.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleJumpToThread(thread)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleJumpToThread(thread);
                    }
                  }}
                  className={cn(
                    "group cursor-pointer rounded-lg border p-2.5 text-left transition-colors",
                    isSelected
                      ? "border-primary bg-primary/5"
                      : "border-border bg-background hover:border-primary/40",
                  )}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[9px] font-bold text-primary">
                        {formatAuthorInitials(thread.author, thread.authorId)}
                      </span>
                      <span className="truncate text-xs font-medium">
                        {formatAuthorName(thread.author, thread.authorId)}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <span className="text-[10px] text-muted-foreground">
                        {formatRelativeTime(thread.lastActivityAt)}
                      </span>
                      {canResolveThread() && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-5 w-5 opacity-0 transition-opacity group-hover:opacity-100"
                          title={thread.resolved ? "Reopen" : "Resolve"}
                          aria-label={thread.resolved ? "Reopen" : "Resolve"}
                          onClick={(e) => {
                            e.stopPropagation();
                            void updateThread(thread.id, {
                              resolved: !thread.resolved,
                            });
                          }}
                        >
                          {thread.resolved ? (
                            <RotateCcw className="h-3 w-3" />
                          ) : (
                            <Check className="h-3 w-3 text-emerald-600" />
                          )}
                        </Button>
                      )}
                    </div>
                  </div>

                  <p className="line-clamp-2 text-xs leading-relaxed text-foreground">
                    {rootMsg?.content ?? "(empty thread)"}
                  </p>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {scopeFilter === "project" && (
                      <Badge variant="outline" className="text-[10px]">
                        {pageLabel}
                      </Badge>
                    )}
                    <Badge variant="secondary" className="max-w-[140px] truncate text-[10px]">
                      {thread.anchorType === "element"
                        ? (thread.elementLabel ?? "Element")
                        : "Page pin"}
                    </Badge>
                    {thread.orphaned && (
                      <Badge
                        variant="secondary"
                        className="gap-0.5 bg-amber-500/15 text-[10px] text-amber-700"
                      >
                        <AlertTriangle className="h-2.5 w-2.5" />
                        Removed
                      </Badge>
                    )}
                    {thread.replyCount > 0 && (
                      <span className="ml-auto text-[10px] font-medium text-muted-foreground">
                        {thread.replyCount}{" "}
                        {thread.replyCount === 1 ? "reply" : "replies"}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </ScrollArea>
    </aside>
  );
}
