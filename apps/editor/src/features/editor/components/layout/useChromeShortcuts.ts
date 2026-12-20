import { useEffect, useRef } from "react";
import { useCanvasViewportStore } from "@/features/editor/store/canvas-viewport-store";
import { useEditorChromeStore } from "@/features/editor/store/editor-chrome-store";
import { useCommentUiStore } from "@/features/editor/store/element-comment-store";
import { isTypingTarget } from "./isTypingTarget";

/**
 * ⌘/Ctrl+\ toggles the left panel, ⌘/Ctrl+. the inspector, ⌘/Ctrl+J the code view,
 * ⌘/Ctrl+0 fits zoom, ⌘/Ctrl+1 sets 100%, ⌘/Ctrl+± steps zoom in/out,
 * C toggles comment pin placement, Escape clears active comment pin/mode,
 * `?` shows the shortcuts dialog. Ignored while typing.
 */
export function useChromeShortcuts({
  onShowShortcuts,
  onToggleCode,
  zoomEnabled = true,
}: {
  readonly onShowShortcuts?: () => void;
  readonly onToggleCode?: () => void;
  readonly zoomEnabled?: boolean;
} = {}): void {
  const showRef = useRef(onShowShortcuts);
  showRef.current = onShowShortcuts;
  const toggleCodeRef = useRef(onToggleCode);
  toggleCodeRef.current = onToggleCode;
  const zoomEnabledRef = useRef(zoomEnabled);
  zoomEnabledRef.current = zoomEnabled;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (isTypingTarget(e.target)) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key === "\\") {
        e.preventDefault();
        useEditorChromeStore.getState().togglePanel();
      } else if (mod && e.key === ".") {
        e.preventDefault();
        useEditorChromeStore.getState().toggleInspector();
      } else if (mod && e.key.toLowerCase() === "j" && toggleCodeRef.current) {
        e.preventDefault();
        toggleCodeRef.current();
      } else if (mod && zoomEnabledRef.current && e.key === "0") {
        e.preventDefault();
        useCanvasViewportStore.getState().resetZoomToFit();
      } else if (mod && zoomEnabledRef.current && e.key === "1") {
        e.preventDefault();
        useCanvasViewportStore.getState().setManualZoom(1);
      } else if (
        mod &&
        zoomEnabledRef.current &&
        (e.key === "=" || e.key === "+")
      ) {
        e.preventDefault();
        useCanvasViewportStore.getState().stepZoom("in");
      } else if (
        mod &&
        zoomEnabledRef.current &&
        (e.key === "-" || e.key === "_")
      ) {
        e.preventDefault();
        useCanvasViewportStore.getState().stepZoom("out");
      } else if (!mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "c") {
        e.preventDefault();
        useCommentUiStore.getState().toggleCommentMode();
      } else if (!mod && e.key === "Escape") {
        const commentUi = useCommentUiStore.getState();
        if (commentUi.draftPin || commentUi.activeThreadId || commentUi.isCommentMode) {
          commentUi.clearSelection();
          commentUi.setCommentMode(false);
        }
      } else if (!mod && e.key === "?" && showRef.current) {
        e.preventDefault();
        showRef.current();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);
}
