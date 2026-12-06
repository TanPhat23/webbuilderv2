import type {
  CommentBroadcastPayload,
  CommentMessage,
  CommentScopeFilter,
  CommentSortOrder,
  CommentStatusFilter,
  CommentThread,
} from "../interfaces/elementcomment.interface";

function parseTimeMs(value: string | undefined): number {
  if (!value) return 0;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

export function filterCommentThreads(
  threads: readonly CommentThread[],
  options: {
    readonly scope: CommentScopeFilter;
    readonly pageId?: string;
    readonly status: CommentStatusFilter;
  },
): CommentThread[] {
  return threads.filter((t) => {
    if (options.scope === "page" && options.pageId && t.pageId !== options.pageId) {
      return false;
    }
    if (options.status === "open" && t.resolved) return false;
    if (options.status === "resolved" && !t.resolved) return false;
    return true;
  });
}

export function sortCommentThreads(
  threads: readonly CommentThread[],
  sortBy: CommentSortOrder,
): CommentThread[] {
  const copy = [...threads];
  copy.sort((a, b) => {
    if (sortBy === "oldest") {
      return parseTimeMs(a.createdAt) - parseTimeMs(b.createdAt);
    }
    if (sortBy === "newest") {
      return parseTimeMs(b.createdAt) - parseTimeMs(a.createdAt);
    }
    const diff = parseTimeMs(b.lastActivityAt) - parseTimeMs(a.lastActivityAt);
    return diff !== 0 ? diff : parseTimeMs(b.createdAt) - parseTimeMs(a.createdAt);
  });
  return copy;
}

function upsertMessageList(
  messages: readonly CommentMessage[] | undefined,
  incoming: CommentMessage,
): CommentMessage[] {
  const list = messages ? [...messages] : [];
  const idx = list.findIndex((m) => m.id === incoming.id);
  if (idx >= 0) {
    list[idx] = incoming;
    return list;
  }
  list.push(incoming);
  list.sort((a, b) => parseTimeMs(a.createdAt) - parseTimeMs(b.createdAt));
  return list;
}

export function applyCommentWsEvent(
  threads: readonly CommentThread[],
  event: CommentBroadcastPayload,
): CommentThread[] {
  switch (event.type) {
    case "comment:thread:created": {
      if (!event.thread) return [...threads];
      const exists = threads.some((t) => t.id === event.thread!.id);
      if (exists) {
        return threads.map((t) => (t.id === event.thread!.id ? event.thread! : t));
      }
      return [event.thread, ...threads];
    }

    case "comment:thread:updated": {
      if (!event.thread) return [...threads];
      const exists = threads.some((t) => t.id === event.thread!.id);
      if (!exists) return [event.thread, ...threads];
      return threads.map((t) => (t.id === event.thread!.id ? event.thread! : t));
    }

    case "comment:thread:deleted": {
      const targetId = event.threadId;
      if (!targetId) return [...threads];
      return threads.filter((t) => t.id !== targetId);
    }

    case "comment:message:created":
    case "comment:message:updated": {
      if (!event.message || !event.threadId) return [...threads];
      const msg = event.message;
      return threads.map((t) => {
        if (t.id !== event.threadId) return t;
        const nextMessages = upsertMessageList(t.messages, msg);
        return {
          ...t,
          messages: nextMessages,
          replyCount: Math.max(0, nextMessages.length - 1),
          lastActivityAt: event.lastActivityAt ?? t.lastActivityAt,
          updatedAt: msg.updatedAt ?? t.updatedAt,
        };
      });
    }

    case "comment:message:deleted": {
      const tid = event.threadId;
      const mid = event.messageId;
      if (!tid) return [...threads];
      if (event.threadDeleted) {
        return threads.filter((t) => t.id !== tid);
      }
      if (!mid) return [...threads];
      return threads.map((t) => {
        if (t.id !== tid) return t;
        const nextMessages = (t.messages ?? []).filter((m) => m.id !== mid);
        return {
          ...t,
          messages: nextMessages,
          replyCount: Math.max(0, nextMessages.length - 1),
        };
      });
    }
  }
}
