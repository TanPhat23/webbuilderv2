import type { ReactElement } from "react";
import { MessageSquare, MessageSquarePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useProjectComments } from "@/features/comments/hooks/useProjectComments";
import { useEditorContext } from "@/features/editor/context/EditorContext";
import { useCommentUiStore } from "@/features/editor/store/element-comment-store";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import { useTranslation } from "@/features/i18n";

export default function CommentsToggle(): ReactElement {
  const { t } = useTranslation();
  const { projectId } = useEditorContext();
  const isCommentMode = useCommentUiStore((s) => s.isCommentMode);
  const toggleCommentMode = useCommentUiStore((s) => s.toggleCommentMode);
  const sidebarOpen = useCommentUiStore((s) => s.sidebarOpen);
  const toggleSidebar = useCommentUiStore((s) => s.toggleSidebar);
  const { openCount } = useProjectComments(projectId ?? "");

  return (
    <div className="flex items-center gap-0.5">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={toggleCommentMode}
            aria-pressed={isCommentMode}
            aria-label={t("editor.comments.dropPinAria")}
            className={cn(
              "h-7 w-7 p-0 transition-colors",
              isCommentMode
                ? "bg-primary text-primary-foreground hover:bg-primary/90"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          {t("editor.comments.addPin")} <kbd className="ml-1 font-mono text-[10px] opacity-60">C</kbd>
        </TooltipContent>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={toggleSidebar}
            aria-pressed={sidebarOpen}
            aria-label={t("editor.comments.toggleSidebarAria")}
            className={cn(
              "relative h-7 gap-1 px-1.5 transition-colors",
              sidebarOpen
                ? "bg-primary/10 text-primary hover:bg-primary/15"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            {openCount > 0 && (
              <span className="rounded-full bg-primary px-1 text-[10px] font-bold leading-4 text-primary-foreground">
                {openCount > 99 ? "99+" : openCount}
              </span>
            )}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          {sidebarOpen ? t("editor.comments.hidePanel") : t("editor.comments.showPanel")}
        </TooltipContent>
      </Tooltip>
    </div>
  );
}
