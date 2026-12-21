import { Suspense } from "react";
import { PanelLeftClose } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEditorChromeStore, type RailId } from "@/features/editor/store/editor-chrome-store";
import { useTranslation } from "@/features/i18n";
import { railItem } from "./railItems";

const PANEL_LABEL_KEYS: Readonly<Record<RailId, string>> = {
  insert: "editor.rail.insert",
  layers: "editor.rail.layers",
  pages: "editor.rail.pages",
  components: "editor.rail.components",
  assets: "editor.rail.assets",
  cms: "editor.rail.data",
  logic: "editor.rail.logic",
  history: "editor.rail.history",
  ai: "editor.rail.aiAssistant",
};

function PanelFallback() {
  return (
    <div className="flex items-center justify-center py-8">
      <div className="h-4 w-4 animate-spin rounded-full border-2 border-muted-foreground border-t-transparent" />
    </div>
  );
}

export default function EditorPanel() {
  const { t } = useTranslation();
  const activePanel = useEditorChromeStore((s) => s.activePanel);
  const closePanel = useEditorChromeStore((s) => s.closePanel);
  const codeFocus = useEditorChromeStore((s) => s.codeFocus);
  const item = railItem(activePanel);
  const label = t(PANEL_LABEL_KEYS[item.id]);

  return (
    <aside
      aria-label={label}
      style={{ width: item.width ?? 240 }}
      className={
        codeFocus
          ? "absolute left-3 top-3 bottom-3 z-40 flex max-w-[calc(100%-24px)] flex-col overflow-hidden rounded-xl border border-border bg-card/95 shadow-xl backdrop-blur-sm"
          : "absolute left-3 top-3 bottom-3 z-30 flex max-w-[calc(100%-24px)] flex-col overflow-hidden rounded-xl border border-border bg-card/95 shadow-xl backdrop-blur-sm"
      }
    >
      {!item.bare && (
        <div className="flex h-10 shrink-0 items-center justify-between border-b border-border pl-3 pr-1.5">
          <span className="flex items-center gap-2 text-xs font-semibold">
            <item.icon className="h-3.5 w-3.5 text-muted-foreground" />
            {label}
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 text-muted-foreground"
            aria-label={t("editor.panel.collapse")}
            onClick={closePanel}
          >
            <PanelLeftClose className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
      <div className={item.selfScroll ? "min-h-0 flex-1 overflow-hidden" : "min-h-0 flex-1 overflow-y-auto"}>
        <Suspense fallback={<PanelFallback />}>{item.render()}</Suspense>
      </div>
    </aside>
  );
}
