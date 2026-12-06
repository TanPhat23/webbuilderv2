import { URLBuilder } from "@/utils/urlbuilder";
import apiClient from "@/services/apiclient";
import { API_ENDPOINTS } from "@/utils/shared/constants/endpoints";
import type {
  CommentMessage,
  CommentThread,
  CommentThreadFilter,
  CommentThreadListResponse,
  CreateCommentMessageRequest,
  CreateCommentThreadRequest,
  UpdateCommentMessageRequest,
  UpdateCommentThreadRequest,
} from "@/features/comments/interfaces/elementcomment.interface";

export interface DeleteMessageResult {
  readonly deleted: boolean;
  readonly messageId: string;
  readonly threadDeleted: boolean;
}

export interface DeleteThreadResult {
  readonly deleted: boolean;
  readonly threadId: string;
}

export interface CommentService {
  readonly listProjectThreads: (
    projectId: string,
    filter?: CommentThreadFilter,
  ) => Promise<CommentThreadListResponse>;
  readonly createThread: (
    projectId: string,
    data: CreateCommentThreadRequest,
  ) => Promise<CommentThread>;
  readonly getThread: (threadId: string) => Promise<CommentThread>;
  readonly updateThread: (
    threadId: string,
    data: UpdateCommentThreadRequest,
  ) => Promise<CommentThread>;
  readonly deleteThread: (threadId: string) => Promise<boolean>;
  readonly addMessage: (
    threadId: string,
    data: CreateCommentMessageRequest,
  ) => Promise<CommentMessage>;
  readonly updateMessage: (
    messageId: string,
    data: UpdateCommentMessageRequest,
  ) => Promise<CommentMessage>;
  readonly deleteMessage: (messageId: string) => Promise<boolean>;
}

export const elementCommentService: CommentService = {
  listProjectThreads: async (
    projectId: string,
    filter?: CommentThreadFilter,
  ): Promise<CommentThreadListResponse> => {
    const builder = new URLBuilder("api").setPath(
      API_ENDPOINTS.COMMENTS.LIST_BY_PROJECT(projectId),
    );
    if (filter?.pageId) builder.addQueryParam("pageId", filter.pageId);
    if (filter?.elementId) builder.addQueryParam("elementId", filter.elementId);
    if (filter?.resolved !== undefined) {
      builder.addQueryParam("resolved", String(filter.resolved));
    }
    if (filter?.sort) builder.addQueryParam("sort", filter.sort);
    if (filter?.limit !== undefined) {
      builder.addQueryParam("limit", String(filter.limit));
    }
    if (filter?.offset !== undefined) {
      builder.addQueryParam("offset", String(filter.offset));
    }
    return apiClient.get<CommentThreadListResponse>(builder.build());
  },

  createThread: async (
    projectId: string,
    data: CreateCommentThreadRequest,
  ): Promise<CommentThread> => {
    return apiClient.post<CommentThread>(
      new URLBuilder("api")
        .setPath(API_ENDPOINTS.COMMENTS.CREATE_THREAD(projectId))
        .build(),
      data,
    );
  },

  getThread: async (threadId: string): Promise<CommentThread> => {
    return apiClient.get<CommentThread>(
      new URLBuilder("api")
        .setPath(API_ENDPOINTS.COMMENTS.GET_THREAD(threadId))
        .build(),
    );
  },

  updateThread: async (
    threadId: string,
    data: UpdateCommentThreadRequest,
  ): Promise<CommentThread> => {
    return apiClient.patch<CommentThread>(
      new URLBuilder("api")
        .setPath(API_ENDPOINTS.COMMENTS.UPDATE_THREAD(threadId))
        .build(),
      data,
    );
  },

  deleteThread: async (threadId: string): Promise<boolean> => {
    return apiClient.delete(
      new URLBuilder("api")
        .setPath(API_ENDPOINTS.COMMENTS.DELETE_THREAD(threadId))
        .build(),
    );
  },

  addMessage: async (
    threadId: string,
    data: CreateCommentMessageRequest,
  ): Promise<CommentMessage> => {
    return apiClient.post<CommentMessage>(
      new URLBuilder("api")
        .setPath(API_ENDPOINTS.COMMENTS.ADD_MESSAGE(threadId))
        .build(),
      data,
    );
  },

  updateMessage: async (
    messageId: string,
    data: UpdateCommentMessageRequest,
  ): Promise<CommentMessage> => {
    return apiClient.patch<CommentMessage>(
      new URLBuilder("api")
        .setPath(API_ENDPOINTS.COMMENTS.UPDATE_MESSAGE(messageId))
        .build(),
      data,
    );
  },

  deleteMessage: async (messageId: string): Promise<boolean> => {
    return apiClient.delete(
      new URLBuilder("api")
        .setPath(API_ENDPOINTS.COMMENTS.DELETE_MESSAGE(messageId))
        .build(),
    );
  },
};
