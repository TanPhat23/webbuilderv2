import type { ReactElement } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ChevronsUpDown, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  useCurrentPage,
  useCurrentProject,
} from "@/features/projects/hooks/useProjects";

interface ProjectBreadcrumbProps {
  /** Opens page navigation. */
  onNavigate?: () => void;
}

export default function ProjectBreadcrumb({
  onNavigate,
}: ProjectBreadcrumbProps): ReactElement | null {
  const { data: project } = useCurrentProject();
  const currentPage = useCurrentPage();

  if (!project) return null;

  const pageName = currentPage ? currentPage.Name || "Home" : "Select page";

  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            asChild
            variant="ghost"
            size="icon"
            className="size-8 shrink-0 text-muted-foreground hover:text-foreground"
          >
            <Link to="/dashboard" aria-label="Back to projects">
              <ArrowLeft className="size-4" />
            </Link>
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">Back to projects</TooltipContent>
      </Tooltip>

      <Separator orientation="vertical" className="mx-0.5 h-4" />

      <span
        className="max-w-[120px] truncate text-xs font-semibold tracking-tight text-foreground sm:max-w-[160px]"
        title={project.name}
      >
        {project.name}
      </span>

      <span className="text-xs text-muted-foreground/40 select-none">/</span>

      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={onNavigate}
            aria-label={`Current page: ${pageName}. Switch page`}
            className="inline-flex h-8 min-w-0 items-center gap-1.5 rounded-md border border-transparent px-2 text-xs font-medium text-muted-foreground transition-colors hover:border-border/70 hover:bg-muted/60 hover:text-foreground"
          >
            <FileText className="size-3.5 shrink-0 opacity-70" />
            <span className="max-w-[130px] truncate">{pageName}</span>
            <ChevronsUpDown className="size-3 shrink-0 opacity-50" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          Switch page <kbd className="ml-1 font-mono text-[10px] opacity-60">⌘K</kbd>
        </TooltipContent>
      </Tooltip>
    </div>
  );
}
