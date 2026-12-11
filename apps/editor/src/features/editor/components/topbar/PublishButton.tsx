import type { ReactElement } from "react";
import { ChevronDown, Copy, ExternalLink, Globe, GlobeLock, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  useCurrentProject,
  usePublishProject,
} from "@/features/projects/hooks/useProjects";
import { useEditorPermissions } from "@/features/editor/hooks/useEditorPermissions";

interface PublishButtonProps {
  readonly projectId: string;
  readonly liveSiteUrl?: string | null;
}

/** Publish / Live status menu; hidden for users without the publish permission. */
export default function PublishButton({
  projectId,
  liveSiteUrl,
}: PublishButtonProps): ReactElement | null {
  const { data: project } = useCurrentProject();
  const { canPublishProject } = useEditorPermissions(projectId);
  const publish = usePublishProject();

  if (!project || !canPublishProject) return null;

  const published = project.published;

  if (!published) {
    return (
      <Button
        type="button"
        size="sm"
        disabled={publish.isPending}
        onClick={() => publish.mutate({ projectId, publish: true })}
        className="h-8 gap-1.5 px-3 text-xs font-medium"
      >
        {publish.isPending ? (
          <Loader2 data-icon="inline-start" className="animate-spin" />
        ) : (
          <Globe data-icon="inline-start" />
        )}
        Publish
      </Button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={publish.isPending}
          className="h-8 gap-2 px-2.5 text-xs font-medium"
        >
          {publish.isPending ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
            </span>
          )}
          <span>Live</span>
          <ChevronDown className="size-3.5 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {liveSiteUrl && (
          <>
            <DropdownMenuGroup>
              <DropdownMenuItem asChild>
                <a href={liveSiteUrl} target="_blank" rel="noreferrer">
                  <ExternalLink />
                  Open live site
                </a>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => {
                  void navigator.clipboard?.writeText(liveSiteUrl);
                  toast.success("Live URL copied");
                }}
              >
                <Copy />
                Copy live URL
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuGroup>
          <DropdownMenuItem
            variant="destructive"
            disabled={publish.isPending}
            onSelect={() => publish.mutate({ projectId, publish: false })}
          >
            <GlobeLock />
            Unpublish site
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
