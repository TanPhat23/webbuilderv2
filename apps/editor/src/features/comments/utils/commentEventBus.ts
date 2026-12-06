import type {
  CommentBroadcastPayload,
  CommentEventType,
} from "../interfaces/elementcomment.interface";

type CommentBroadcastListener = (event: CommentBroadcastPayload) => void;

const listenersByProject = new Map<string, Set<CommentBroadcastListener>>();

const VALID_COMMENT_EVENTS: ReadonlySet<string> = new Set<CommentEventType>([
  "comment:thread:created",
  "comment:thread:updated",
  "comment:thread:deleted",
  "comment:message:created",
  "comment:message:updated",
  "comment:message:deleted",
]);

function isCommentBroadcastPayload(raw: unknown): raw is CommentBroadcastPayload {
  if (typeof raw !== "object" || raw === null) return false;
  if (!("type" in raw) || !("projectId" in raw) || !("pageId" in raw)) {
    return false;
  }
  return (
    typeof raw.type === "string" &&
    VALID_COMMENT_EVENTS.has(raw.type) &&
    typeof raw.projectId === "string" &&
    typeof raw.pageId === "string"
  );
}

export function subscribeCommentBroadcasts(
  projectId: string,
  listener: CommentBroadcastListener,
): () => void {
  let set = listenersByProject.get(projectId);
  if (!set) {
    set = new Set();
    listenersByProject.set(projectId, set);
  }
  set.add(listener);
  return () => {
    const current = listenersByProject.get(projectId);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      listenersByProject.delete(projectId);
    }
  };
}

export function dispatchCommentBroadcast(
  projectId: string,
  rawEvent: unknown,
): void {
  if (!isCommentBroadcastPayload(rawEvent)) return;
  const listeners = listenersByProject.get(projectId);
  if (!listeners) return;
  for (const listener of listeners) {
    listener(rawEvent);
  }
}
