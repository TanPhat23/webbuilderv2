import { useMemo, useState, type ComponentType, type ReactElement, type ReactNode } from "react";
import { useParams } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Braces,
  Code2,
  Layers,
  Lock,
  Palette,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Type,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Permission } from "@/features/auth/constants/rbac";
import { useTranslation } from "@/features/i18n";
import {
  getProjectById,
  updateProject as updateProjectServer,
} from "@/features/projects/api/project.api";
import { useProjectPermissions } from "@/features/projects/hooks/useProjectPermissions";
import { projectKeys } from "@/features/projects/hooks/useProjects";
import type { ProjectUpdateFields } from "@/features/projects/schema/project";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import { showErrorToast, showSuccessToast } from "@/utils/errors/errorToast";
import type { ColorScheme } from "../utils/designSystemUtils";
import {
  areProjectSettingsEqual,
  buildProjectUpdatePayload,
  extractProjectSettings,
  extractUpdateErrorMessage,
  INITIAL_PROJECT_SETTINGS_STATE,
  type ProjectSettingsState,
} from "../utils/projectSettingsState";
import { ProjectPreview } from "./ProjectPreview";
import { AuthTab } from "./tabs/AuthTab";
import { ColorsTab } from "./tabs/ColorsTab";
import { CustomCssTab } from "./tabs/CustomCssTab";
import { GeneralTab } from "./tabs/GeneralTab";
import { LayoutTab } from "./tabs/LayoutTab";
import { TokensMcpTab } from "./tabs/TokensMcpTab";
import { TypographyTab } from "./tabs/TypographyTab";
import {
  validateSupabaseAnonKey,
  validateSupabaseUrl,
} from "@webbuilder/site-runtime/auth";

export type SettingsTabId =
  | "general"
  | "auth"
  | "tokens"
  | "colors"
  | "typography"
  | "layout"
  | "css";

interface SettingsNavItem {
  readonly value: SettingsTabId;
  readonly label: string;
  readonly description: string;
  readonly icon: ComponentType<{ readonly className?: string }>;
}

interface SettingsNavGroup {
  readonly heading: string;
  readonly items: readonly SettingsNavItem[];
}

const SETTINGS_NAV_GROUPS: readonly SettingsNavGroup[] = [
  {
    heading: "projectSettings.group.project",
    items: [
      {
        value: "general",
        label: "projectSettings.nav.general",
        description: "projectSettings.nav.generalDesc",
        icon: SlidersHorizontal,
      },
      {
        value: "auth",
        label: "projectSettings.nav.auth",
        description: "projectSettings.nav.authDesc",
        icon: ShieldCheck,
      },
      {
        value: "tokens",
        label: "projectSettings.nav.tokens",
        description: "projectSettings.nav.tokensDesc",
        icon: Braces,
      },
    ],
  },
  {
    heading: "projectSettings.group.appearance",
    items: [
      {
        value: "colors",
        label: "projectSettings.nav.colors",
        description: "projectSettings.nav.colorsDesc",
        icon: Palette,
      },
      {
        value: "typography",
        label: "projectSettings.nav.typography",
        description: "projectSettings.nav.typographyDesc",
        icon: Type,
      },
      {
        value: "layout",
        label: "projectSettings.nav.layout",
        description: "projectSettings.nav.layoutDesc",
        icon: Layers,
      },
      {
        value: "css",
        label: "projectSettings.nav.css",
        description: "projectSettings.nav.cssDesc",
        icon: Code2,
      },
    ],
  },
];

const ALL_SETTINGS_ITEMS: readonly SettingsNavItem[] = SETTINGS_NAV_GROUPS.flatMap(
  (group) => group.items,
);

const APPEARANCE_TABS: ReadonlySet<SettingsTabId> = new Set([
  "colors",
  "typography",
  "layout",
  "css",
]);

