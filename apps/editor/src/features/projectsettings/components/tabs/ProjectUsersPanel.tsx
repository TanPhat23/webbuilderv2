import { useMemo, type ReactElement } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Settings2, ShieldCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
      toast.success("WebBuilder Built-in Auth enabled");
    },
    onError: (err: unknown) => {
      toast.error(extractUpdateErrorMessage(err));
    },
  });

  if (isLoading || !settings) {
    return (
      <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
        <Spinner className="size-4" />
        Loading authentication settings…
      </div>
    );
  }

  if (!settings.authEnabled) {
    return (
      <Card className="mx-auto max-w-2xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="size-4 text-primary" />
            Site Authentication is off
          </CardTitle>
          <CardDescription>
            Turn on authentication to let visitors sign in and create{" "}
            <code className="font-mono">admin</code>,{" "}
            <code className="font-mono">staff</code>, or{" "}
            <code className="font-mono">customer</code> accounts for protected pages
            and App Data permissions.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          {canManageSettings && (
            <Button
              type="button"
              size="sm"
              disabled={enableBuiltInAuth.isPending}
              onClick={() => enableBuiltInAuth.mutate()}
            >
              {enableBuiltInAuth.isPending ? (
                <Spinner className="mr-1.5 size-3.5" />
              ) : (
                <ShieldCheck className="mr-1.5 size-3.5" />
              )}
              Enable Built-in Auth
            </Button>
          )}
          {onOpenAuthSettings && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onOpenAuthSettings}
            >
              <Settings2 className="mr-1.5 size-3.5" />
              Open Authentication Settings
            </Button>
          )}
          {!canManageSettings && (
            <p className="w-full text-[11px] text-muted-foreground">
              Ask a project owner or admin to enable Site Authentication in Project Settings.
            </p>
          )}
        </CardContent>
      </Card>
    );
  }

  const provider = settings.authProvider ?? "webbuilder";

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/20 px-3 py-2">
        <div className="flex items-center gap-2 text-xs">
          <ShieldCheck className="size-3.5 text-primary" />
          <span className="text-muted-foreground">Provider:</span>
          <Badge variant="secondary" className="text-[11px]">
            {provider === "supabase" ? "Supabase Auth" : "WebBuilder Built-in"}
          </Badge>
        </div>
        {onOpenAuthSettings && (
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={onOpenAuthSettings}
          >
            <Settings2 className="mr-1 size-3.5" />
            Auth settings
          </Button>
        )}
      </div>

      {provider === "supabase" ? (
        <SupabaseUsersManager
          projectId={projectId}
          supabaseUrl={settings.supabaseUrl ?? ""}
          disabled={!canManageSettings}
        />
      ) : (
        <SiteUsersManager
          projectId={projectId}
          disabled={!canManageSiteUsers}
        />
      )}
    </div>
  );
}
