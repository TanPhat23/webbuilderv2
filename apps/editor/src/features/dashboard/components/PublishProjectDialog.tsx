
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Loader2, Globe, EyeOff } from "lucide-react";
import { useTranslation } from "@/features/i18n";

interface PublishProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  isPublishing: boolean;
  projectName?: string;
  currentlyPublished: boolean;
}

export function PublishProjectDialog({
  open,
  onOpenChange,
  onConfirm,
  isPublishing,
  projectName,
  currentlyPublished,
}: PublishProjectDialogProps) {
  const { t } = useTranslation();
  const ActionIcon = currentlyPublished ? EyeOff : Globe;

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <ActionIcon className="h-5 w-5" />
            {currentlyPublished
              ? t("dashboard.publish.unpublishTitle")
              : t("dashboard.publish.publishTitle")}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {currentlyPublished ? (
              <>
                {t("dashboard.publish.unpublishConfirmPrefix")}{" "}
                {projectName ? (
                  <>
                    <span className="font-semibold text-foreground">
                      {projectName}
                    </span>
                    ?
                  </>
                ) : (
                  t("dashboard.delete.thisProject")
                )}{" "}
                {t("dashboard.publish.unpublishWarning")}
              </>
            ) : (
              <>
                {t("dashboard.publish.publishConfirmPrefix")}{" "}
                {projectName ? (
                  <>
                    <span className="font-semibold text-foreground">
                      {projectName}
                    </span>
                    ?
                  </>
                ) : (
                  t("dashboard.delete.thisProject")
                )}{" "}
                {t("dashboard.publish.publishWarning")}
              </>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPublishing}>
            {t("dashboard.publish.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            className={
              currentlyPublished
                ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                : ""
            }
            disabled={isPublishing}
          >
            {isPublishing ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {currentlyPublished
                  ? t("dashboard.publish.unpublishing")
                  : t("dashboard.publish.publishing")}
              </>
            ) : (
              <>
                <ActionIcon className="mr-2 h-4 w-4" />
                {currentlyPublished
                  ? t("dashboard.project.unpublish")
                  : t("dashboard.project.publish")}
              </>
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
