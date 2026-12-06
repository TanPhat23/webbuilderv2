export type CommentAnchorType = "element" | "page";

export type CommentScopeFilter = "page" | "project";
export type CommentStatusFilter = "open" | "resolved" | "all";
export type CommentSortOrder = "activity" | "newest" | "oldest";

export interface CommentAuthor {
  readonly id: string;
  readonly firstName?: string | null;
  readonly lastName?: string | null;
  readonly email: string;
  readonly imageUrl?: string | null;
}

export interface CommentMessage {
  readonly id: string;
  readonly threadId: string;
  readonly authorId: string;
  readonly content: string;
  readonly editedAt?: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly author?: CommentAuthor;
}

export interface CommentThread {
  readonly id: string;
  readonly projectId: string;
  readonly pageId: string;
  readonly authorId: string;
  readonly elementId?: string | null;
  readonly elementLabel?: string | null;
  readonly anchorType: CommentAnchorType;
  readonly x: number;
  readonly y: number;
  readonly offsetX?: number | null;
  readonly offsetY?: number | null;
  readonly anchorWidth?: number | null;
  readonly orphaned: boolean;
  readonly resolved: boolean;
  readonly resolvedBy?: string | null;
  readonly resolvedByUser?: CommentAuthor;
  readonly resolvedAt?: string | null;
  readonly lastActivityAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly replyCount: number;
  readonly author?: CommentAuthor;
  readonly messages?: readonly CommentMessage[];
}

export interface DraftPinAnchor {
  readonly pageId: string;
  readonly anchorType: CommentAnchorType;
  readonly elementId?: string;
  readonly elementLabel?: string;
  readonly x: number;
  readonly y: number;
  readonly offsetX?: number;
  readonly offsetY?: number;
  readonly anchorWidth: number;
}

export interface CommentThreadListResponse {
  readonly data: CommentThread[];
  readonly total: number;
}

export interface CommentThreadFilter {
  readonly pageId?: string;
  readonly elementId?: string;
  readonly resolved?: boolean;
  readonly sort?: CommentSortOrder;
  readonly limit?: number;
  readonly offset?: number;
}

export interface CreateCommentThreadRequest {
  readonly pageId: string;
  readonly anchorType: CommentAnchorType;
  readonly elementId?: string | null;
  readonly elementLabel?: string | null;
  readonly x: number;
  readonly y: number;
  readonly offsetX?: number | null;
  readonly offsetY?: number | null;
  readonly anchorWidth?: number | null;
  readonly content: string;
}

export interface UpdateCommentThreadRequest {
  readonly resolved?: boolean;
  readonly anchorType?: CommentAnchorType;
  readonly elementId?: string | null;
  readonly elementLabel?: string | null;
  readonly x?: number;
  readonly y?: number;
  readonly offsetX?: number | null;
  readonly offsetY?: number | null;
  readonly anchorWidth?: number | null;
}

export interface CreateCommentMessageRequest {
  readonly content: string;
}

export interface UpdateCommentMessageRequest {
  readonly content: string;
}

export type CommentEventType =
  | "comment:thread:created"
  | "comment:thread:updated"
  | "comment:thread:deleted"
  | "comment:message:created"
  | "comment:message:updated"
  | "comment:message:deleted";

export interface CommentBroadcastPayload {
  readonly type: CommentEventType;
  readonly projectId: string;
  readonly pageId: string;
  readonly threadId?: string;
  readonly messageId?: string;
  readonly thread?: CommentThread;
  readonly message?: CommentMessage;
  readonly lastActivityAt?: string;
  readonly threadDeleted?: boolean;
}
