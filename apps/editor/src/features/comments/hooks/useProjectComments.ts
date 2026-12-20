import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useUser } from "@/features/auth/context/AuthContext";
import { QUERY_CONFIG } from "@/utils/query/queryConfig";
import { createMutationErrorHandler } from "@/hooks/utils/mutationUtils";
import { Permission, useProjectPermissions } from "@/features/projects";
import { elementCommentService } from "../services/elementcomment.service";
import { applyCommentWsEvent } from "../utils/cache";
import { subscribeCommentBroadcasts } from "../utils/commentEventBus";
import type {
  CommentMessage,
  CommentThread,
  CommentThreadListResponse,
  CreateCommentThreadRequest,
  UpdateCommentThreadRequest,
} from "../interfaces/elementcomment.interface";

export const commentThreadKeys = {
  all: ["comment-threads"] as const,
  projectList: (projectId: string) =>
    [...commentThreadKeys.all, "project", projectId] as const,
  detail: (threadId: string) =>
    [...commentThreadKeys.all, "detail", threadId] as const,
};

export interface UseProjectCommentsOptions {
  readonly currentUserId?: string;
  readonly isReadOnly?: boolean;
}

export interface UseProjectCommentsReturn {
  readonly threads: readonly CommentThread[];
  readonly openCount: number;
  readonly isLoading: boolean;
  readonly error: Error | null;
  readonly createThread: (req: CreateCommentThreadRequest) => Promise<CommentThread | null>;
  readonly updateThread: (threadId: string, req: UpdateCommentThreadRequest) => Promise<CommentThread | null>;
  readonly deleteThread: (threadId: string) => Promise<boolean>;
  readonly addMessage: (threadId: string, content: string) => Promise<CommentMessage | null>;
  readonly updateMessage: (messageId: string, content: string) => Promise<CommentMessage | null>;
  readonly deleteMessage: (messageId: string) => Promise<boolean>;
  readonly canEditMessage: (msg: CommentMessage) => boolean;
  readonly canDeleteMessage: (msg: CommentMessage) => boolean;
  readonly canMoveThread: (thread: CommentThread) => boolean;
  readonly canDeleteThread: (thread: CommentThread) => boolean;
  readonly canResolveThread: () => boolean;
  readonly refresh: () => Promise<void>;
}

