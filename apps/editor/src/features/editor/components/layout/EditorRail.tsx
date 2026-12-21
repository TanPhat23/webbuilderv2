import { Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import { useEditorContext } from "@/features/editor/context/EditorContext";
import { useEditorChromeStore } from "@/features/editor/store/editor-chrome-store";
import { RAIL_ITEMS, type RailItem } from "./railItems";
import { useTranslation } from "@/features/i18n";
import type { RailId } from "@/features/editor/store/editor-chrome-store";

const RAIL_LABEL_KEYS: Readonly<Record<RailId, string>> = {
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

function RailButton({ item }: { item: RailItem }) {
  const { t } = useTranslation();
  const label = t(RAIL_LABEL_KEYS[item.id] ?? item.label);
  const active = useEditorChromeStore(
    (s) => (s.codeFocus ? s.codePanelOpen : s.panelOpen) && s.activePanel === item.id,
  );
  const selectPanel = useEditorChromeStore((s) => s.selectPanel);
  const Icon = item.icon;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={label}
          aria-pressed={active}
          onClick={() => selectPanel(item.id)}
          className={cn(
            "relative h-8 w-8 text-muted-foreground hover:text-foreground",
            active &&
              "bg-accent text-foreground before:absolute before:-left-[7px] before:top-1.5 before:bottom-1.5 before:w-0.5 before:rounded-full before:bg-foreground",
          )}
        >
          <Icon className="h-4 w-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

export default function EditorRail() {
  const { t } = useTranslation();
  const { projectId } = useEditorContext();
  const settingsOpen = useEditorChromeStore((s) => s.settingsOpen);
  const setSettingsOpen = useEditorChromeStore((s) => s.setSettingsOpen);
  const main = RAIL_ITEMS.filter((i) => i.group === "main");
  const tools = RAIL_ITEMS.filter((i) => i.group === "tools");

  return (
    <nav
      aria-label={t("editor.rail.ariaLabel")}
      className="flex w-[46px] shrink-0 flex-col items-center gap-1 border-r border-border bg-card py-2"
    >
      {main.map((item) => (
        <RailButton key={item.id} item={item} />
      ))}
      <div className="my-1 h-px w-5 bg-border" />
      {tools.map((item) => (
        <RailButton key={item.id} item={item} />
      ))}
      <span className="flex-1" />
      {projectId && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("editor.rail.projectSettings")}
              aria-pressed={settingsOpen}
              onClick={() => setSettingsOpen(true)}
              className={cn(
                "relative h-8 w-8 text-muted-foreground hover:text-foreground",
                settingsOpen &&
                  "bg-accent text-foreground before:absolute before:-left-[7px] before:top-1.5 before:bottom-1.5 before:w-0.5 before:rounded-full before:bg-foreground",
              )}
            >
              <Settings className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right">{t("editor.rail.projectSettings")}</TooltipContent>
        </Tooltip>
      )}
    </nav>
  );
}
