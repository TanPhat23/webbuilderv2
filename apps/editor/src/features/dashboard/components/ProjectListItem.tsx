
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  MoreHorizontal,
  Eye,
  Calendar,
  Trash2,
  Edit,
  Settings,
  Globe,
  EyeOff,
  ExternalLink,
} from "lucide-react";
import { buildPublicSiteUrl } from "@webbuilder/site-runtime/routing";
import { useState } from "react";
import type { Project } from "@/features/projects";
import ConnectCliPanel from "@/features/agent/components/ConnectCliPanel";
import { ProjectSettingsDialog } from "@/features/projectsettings";
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from "@/features/i18n";

interface ProjectListItemProps {
  project: Project;
  onDelete: (projectId: string) => void;
  onPublish: (projectId: string, currentlyPublished: boolean) => void;
}

export function ProjectListItem({
  project,
  onDelete,
  onPublish,
}: ProjectListItemProps) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [settingsOpen, setSettingsOpen] = useState(false);

  const handleClick = () => {
    navigate({ to: `/editor/${project.id}` });
  };

  const handleEditClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigate({ to: `/editor/${project.id}` });
  };

  return (
    <>
      <Card className="hover:shadow-md transition-shadow duration-200">
      <CardContent className="p-4">
        <div className="flex items-center space-x-4">
          <img
            src={"/placeholder.svg"}
            alt={project.name ?? t("dashboard.project.thumbnailAlt")}
            className="w-16 h-16 object-cover rounded-lg cursor-pointer hover:opacity-80 transition-opacity"
            onClick={handleClick}
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between mb-1">
              <h3
                className="font-semibold truncate pr-2 cursor-pointer hover:text-primary"
                onClick={handleClick}
              >
                {project.name}
              </h3>
              <Badge variant={project.published ? "default" : "secondary"}>
                {project.published
                  ? t("dashboard.project.published")
                  : t("dashboard.project.draft")}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground truncate mb-2">
              {project.description || t("dashboard.project.noDescription")}
            </p>
            <div className="flex items-center space-x-4 text-sm text-muted-foreground">
              <div className="flex items-center">
                <Eye className="mr-1 h-4 w-4" />
                {t("dashboard.project.views", {
                  count: (project.views ?? 0).toLocaleString(),
                })}
              </div>
              <div className="flex items-center">
                <Calendar className="mr-1 h-4 w-4" />
                {project.updatedAt
                  ? new Date(String(project.updatedAt)).toLocaleDateString()
                  : "—"}
              </div>
            </div>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={handleEditClick}>
                <Edit className="mr-2 h-4 w-4" />
                {t("dashboard.project.edit")}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={(e) => {
                  e.stopPropagation();
                  setSettingsOpen(true);
                }}
              >
                <Settings className="mr-2 h-4 w-4" />
                {t("dashboard.project.settings")}
              </DropdownMenuItem>
              {project.published && project.subdomain && (
                <DropdownMenuItem asChild>
                  <a
                    href={buildPublicSiteUrl(project.subdomain)}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <ExternalLink className="mr-2 h-4 w-4" />
                    {t("dashboard.project.visitLive")}
                  </a>
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={(e) => {
                  e.stopPropagation();
                  onPublish(project.id ?? "", !!project.published);
                }}
              >
                {project.published ? (
                  <>
                    <EyeOff className="mr-2 h-4 w-4" />
                    {t("dashboard.project.unpublish")}
                  </>
                ) : (
                  <>
                    <Globe className="mr-2 h-4 w-4" />
                    {t("dashboard.project.publish")}
                  </>
                )}
              </DropdownMenuItem>
              <DropdownMenuItem
                className="text-destructive"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(project.id ?? "");
                }}
              >
                <Trash2 className="mr-2 h-4 w-4" />
                {t("dashboard.project.delete")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </CardContent>
    </Card>
      <ProjectSettingsDialog
        projectId={project.id ?? ""}
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        mcpConnectPanel={<ConnectCliPanel />}
      />
    </>
  );
}
