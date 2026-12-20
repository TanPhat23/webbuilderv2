import { useMemo, type ReactElement } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Settings2, ShieldCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Permission } from "@/features/auth/constants/rbac";
import {
  getProjectById,
  updateProject as updateProjectServer,
} from "@/features/projects/api/project.api";
import { useProjectPermissions } from "@/features/projects/hooks/useProjectPermissions";
import { projectKeys } from "@/features/projects/hooks/useProjects";
import {
  extractProjectSettings,
  extractUpdateErrorMessage,
} from "../../utils/projectSettingsState";
import { SiteUsersManager } from "./SiteUsersManager";
import { SupabaseUsersManager } from "./SupabaseUsersManager";

export interface ProjectUsersPanelProps {
  readonly projectId: string;
  readonly onOpenAuthSettings?: () => void;
}

export function ProjectUsersPanel({
  projectId,
  onOpenAuthSettings,
}: ProjectUsersPanelProps): ReactElement {
  const queryClient = useQueryClient();
  const permissions = useProjectPermissions(projectId || null);

  const { data: project, isLoading } = useQuery({
    queryKey: projectKeys.detail(projectId),
    queryFn: () => getProjectById({ data: { projectId } }),
    enabled: Boolean(projectId),
  });

  const settings = useMemo(
    () => (project ? extractProjectSettings(project) : null),
    [project],
  );

  const canManageSiteUsers =
    !permissions.isLoading && permissions.hasPermission(Permission.CMS_EDIT);
  const canManageSettings =
    !permissions.isLoading &&
    permissions.hasPermission(Permission.PROJECT_SETTINGS);

  const enableBuiltInAuth = useMutation({
    mutationFn: () =>
      updateProjectServer({
        data: {
          projectId,
          updates: {
            authConfig: {
              provider: "webbuilder",
              loginPath: "/login",
              afterLoginPath: "/",
              resetPasswordPath: "/reset-password",
            },
          },
        },
      }),
    onSuccess: (updatedProject) => {
      queryClient.setQueryData(projectKeys.detail(projectId), updatedProject);
      void queryClient.invalidateQueries({
        queryKey: projectKeys.userProjects(),
      });
      toast.success("Built-in Auth enabled");
    },
    onError: (err: unknown) => {
      toast.error(extractUpdateErrorMessage(err));
    },
  });

  if (isLoading || !settings) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-xs text-muted-foreground">
        <Spinner className="size-4" />
        Loading authentication settings…
      </div>
    );
  }

  if (!settings.authEnabled) {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center gap-4 rounded-xl border border-dashed border-border bg-muted/15 px-6 py-12 text-center">
        <div className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Users className="size-5" />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold text-foreground">
            Turn on sign-in for your site
          </h3>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Enable authentication to create <code className="font-mono">admin</code>,{" "}
            <code className="font-mono">staff</code>, or{" "}
            <code className="font-mono">customer</code> accounts for protected pages
            and data rules.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {canManageSettings && (
            <Button
              type="button"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              disabled={enableBuiltInAuth.isPending}
              onClick={() => enableBuiltInAuth.mutate()}
            >
              {enableBuiltInAuth.isPending ? (
                <Spinner className="size-3.5" />
              ) : (
                <ShieldCheck className="size-3.5" />
              )}
              Enable Built-in Auth
            </Button>
          )}
          {onOpenAuthSettings && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              onClick={onOpenAuthSettings}
            >
              <Settings2 className="size-3.5" />
              Auth settings
            </Button>
          )}
        </div>
        {!canManageSettings && (
          <p className="text-[11px] text-muted-foreground">
            Ask a project owner or admin to enable authentication in Project Settings.
          </p>
        )}
      </div>
    );
  }

  const provider = settings.authProvider ?? "webbuilder";

  return (
    <div className="mx-auto w-full max-w-5xl">
      {provider === "supabase" ? (
        <SupabaseUsersManager
          projectId={projectId}
          supabaseUrl={settings.supabaseUrl ?? ""}
          disabled={!canManageSettings}
          onOpenAuthSettings={onOpenAuthSettings}
        />
      ) : (
        <SiteUsersManager
          projectId={projectId}
          disabled={!canManageSiteUsers}
          onOpenAuthSettings={onOpenAuthSettings}
        />
      )}
    </div>
  );
}