function ProjectSettingsSkeleton({
  embedded = false,
}: {
  readonly embedded?: boolean;
}): ReactElement {
  return (
    <div className={cn("bg-background", embedded ? "flex h-full flex-col" : "min-h-screen")}>
      <div className="border-b border-border bg-card px-6 py-3.5">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-6 w-48" />
          </div>
          <Skeleton className="h-9 w-32" />
        </div>
      </div>
      <div className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-6 p-6 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-5">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-[460px] w-full rounded-xl" />
        </div>
        <div className="lg:col-span-7">
          <Skeleton className="h-[560px] w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export interface ProjectSettingsProps {
  readonly projectId?: string;
  readonly embedded?: boolean;
  readonly initialTab?: SettingsTabId;
  readonly mcpConnectPanel?: ReactNode;
  readonly onClose?: () => void;
}

export function ProjectSettings({
  projectId: projectIdProp,
  embedded = false,
  initialTab = "general",
  mcpConnectPanel,
  onClose,
}: ProjectSettingsProps = {}): ReactElement {
  const params = useParams({ strict: false });
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const routeProjectId = typeof params.id === "string" ? params.id : "";
  const projectId = projectIdProp ?? routeProjectId;

  const [draft, setDraft] = useState<{
    readonly projectId: string;
    readonly state: ProjectSettingsState;
  } | null>(null);
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);

  const { data: project, isLoading } = useQuery({
    queryKey: projectKeys.detail(projectId),
    queryFn: () => getProjectById({ data: { projectId } }),
    enabled: !!projectId,
  });

  const savedState = useMemo<ProjectSettingsState>(
    () => (project ? extractProjectSettings(project) : INITIAL_PROJECT_SETTINGS_STATE),
    [project],
  );

  const state =
    draft !== null && draft.projectId === projectId ? draft.state : savedState;

  const updateState = (
    updater: (prev: ProjectSettingsState) => ProjectSettingsState,
  ): void => {
    setDraft((currentDraft) => {
      const base =
        currentDraft !== null && currentDraft.projectId === projectId
          ? currentDraft.state
          : savedState;
      return { projectId, state: updater(base) };
    });
  };

  const permissions = useProjectPermissions(projectId || null);
  const canEdit = !permissions.isLoading && permissions.canEdit;
  const canPublish = !permissions.isLoading && permissions.canPublish;
  const canManageSubdomain =
    !permissions.isLoading &&
    permissions.hasPermission(Permission.PROJECT_SETTINGS);
  const canManageSiteUsers =
    !permissions.isLoading &&
    permissions.hasPermission(Permission.CMS_EDIT);
  const isReadOnly = !permissions.isLoading && !permissions.canEdit;

  const updateProjectMutation = useMutation({
    mutationFn: (updatedProject: ProjectUpdateFields & { id: string }) => {
      const { id, ...updates } = updatedProject;
      return updateProjectServer({ data: { projectId: id, updates } });
    },
    onSuccess: (updatedProject) => {
      setDraft(null);
      queryClient.setQueryData(projectKeys.detail(projectId), updatedProject);
      void queryClient.invalidateQueries({
        queryKey: projectKeys.userProjects(),
      });
      showSuccessToast("Project settings saved");
    },
    onError: (error: unknown) => {
      const message = extractUpdateErrorMessage(error);
      showErrorToast(message);
    },
  });

  const isDirty = !areProjectSettingsEqual(state, savedState);

  const handleColorChange = (key: keyof ColorScheme, value: string): void => {
    updateState((prev) => ({
      ...prev,
      selectedColors: { ...prev.selectedColors, [key]: value },
    }));
  };

  const handleReset = (): void => {
    setDraft(null);
  };

  const handleSave = (): void => {
    if (!projectId || !canEdit) return;
    if (state.projectName.trim().length === 0) {
      showErrorToast("Project name is required");
      return;
    }
    if (
      state.authEnabled &&
      (state.authProvider ?? "webbuilder") === "supabase" &&
      canManageSubdomain
    ) {
      const checkedUrl = validateSupabaseUrl(state.supabaseUrl ?? "");
      if (!checkedUrl.valid) {
        showErrorToast(checkedUrl.error);
        return;
      }
      const checkedKey = validateSupabaseAnonKey(state.supabaseAnonKey ?? "");
      if (!checkedKey.valid) {
        showErrorToast(checkedKey.error);
        return;
      }
    }

    const payload = buildProjectUpdatePayload({
      projectId,
      existingHeader: project?.header,
      state,
      permissions: {
        canPublish,
        canManageSettings: canManageSubdomain,
      },
    });
    updateProjectMutation.mutate(payload);
  };

  if (isLoading) {
    return <ProjectSettingsSkeleton embedded={embedded} />;
  }

  const showPreview = APPEARANCE_TABS.has(activeTab);
  const activeItem =
    ALL_SETTINGS_ITEMS.find((item) => item.value === activeTab) ??
    ALL_SETTINGS_ITEMS[0];

  const renderActiveContent = (): ReactElement => {
    switch (activeTab) {
      case "general":
        return (
          <GeneralTab
            projectName={state.projectName}
            projectDescription={state.projectDescription}
            isPublished={state.isPublished}
            subdomain={state.subdomain}
            canEdit={canEdit}
            canPublish={canPublish}
            canManageSubdomain={canManageSubdomain}
            onProjectNameChange={(projectName) =>
              updateState((prev) => ({ ...prev, projectName }))
            }
            onProjectDescriptionChange={(projectDescription) =>
              updateState((prev) => ({ ...prev, projectDescription }))
            }
            onPublishedChange={(isPublished) =>
              updateState((prev) => ({ ...prev, isPublished }))
            }
            onSubdomainChange={(subdomain) =>
              updateState((prev) => ({ ...prev, subdomain }))
            }
          />
        );
      case "colors":
        return (
          <ColorsTab
            selectedColors={state.selectedColors}
            disabled={!canEdit}
            onColorChange={handleColorChange}
            onPresetSelect={(colors) =>
              updateState((prev) => ({ ...prev, selectedColors: colors }))
            }
          />
        );
      case "typography":
        return (
          <TypographyTab
            fontFamily={state.fontFamily}
            letterTracking={state.letterTracking}
            disabled={!canEdit}
            onFontFamilyChange={(fontFamily) =>
              updateState((prev) => ({ ...prev, fontFamily }))
            }
            onLetterTrackingChange={(letterTracking) =>
              updateState((prev) => ({ ...prev, letterTracking }))
            }
          />
        );
      case "layout":
        return (
          <LayoutTab
            spacing={state.spacing}
            borderRadius={state.borderRadius}
            shadowStyle={state.shadowStyle}
            disabled={!canEdit}
            onSpacingChange={(spacing) =>
              updateState((prev) => ({ ...prev, spacing }))
            }
            onBorderRadiusChange={(borderRadius) =>
              updateState((prev) => ({ ...prev, borderRadius }))
            }
            onShadowStyleChange={(shadowStyle) =>
              updateState((prev) => ({ ...prev, shadowStyle }))
            }
          />
        );
      case "css":
        return (
          <CustomCssTab
            customCSS={state.customCSS}
            disabled={!canEdit}
            onCustomCSSChange={(customCSS) =>
              updateState((prev) => ({ ...prev, customCSS }))
            }
          />
        );
      case "auth":
        return (
          <AuthTab
            projectId={projectId}
            authEnabled={Boolean(state.authEnabled)}
            authProvider={state.authProvider ?? "webbuilder"}
            supabaseUrl={state.supabaseUrl ?? ""}
            supabaseAnonKey={state.supabaseAnonKey ?? ""}
            loginPath={state.authLoginPath ?? "/login"}
            afterLoginPath={state.authAfterLoginPath ?? "/"}
            resetPasswordPath={state.authResetPasswordPath ?? "/reset-password"}
            oauthProviders={state.oauthProviders ?? []}
            requireEmailConfirmation={Boolean(state.requireEmailConfirmation)}
            disabled={!canManageSubdomain}
            canManageUsers={canManageSiteUsers}
            onAuthEnabledChange={(authEnabled) =>
              updateState((prev) => ({ ...prev, authEnabled }))
            }
            onAuthProviderChange={(authProvider) =>
              updateState((prev) => ({ ...prev, authProvider }))
            }
            onSupabaseUrlChange={(supabaseUrl) =>
              updateState((prev) => ({ ...prev, supabaseUrl }))
            }
            onSupabaseAnonKeyChange={(supabaseAnonKey) =>
              updateState((prev) => ({ ...prev, supabaseAnonKey }))
            }
            onLoginPathChange={(authLoginPath) =>
              updateState((prev) => ({ ...prev, authLoginPath }))
            }
            onAfterLoginPathChange={(authAfterLoginPath) =>
              updateState((prev) => ({ ...prev, authAfterLoginPath }))
            }
            onResetPasswordPathChange={(authResetPasswordPath) =>
              updateState((prev) => ({ ...prev, authResetPasswordPath }))
            }
            onOAuthProvidersChange={(oauthProviders) =>
              updateState((prev) => ({ ...prev, oauthProviders }))
            }
            onRequireEmailConfirmationChange={(requireEmailConfirmation) =>
              updateState((prev) => ({ ...prev, requireEmailConfirmation }))
            }
          />
        );
      case "tokens":
        return (
          <TokensMcpTab
            projectId={projectId}
            state={state}
            disabled={!canEdit}
            mcpConnectPanel={mcpConnectPanel}
            onAutoCreateComponentsChange={(autoCreateComponents) =>
              updateState((prev) => ({ ...prev, autoCreateComponents }))
            }
            onApplyThemeTokens={(tokens) =>
              updateState((prev) => ({
                ...prev,
                selectedColors: tokens.colors,
                fontFamily: tokens.fontFamily,
                letterTracking: tokens.letterTracking,
                borderRadius: tokens.borderRadius,
                spacing: tokens.spacing,
                shadowStyle: tokens.shadowStyle,
              }))
            }
          />
        );
    }
  };

  return (
    <div
      className={cn(
        "flex w-full flex-col bg-background",
        embedded ? "h-full min-h-0 overflow-hidden" : "min-h-screen",
      )}
    >
      <header className="sticky top-0 z-30 shrink-0 border-b border-border bg-card/90 backdrop-blur-md">
        <div className="flex h-13 items-center justify-between gap-3 px-4 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <h1 className="truncate text-sm font-semibold text-foreground sm:text-base">
              {state.projectName.trim() || "Project Settings"}
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  state.isPublished ? "bg-emerald-500" : "bg-amber-500",
                )}
              />
              {state.isPublished ? "Published" : "Draft"}
            </span>
            {permissions.role && (
              <Badge variant="outline" className="hidden text-[11px] capitalize sm:inline-flex">
                {permissions.role}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2">
            {isDirty && (
              <>
                <span className="hidden text-xs text-muted-foreground sm:inline">
                  {t("projectSettings.header.unsaved")}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={updateProjectMutation.isPending}
                  onClick={handleReset}
                >
                  <RotateCcw className="size-3.5" data-icon="inline-start" />
                  {t("projectSettings.header.reset")}
                </Button>
              </>
            )}

            <Button
              type="button"
              size="sm"
              onClick={handleSave}
              disabled={!canEdit || !isDirty || updateProjectMutation.isPending}
            >
              {updateProjectMutation.isPending ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <Save className="size-3.5" data-icon="inline-start" />
              )}
              {updateProjectMutation.isPending
                ? t("projectSettings.header.saving")
                : t("projectSettings.header.save")}
            </Button>

            {onClose && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 text-muted-foreground hover:text-foreground"
                aria-label={t("projectSettings.header.close")}
                onClick={onClose}
              >
                <X className="size-4" />
              </Button>
            )}
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        <nav className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border bg-muted/20 px-3 py-2 md:hidden">
          {ALL_SETTINGS_ITEMS.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              onClick={() => setActiveTab(value)}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
                activeTab === value
                  ? "bg-accent text-foreground shadow-xs"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
              )}
            >
              <Icon className="size-3.5" />
              {t(label)}
            </button>
          ))}
        </nav>

        <aside className="hidden w-52 shrink-0 flex-col gap-5 overflow-y-auto border-r border-border bg-muted/15 p-3 md:flex">
          {SETTINGS_NAV_GROUPS.map((group) => (
            <div key={group.heading} className="flex flex-col gap-1">
              <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t(group.heading)}
              </div>
              {group.items.map(({ value, label, icon: Icon }) => {
                const active = activeTab === value;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setActiveTab(value)}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors",
                      active
                        ? "bg-accent text-foreground shadow-xs"
                        : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                    )}
                  >
                    <Icon
                      className={cn(
                        "size-4 shrink-0",
                        active ? "text-primary" : "text-muted-foreground",
                      )}
                    />
                    <span className="truncate">{t(label)}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </aside>

        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {isReadOnly && (
            <div className="flex shrink-0 items-center gap-2.5 border-b border-border bg-muted/40 px-5 py-2.5 text-xs text-muted-foreground">
              <Lock className="size-3.5 shrink-0" />
              <span>
                {t("projectSettings.readOnly")}
              </span>
            </div>
          )}

          {showPreview ? (
            <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12 lg:overflow-hidden">
              <div className="flex flex-col gap-4 border-b border-border/60 p-5 lg:col-span-5 lg:h-full lg:overflow-y-auto lg:border-b-0 lg:border-r">
                <div className="flex flex-col gap-0.5">
                  <h2 className="text-sm font-semibold text-foreground">{t(activeItem.label)}</h2>
                  <p className="text-xs text-muted-foreground">{t(activeItem.description)}</p>
                </div>
                {renderActiveContent()}
              </div>
              <div className="min-h-[460px] bg-muted/15 p-5 lg:col-span-7 lg:h-full lg:overflow-hidden">
                <ProjectPreview
                  projectId={projectId}
                  colors={state.selectedColors}
                  customCSS={state.customCSS}
                  designSystem={{
                    colors: state.selectedColors,
                    fontFamily: state.fontFamily,
                    letterTracking: state.letterTracking,
                    borderRadius: state.borderRadius,
                    spacing: state.spacing,
                    shadowStyle: state.shadowStyle,
                  }}
                  className="h-full w-full"
                />
              </div>
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
              <div
                className={cn(
                  "mx-auto flex w-full flex-col gap-5",
                  activeTab === "auth" ? "max-w-3xl" : "max-w-2xl",
                )}
              >
                <div className="flex flex-col gap-0.5 border-b border-border/60 pb-3">
                  <h2 className="text-base font-semibold text-foreground">{t(activeItem.label)}</h2>
                  <p className="text-xs text-muted-foreground">{t(activeItem.description)}</p>
                </div>
                {renderActiveContent()}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
