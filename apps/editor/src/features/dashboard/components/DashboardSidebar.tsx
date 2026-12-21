import * as React from "react";
import {
  BarChart3,
  Settings,
  User,
  FolderOpen,
  Plus,
  Home,
  Bell,
  HelpCircle,
  LogOut,
  ChevronUp,
} from "lucide-react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useAuth, useUser } from "@/features/auth/context/AuthContext";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { CreateProjectDialog } from "./CreateProjectDialog";
import type { Project } from "@/features/projects";
import { LanguageSwitcher, useTranslation } from "@/features/i18n";

type NavigationItem = {
  title: string;
  url: string;
  icon: React.ComponentType<{ className?: string }>;
};

type QuickActionItem = {
  title: string;
  url?: string;
  icon: React.ComponentType<{ className?: string }>;
  action?: "create-project";
};

type DashboardSidebarProps = React.ComponentProps<typeof Sidebar> & {
  projects?: Project[];
};

const navigationItems: NavigationItem[] = [
  {
    title: "dashboard.nav.dashboard",
    url: "/dashboard",
    icon: Home,
  },
  {
    title: "dashboard.nav.projects",
    url: "/dashboard",
    icon: FolderOpen,
  },
  {
    title: "dashboard.nav.notifications",
    url: "/notifications",
    icon: Bell,
  },
];

const quickActions: QuickActionItem[] = [
  {
    title: "dashboard.quickActions.newProject",
    icon: Plus,
    action: "create-project",
  },
  {
    title: "dashboard.quickActions.settings",
    url: "/settings",
    icon: Settings,
  },
  {
    title: "dashboard.quickActions.help",
    url: "/help",
    icon: HelpCircle,
  },
];

function SidebarBrand({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton size="lg" asChild>
          <Link to="/dashboard">
            <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <BarChart3 className="size-4" />
            </div>
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-semibold">{title}</span>
              <span className="truncate text-xs">{subtitle}</span>
            </div>
          </Link>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function SidebarUserMenu() {
  const { user } = useUser();
  const { signOut } = useAuth();
  const { t } = useTranslation();

  if (!user) {
    return null;
  }

  const fullName =
    [user.firstName, user.lastName].filter(Boolean).join(" ") ||
    t("dashboard.userMenu.defaultName");

  const initials = `${(user.firstName || "U").charAt(0)}${(user.lastName || "").charAt(0)}`;

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              <Avatar className="h-8 w-8 rounded-lg">
                <AvatarImage
                  src={user.imageUrl || "/placeholder.svg"}
                  alt={fullName}
                />
                <AvatarFallback className="rounded-lg">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-semibold">{fullName}</span>
                <span className="truncate text-xs">
                  {user.email}
                </span>
              </div>
              <ChevronUp className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg"
            side="bottom"
            align="end"
            sideOffset={4}
          >
            <DropdownMenuItem asChild>
              <Link to="/profile">
                <User className="mr-2 h-4 w-4" />
                <span>{t("dashboard.userMenu.profile")}</span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link to="/profile">
                <Settings className="mr-2 h-4 w-4" />
                <span>{t("dashboard.userMenu.settings")}</span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => {
                void signOut("/");
              }}
            >
              <LogOut className="mr-2 h-4 w-4" />
              <span>{t("dashboard.userMenu.logout")}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function RecentProjectsSection({ projects }: { projects: Project[] }) {
  const { t } = useTranslation();
  const recentProjects = React.useMemo(() => {
    return [...projects]
      .sort((a, b) => {
        const aTime = a.updatedAt ? new Date(String(a.updatedAt)).getTime() : 0;
        const bTime = b.updatedAt ? new Date(String(b.updatedAt)).getTime() : 0;
        return bTime - aTime;
      })
      .slice(0, 5);
  }, [projects]);

  if (recentProjects.length === 0) {
    return null;
  }

  return (
    <SidebarGroup>
      <SidebarGroupLabel>{t("dashboard.nav.recentProjects")}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {recentProjects.map((project) => (
            <SidebarMenuItem key={project.id}>
              <SidebarMenuButton
                asChild
                tooltip={project.name ?? t("dashboard.project.fallback")}
              >
                <Link to="/dashboard">
                  <FolderOpen />
                  <span className="truncate">
                    {project.name ?? t("dashboard.project.untitled")}
                  </span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

export function DashboardSidebar({
  projects = [],
  ...props
}: DashboardSidebarProps) {
  const [isCreateDialogOpen, setIsCreateDialogOpen] = React.useState(false);
  const { user, isLoaded } = useUser();
  const { t } = useTranslation();
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });

  const isAuthenticated = isLoaded && !!user;

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader>
        <SidebarBrand
          title={t("dashboard.brand.title")}
          subtitle={
            !isLoaded
              ? t("dashboard.brand.loading")
              : isAuthenticated
                ? t("dashboard.brand.subtitle")
                : t("dashboard.brand.notSignedIn")
          }
        />
      </SidebarHeader>

      {isAuthenticated ? (
        <>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupLabel>{t("dashboard.nav.label")}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {navigationItems.map((item) => (
                    <SidebarMenuItem key={item.title}>
                      <SidebarMenuButton
                        asChild
                        isActive={pathname === item.url}
                      >
                        <Link to={item.url}>
                          <item.icon />
                          <span>{t(item.title)}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>

            <SidebarGroup>
              <SidebarGroupLabel>
                {t("dashboard.quickActions.label")}
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {quickActions.map((item) =>
                    item.action === "create-project" ? (
                      <SidebarMenuItem key={item.title}>
                        <CreateProjectDialog
                          isCreateDialogOpen={isCreateDialogOpen}
                          setIsCreateDialogOpen={setIsCreateDialogOpen}
                        >
                          <SidebarMenuButton
                            onClick={() => setIsCreateDialogOpen(true)}
                          >
                            <item.icon />
                            <span>{t(item.title)}</span>
                          </SidebarMenuButton>
                        </CreateProjectDialog>
                      </SidebarMenuItem>
                    ) : (
                      <SidebarMenuItem key={item.title}>
                        <SidebarMenuButton asChild>
                          <Link to={item.url!}>
                            <item.icon />
                            <span>{t(item.title)}</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ),
                  )}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>

            <RecentProjectsSection projects={projects} />
          </SidebarContent>

          <SidebarFooter>
            <div className="px-2 pb-1 group-data-[collapsible=icon]:hidden">
              <LanguageSwitcher className="w-full justify-between" />
            </div>
            <SidebarUserMenu />
          </SidebarFooter>
        </>
      ) : null}

      <SidebarRail />
    </Sidebar>
  );
}
