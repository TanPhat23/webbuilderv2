import React, { useEffect, useState } from "react";
import { PanelRightOpen } from "lucide-react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { useEditorContext } from "@/features/editor/context/EditorContext";
import { useEditorChromeStore } from "@/features/editor/store/editor-chrome-store";
import { ElementCommentsPanel } from "../comments/ElementCommentsPanel";
import Inspector from "../sidebar/Inspector";
import ShortcutsDialog from "../editor/ShortcutsDialog";
import EditorTopBar from "../topbar/EditorTopBar";
import EditorRail from "./EditorRail";
import EditorPanel from "./EditorPanel";
import { useChromeShortcuts } from "./useChromeShortcuts";

/**
 * Editor frame: top bar, then rail · panel · canvas · inspector.
 * Panel visibility lives in `useEditorChromeStore`.
 */
export default function EditorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { editingMode, mode, projectId, setMode, setEditingMode } = useEditorContext();
  const panelOpen = useEditorChromeStore((s) => s.panelOpen);
  const inspectorOpen = useEditorChromeStore((s) => s.inspectorOpen);
  const codePanelOpen = useEditorChromeStore((s) => s.codePanelOpen);
  const codeInspectorOpen = useEditorChromeStore((s) => s.codeInspectorOpen);
  const setCodeFocus = useEditorChromeStore((s) => s.setCodeFocus);
  const toggleInspector = useEditorChromeStore((s) => s.toggleInspector);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const isCodeMode = editingMode === "code";

  // Rehydrate after mount so the first client render matches the server.
  // `persist` is absent when storage is unavailable (e.g. blocked cookies).
  useEffect(() => {
    void useEditorChromeStore.persist?.rehydrate();
  }, []);

  useEffect(() => {
    setCodeFocus(isCodeMode);
    return () => {
      setCodeFocus(false);
    };
  }, [isCodeMode, setCodeFocus]);

  useChromeShortcuts({
    onShowShortcuts: () => setShortcutsOpen(true),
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
          {showPanel && <EditorPanel />}
          <main className="relative min-w-0 flex-1 overflow-hidden">
            {children}
            {showInspector && !isInspectorVisible && (
              <Button
                variant="outline"
                size="icon"
                aria-label="Show inspector"
                onClick={toggleInspector}
                className="absolute right-3 top-3 z-30 h-7 w-7 bg-card"
              >
                <PanelRightOpen className="h-3.5 w-3.5" />
              </Button>
            )}
          </main>
          {showInspector && isInspectorVisible && <Inspector />}
          <ElementCommentsPanel />
        </div>
      </div>
      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </TooltipProvider>
  );
}
