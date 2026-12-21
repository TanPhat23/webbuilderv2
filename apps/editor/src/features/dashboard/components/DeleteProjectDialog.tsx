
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
import { Loader2 } from "lucide-react";
import { useTranslation } from "@/features/i18n";

interface DeleteProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  isDeleting: boolean;
  projectName?: string;
}

export function DeleteProjectDialog({
  open,
  onOpenChange,
  onConfirm,
  isDeleting,
  projectName,
}: DeleteProjectDialogProps) {
  const { t } = useTranslation();
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("dashboard.delete.title")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("dashboard.delete.confirmPrefix")}{" "}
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
            {t("dashboard.delete.warning")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>
            {t("dashboard.delete.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={isDeleting}
          >
            {isDeleting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {t("dashboard.delete.deleting")}
              </>
            ) : (
              t("dashboard.delete.confirm")
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
