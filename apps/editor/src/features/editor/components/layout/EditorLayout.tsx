import React, { useEffect, useState } from "react";
import { PanelRightOpen } from "lucide-react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { useEditorContext } from "@/features/editor/context/EditorContext";
import { useTranslation } from "@/features/i18n";
import { useCanvasViewportStore } from "@/features/editor/store/canvas-viewport-store";
import { useCommentUiStore } from "@/features/editor/store/element-comment-store";
import { useEditorChromeStore } from "@/features/editor/store/editor-chrome-store";
import { ElementCommentsPanel } from "../comments/ElementCommentsPanel";
import Inspector from "../sidebar/Inspector";
import ShortcutsDialog from "../editor/ShortcutsDialog";
import EditorTopBar from "../topbar/EditorTopBar";
import EditorRail from "./EditorRail";
import EditorPanel from "./EditorPanel";
import { railItem } from "./railItems";
import { useChromeShortcuts } from "./useChromeShortcuts";

const OVERLAY_EDGE_GAP_PX = 12;
const INSPECTOR_WIDTH_PX = 280;
const COMMENTS_WIDTH_PX = 320;

/**
 * Editor frame: top bar, then rail · panel · canvas · inspector.
 * Panel visibility lives in `useEditorChromeStore`.
 */
export default function EditorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const { editingMode, mode, projectId, setMode, setEditingMode } = useEditorContext();
  const activePanel = useEditorChromeStore((s) => s.activePanel);
  const panelOpen = useEditorChromeStore((s) => s.panelOpen);
  const inspectorOpen = useEditorChromeStore((s) => s.inspectorOpen);
  const codePanelOpen = useEditorChromeStore((s) => s.codePanelOpen);
  const codeInspectorOpen = useEditorChromeStore((s) => s.codeInspectorOpen);
  const codeOverlayWidth = useEditorChromeStore((s) => s.codeOverlayWidth);
  const setCodeFocus = useEditorChromeStore((s) => s.setCodeFocus);
  const toggleInspector = useEditorChromeStore((s) => s.toggleInspector);
  const commentsOpen = useCommentUiStore((s) => s.sidebarOpen);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const isCodeMode = editingMode === "code";

  // Rehydrate after mount so the first client render matches the server.
  // `persist` is absent when storage is unavailable (e.g. blocked cookies).
  useEffect(() => {
    void Promise.resolve(useEditorChromeStore.persist?.rehydrate()).finally(() => {
      setHydrated(true);
    });
  }, []);

  useEffect(() => {
    setCodeFocus(isCodeMode);
    return () => {
      setCodeFocus(false);
    };
  }, [isCodeMode, setCodeFocus]);

  useChromeShortcuts({
    onShowShortcuts: () => setShortcutsOpen(true),
    zoomEnabled: mode !== "cms",
    onToggleCode:
      mode !== "cms"
        ? () => {
            if (isCodeMode) {
              setEditingMode("visual");
            } else {
              setMode("editor");
              setEditingMode("code");
            }
          }
        : undefined,
  });

  // Left rail stays visible in Code mode so Project Settings & quick peeks stay one click away.
  const showRail = mode !== "cms";
  const showPanel = showRail && (isCodeMode ? codePanelOpen : panelOpen);
  // Wireframe is about structure, not styling: the inspector stays hidden.
  const showInspector = showRail && mode !== "wireframe";
  const isInspectorVisible = isCodeMode ? codeInspectorOpen : inspectorOpen;

  // Keep live floating overlay insets updated and re-fit the frame inside the
  // unobstructed stage whenever the user is in fit zoom mode so panels (Insert,
  // Code, Inspector, Comments) never clip the left or right edge of the canvas.
  useEffect(() => {
    const leftPanelWidth = showPanel ? (railItem(activePanel).width ?? 240) + OVERLAY_EDGE_GAP_PX : 0;
    const codeWidth = isCodeMode ? codeOverlayWidth + OVERLAY_EDGE_GAP_PX : 0;
    const left = Math.max(leftPanelWidth, codeWidth);
    const right = commentsOpen
      ? COMMENTS_WIDTH_PX + OVERLAY_EDGE_GAP_PX
      : showInspector && isInspectorVisible
        ? INSPECTOR_WIDTH_PX + OVERLAY_EDGE_GAP_PX
        : 0;

    const viewportStore = useCanvasViewportStore.getState();
    viewportStore.setOverlayInsets({ left, right });

    if (hydrated && viewportStore.zoomMode === "fit") {
      viewportStore.resetZoomToFit();
    }
  }, [
    hydrated,
    showPanel,
    activePanel,
    isCodeMode,
    codeOverlayWidth,
    commentsOpen,
    showInspector,
    isInspectorVisible,
  ]);

  return (
    <TooltipProvider>
      {/* Pinned to the viewport: the document behind it may still scroll
          (global CSS sets body overflow-y: auto), which used to drag the
          editor up and leave an empty strip below it. */}
      <div className="fixed inset-0 flex flex-col overflow-hidden bg-background text-foreground">
        <EditorTopBar
          projectId={projectId ?? ""}
          onShowShortcuts={() => setShortcutsOpen(true)}
        />
        <div className="flex min-h-0 flex-1">
          {showRail && <EditorRail />}
          <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
            {/* Full-bleed isolated stage: floating panels sit above it and never resize the iframe. */}
            <main className="relative isolate z-0 min-w-0 flex-1 overflow-hidden">
              {children}
            </main>
            {showPanel && <EditorPanel />}
            {showInspector && !isInspectorVisible && (
              <Button
                variant="outline"
                size="icon"
                aria-label={t("editor.layout.showInspector")}
                onClick={toggleInspector}
                className="absolute right-3 top-3 z-30 h-7 w-7 bg-card/95 shadow-md backdrop-blur-sm"
              >
                <PanelRightOpen className="h-3.5 w-3.5" />
              </Button>
            )}
            {showInspector && isInspectorVisible && <Inspector />}
            <ElementCommentsPanel />
          </div>
        </div>
      </div>
      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </TooltipProvider>
  );
}
