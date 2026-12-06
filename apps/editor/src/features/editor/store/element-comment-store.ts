import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type {
  CommentScopeFilter,
  CommentSortOrder,
  CommentStatusFilter,
  DraftPinAnchor,
} from "@/features/comments/interfaces/elementcomment.interface";

export interface CommentUiStore {
  readonly isCommentMode: boolean;
  readonly showPinsOnCanvas: boolean;
  readonly sidebarOpen: boolean;
  readonly activeThreadId: string | null;
  readonly pendingFocusThreadId: string | null;
  readonly draftPin: DraftPinAnchor | null;
  readonly scopeFilter: CommentScopeFilter;
  readonly statusFilter: CommentStatusFilter;
  readonly sortBy: CommentSortOrder;

  readonly toggleCommentMode: () => void;
  readonly setCommentMode: (enabled: boolean) => void;
  readonly togglePinsOnCanvas: () => void;
  readonly setPinsOnCanvas: (visible: boolean) => void;
  readonly toggleSidebar: () => void;
  readonly setSidebarOpen: (open: boolean) => void;
  readonly setActiveThreadId: (threadId: string | null) => void;
  readonly setPendingFocusThreadId: (threadId: string | null) => void;
  readonly setDraftPin: (draft: DraftPinAnchor | null) => void;
  readonly setScopeFilter: (scope: CommentScopeFilter) => void;
  readonly setStatusFilter: (status: CommentStatusFilter) => void;
  readonly setSortBy: (sort: CommentSortOrder) => void;
  readonly clearSelection: () => void;
}

export const useCommentUiStore = create<CommentUiStore>()(
  persist(
    (set) => ({
      isCommentMode: false,
      showPinsOnCanvas: true,
      sidebarOpen: false,
      activeThreadId: null,
      pendingFocusThreadId: null,
      draftPin: null,
      scopeFilter: "page",
      statusFilter: "open",
      sortBy: "activity",

      toggleCommentMode: () =>
        set((state) => ({
          isCommentMode: !state.isCommentMode,
          draftPin: !state.isCommentMode ? state.draftPin : null,
        })),
      setCommentMode: (enabled: boolean) =>
        set((state) => ({
          isCommentMode: enabled,
          draftPin: enabled ? state.draftPin : null,
        })),
      togglePinsOnCanvas: () =>
        set((state) => ({ showPinsOnCanvas: !state.showPinsOnCanvas })),
      setPinsOnCanvas: (visible: boolean) => set({ showPinsOnCanvas: visible }),
      toggleSidebar: () =>
        set((state) => ({ sidebarOpen: !state.sidebarOpen })),
      setSidebarOpen: (open: boolean) => set({ sidebarOpen: open }),
      setActiveThreadId: (threadId: string | null) =>
        set({ activeThreadId: threadId, draftPin: threadId ? null : undefined }),
      setPendingFocusThreadId: (threadId: string | null) =>
        set({ pendingFocusThreadId: threadId }),
      setDraftPin: (draft: DraftPinAnchor | null) =>
        set({ draftPin: draft, activeThreadId: draft ? null : undefined }),
      setScopeFilter: (scope: CommentScopeFilter) => set({ scopeFilter: scope }),
      setStatusFilter: (status: CommentStatusFilter) =>
        set({ statusFilter: status }),
      setSortBy: (sort: CommentSortOrder) => set({ sortBy: sort }),
      clearSelection: () => set({ activeThreadId: null, draftPin: null }),
    }),
    {
      name: "comments-ui-state",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        showPinsOnCanvas: state.showPinsOnCanvas,
        sidebarOpen: state.sidebarOpen,
        scopeFilter: state.scopeFilter,
        statusFilter: state.statusFilter,
        sortBy: state.sortBy,
      }),
    },
  ),
);
