import React, { useState, type ReactElement } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Users, UserPlus } from "lucide-react";
import { CollaborationSettingsPanel } from "@/features/collaboration";
import { useAuth } from "@/features/auth/context/AuthContext";
import { useProject } from "@/features/projects/hooks/useProjects";
import { useTranslation } from "@/features/i18n";

interface CollaborationButtonProps {
  readonly projectId: string;
}

export default function CollaborationButton({
  projectId,
}: CollaborationButtonProps): ReactElement | null {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const { userId } = useAuth();
  const { data: project } = useProject(projectId);

  const isOwner = project?.ownerId === userId;

  if (!isOwner) {
    return null;
  }

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 gap-1.5 px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <Users data-icon="inline-start" />
          <span className="hidden sm:inline">{t("editor.share.button")}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[95vh] min-w-[20vw] max-w-[40vw]! flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="size-5" />
            {t("editor.share.dialogTitle")}
          </DialogTitle>
        </DialogHeader>
        <CollaborationSettingsPanel
          projectId={projectId}
          currentUserId={userId || ""}
          isOwner={isOwner}
        />
      </DialogContent>
    </Dialog>
  );
}