export function useProjectComments(
  projectId: string | undefined,
  options?: UseProjectCommentsOptions,
): UseProjectCommentsReturn {
  const queryClient = useQueryClient();
  const { user } = useUser();
  const activeProjectId = projectId ?? "";
  const currentUserId = options?.currentUserId || user?.id || "";

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: commentThreadKeys.projectList(activeProjectId),
    queryFn: () => elementCommentService.listProjectThreads(activeProjectId),
    enabled: Boolean(activeProjectId),
    ...QUERY_CONFIG.SHORT,
  });

  useEffect(() => {
    if (!activeProjectId) return;
    return subscribeCommentBroadcasts(activeProjectId, (event) => {
      queryClient.setQueryData<CommentThreadListResponse>(
        commentThreadKeys.projectList(activeProjectId),
        (prev) => {
          const current = prev?.data ?? [];
          const next = applyCommentWsEvent(current, event);
          return { data: next, total: next.length };
        },
      );
    });
  }, [activeProjectId, queryClient]);

  const patchCache = (updater: (prev: readonly CommentThread[]) => CommentThread[]): void => {
    if (!activeProjectId) return;
    queryClient.setQueryData<CommentThreadListResponse>(
      commentThreadKeys.projectList(activeProjectId),
      (prev) => {
        const next = updater(prev?.data ?? []);
        return { data: next, total: next.length };
      },
    );
  };

  const createThreadMutation = useMutation({
    mutationFn: (req: CreateCommentThreadRequest) => {
      if (!activeProjectId) throw new Error("Project ID is required");
      return elementCommentService.createThread(activeProjectId, req);
    },
    onSuccess: (created) => {
      patchCache((prev) =>
        applyCommentWsEvent(prev, {
          type: "comment:thread:created",
          projectId: activeProjectId,
          pageId: created.pageId,
          threadId: created.id,
          thread: created,
        }),
      );
    },
    onError: createMutationErrorHandler("Failed to create comment"),
  });

  const updateThreadMutation = useMutation({
    mutationFn: ({ threadId, req }: { readonly threadId: string; readonly req: UpdateCommentThreadRequest }) =>
      elementCommentService.updateThread(threadId, req),
    onSuccess: (updated) => {
      patchCache((prev) =>
        applyCommentWsEvent(prev, {
          type: "comment:thread:updated",
          projectId: activeProjectId,
          pageId: updated.pageId,
          threadId: updated.id,
          thread: updated,
        }),
      );
    },
    onError: createMutationErrorHandler("Failed to update thread"),
  });

  const deleteThreadMutation = useMutation({
    mutationFn: (threadId: string) => elementCommentService.deleteThread(threadId),
    onSuccess: (_, threadId) => {
      patchCache((prev) =>
        applyCommentWsEvent(prev, {
          type: "comment:thread:deleted",
          projectId: activeProjectId,
          pageId: "",
          threadId,
        }),
      );
    },
    onError: createMutationErrorHandler("Failed to delete thread"),
  });

  const addMessageMutation = useMutation({
    mutationFn: ({ threadId, content }: { readonly threadId: string; readonly content: string }) =>
      elementCommentService.addMessage(threadId, { content: content.trim() }),
    onSuccess: (msg) => {
      patchCache((prev) =>
        applyCommentWsEvent(prev, {
          type: "comment:message:created",
          projectId: activeProjectId,
          pageId: "",
          threadId: msg.threadId,
          messageId: msg.id,
          message: msg,
          lastActivityAt: msg.createdAt,
        }),
      );
    },
    onError: createMutationErrorHandler("Failed to send reply"),
  });

  const updateMessageMutation = useMutation({
    mutationFn: ({ messageId, content }: { readonly messageId: string; readonly content: string }) =>
      elementCommentService.updateMessage(messageId, { content: content.trim() }),
    onSuccess: (msg) => {
      patchCache((prev) =>
        applyCommentWsEvent(prev, {
          type: "comment:message:updated",
          projectId: activeProjectId,
          pageId: "",
          threadId: msg.threadId,
          messageId: msg.id,
          message: msg,
        }),
      );
    },
    onError: createMutationErrorHandler("Failed to update comment"),
  });

  const deleteMessageMutation = useMutation({
    mutationFn: (messageId: string) => elementCommentService.deleteMessage(messageId),
    onSuccess: (deleted, messageId) => {
      if (!deleted) return;
      const threadsList = data?.data ?? [];
      const parent = threadsList.find((t) =>
        (t.messages ?? []).some((m) => m.id === messageId),
      );
      if (!parent) {
        void queryClient.invalidateQueries({
          queryKey: commentThreadKeys.projectList(activeProjectId),
        });
        return;
      }
      const isRoot = parent.messages?.[0]?.id === messageId;
      patchCache((prev) =>
        applyCommentWsEvent(prev, {
          type: "comment:message:deleted",
          projectId: activeProjectId,
          pageId: parent.pageId,
          threadId: parent.id,
          messageId,
          threadDeleted: isRoot,
        }),
      );
    },
    onError: createMutationErrorHandler("Failed to delete comment"),
  });

  const threads = data?.data ?? [];
  const openCount = threads.filter((t) => !t.resolved).length;
  const perms = useProjectPermissions(activeProjectId, Boolean(activeProjectId));
  const fallbackEditable = !perms.role && !(options?.isReadOnly ?? false);

  return {
    threads,
    openCount,
    isLoading,
    error: error instanceof Error ? error : null,
    createThread: async (req) => {
      if (!req.content.trim()) return null;
      try {
        return await createThreadMutation.mutateAsync({ ...req, content: req.content.trim() });
      } catch {
        return null;
      }
    },
    updateThread: async (threadId, req) => {
      try {
        return await updateThreadMutation.mutateAsync({ threadId, req });
      } catch {
        return null;
      }
    },
    deleteThread: async (threadId) => {
      try {
        await deleteThreadMutation.mutateAsync(threadId);
        return true;
      } catch {
        return false;
      }
    },
    addMessage: async (threadId, content) => {
      if (!content.trim()) return null;
      try {
        return await addMessageMutation.mutateAsync({ threadId, content });
      } catch {
        return null;
      }
    },
    updateMessage: async (messageId, content) => {
      if (!content.trim()) return null;
      try {
        return await updateMessageMutation.mutateAsync({ messageId, content });
      } catch {
        return null;
      }
    },
    deleteMessage: async (messageId) => {
      try {
        await deleteMessageMutation.mutateAsync(messageId);
        return true;
      } catch {
        return false;
      }
    },
    canEditMessage: (msg) =>
      perms.hasPermission(Permission.COMMENT_EDIT_ALL) ||
      (msg.authorId === currentUserId &&
        (perms.hasPermission(Permission.COMMENT_EDIT_OWN) || fallbackEditable)),
    canDeleteMessage: (msg) =>
      perms.hasPermission(Permission.COMMENT_DELETE_ALL) ||
      (msg.authorId === currentUserId &&
        (perms.hasPermission(Permission.COMMENT_DELETE_OWN) || fallbackEditable)),
    canMoveThread: (thread) =>
      perms.hasPermission(Permission.COMMENT_EDIT_ALL) ||
      (thread.authorId === currentUserId &&
        (perms.hasPermission(Permission.COMMENT_EDIT_OWN) || fallbackEditable)),
    canDeleteThread: (thread) =>
      perms.hasPermission(Permission.COMMENT_DELETE_ALL) ||
      (thread.authorId === currentUserId &&
        (perms.hasPermission(Permission.COMMENT_DELETE_OWN) || fallbackEditable)),
    canResolveThread: () => perms.hasPermission(Permission.COMMENT_RESOLVE),
    refresh: async () => {
      await refetch();
    },
  };
}
