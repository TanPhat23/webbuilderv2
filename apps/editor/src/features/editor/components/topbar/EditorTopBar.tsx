import { useCallback, useEffect, useState, type ReactElement } from "react";
import { Code2, HelpCircle, Loader2, Play } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { PageNavigationCommand } from "../editor/PageNavigationCommand";
import ProjectBreadcrumb from "../editor/header/ProjectBreadcrumb";
import ViewportControls from "../editor/header/ViewportControls";
import EventModeToggle from "../editor/EventModeToggle";
import CollaboratorIndicator from "../editor/CollaboratorIndicator";
import CollaborationButton from "../editor/CollaborationButton";
import ModeSwitch from "./ModeSwitch";
import CommentsToggle from "./CommentsToggle";
import PublishButton from "./PublishButton";
import { useEditorContext } from "@/features/editor/context/EditorContext";
import { toSurface } from "@/features/editor/lib/editor-surface";
import { useCurrentPage, useProject } from "@/features/projects/hooks/useProjects";
import { useDynamicPagePreview } from "@/features/editor/hooks/useDynamicPagePreview";
import { buildPublicSiteUrl } from "@webbuilder/site-runtime/routing";
import { createPreviewLaunchUrl } from "@/features/preview/api/preview-ticket.api";
import { errorMessage } from "@webbuilder/site-runtime/api-error";
import { LanguageSwitcher, useTranslation } from "@/features/i18n";

interface EditorTopBarProps {
  readonly projectId: string;
  readonly onShowShortcuts: () => void;
}

export default function EditorTopBar({
  projectId,
  onShowShortcuts,
}: EditorTopBarProps): ReactElement {
  const { t } = useTranslation();
  const { mode, editingMode, setEditingMode } = useEditorContext();
  const surface = toSurface(mode, editingMode);
  const isCodeOpen = surface === "code";
  const showCodeToggle = surface === "design" || surface === "code";
  const showCanvasControls = surface === "design" || surface === "code";
  const showEventToggle = surface === "design" || surface === "code";
  const showCommentControls = surface === "design" || surface === "code" || surface === "wireframe";

  const currentPage = useCurrentPage();
  const { previewPath } = useDynamicPagePreview();
  const { data: project } = useProject(projectId);
  const isMaster = currentPage?.Type === "cp";
  const liveSiteUrl =
    project?.published && project.subdomain
      ? buildPublicSiteUrl(project.subdomain, previewPath)
      : null;
  const [navOpen, setNavOpen] = useState(false);
  const [openingPreview, setOpeningPreview] = useState(false);

  const handleOpenPreview = useCallback(async (): Promise<void> => {
    if (openingPreview) return;
    setOpeningPreview(true);
    const previewTab = window.open("about:blank", "_blank");
    try {
      const { url } = await createPreviewLaunchUrl({
        data: { projectId, path: previewPath },
      });
      if (previewTab && !previewTab.closed) {
        previewTab.opener = null;
        previewTab.location.replace(url);
      } else {
        window.open(url, "_blank", "noopener,noreferrer");
      }
    } catch (error: unknown) {
      if (previewTab && !previewTab.closed) {
        previewTab.close();
      }
      toast.error(errorMessage(error, t("editor.topbar.previewError")));
    } finally {
      setOpeningPreview(false);
    }
  }, [openingPreview, previewPath, projectId, t]);

  // Cmd/Ctrl+K opens page navigation.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setNavOpen((open) => !open);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <header className="relative z-40 flex h-12 shrink-0 items-center gap-3 border-b border-border/80 bg-card/95 px-3 backdrop-blur-xs">
      {/* Left: Back to projects + Project / Page switcher */}
      <div className="flex min-w-0 flex-1 items-center">
        <ProjectBreadcrumb onNavigate={() => setNavOpen(true)} />
      </div>

      {/* Center: Mode switcher + Design-only viewport controls */}
      <div className="flex shrink-0 items-center gap-2">
        <ModeSwitch />
        {showCanvasControls && <ViewportControls />}
      </div>

      {/* Right: Contextual tools + Collaborators + Preview & Live/Publish */}
      <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
        {showEventToggle && <EventModeToggle />}
        {showCommentControls && <CommentsToggle />}

        {showCodeToggle && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant={isCodeOpen ? "secondary" : "ghost"}
                size="sm"
                aria-label={t("editor.topbar.toggleCodeAria")}
                aria-pressed={isCodeOpen}
                onClick={() => setEditingMode(isCodeOpen ? "visual" : "code")}
                className="h-8 gap-1.5 px-2.5 font-mono text-xs font-medium"
              >
                <Code2 className="size-3.5" />
                <span className="hidden lg:inline">{t("editor.topbar.code")}</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">
              {isCodeOpen ? t("editor.topbar.closeCode") : t("editor.topbar.toggleCode")}{" "}
              <kbd className="ml-1 font-mono text-[10px] opacity-60">⌘J</kbd>
            </TooltipContent>
          </Tooltip>
        )}

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("editor.topbar.shortcutsAria")}
              onClick={onShowShortcuts}
              className="size-8 text-muted-foreground hover:text-foreground"
            >
              <HelpCircle className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {t("editor.topbar.shortcuts")} <kbd className="ml-1 font-mono text-[10px] opacity-60">?</kbd>
          </TooltipContent>
        </Tooltip>

        <LanguageSwitcher className="h-8 text-xs" />

        <Separator orientation="vertical" className="mx-1 h-4" />

        <CollaboratorIndicator projectId={projectId} />
        <CollaborationButton projectId={projectId} />

        {!isMaster && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={openingPreview}
            onClick={() => void handleOpenPreview()}
            className="h-8 gap-1.5 px-2.5 text-xs font-medium"
          >
            {openingPreview ? (
              <Loader2 data-icon="inline-start" className="animate-spin" />
            ) : (
              <Play data-icon="inline-start" />
            )}
            {t("editor.topbar.preview")}
          </Button>
        )}

        <PublishButton projectId={projectId} liveSiteUrl={isMaster ? null : liveSiteUrl} />
      </div>

      <PageNavigationCommand open={navOpen} setOpen={setNavOpen} />
    </header>
  );
}
