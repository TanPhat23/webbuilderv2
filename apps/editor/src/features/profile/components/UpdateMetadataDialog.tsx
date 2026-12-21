
import { useState, useEffect } from "react";
import { useUser } from "@/features/auth/context/AuthContext";
import { updateCurrentUserProfile } from "../services/profile.service";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useTranslation } from "@/features/i18n";

interface UpdateMetadataDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function UpdateMetadataDialog({
  open,
  onOpenChange,
}: UpdateMetadataDialogProps) {
  const { user, isLoaded, reload } = useUser();
  const { t } = useTranslation();
  const [isUpdating, setIsUpdating] = useState(false);

  const buildInitialMetadataValues = (): { bio: string; address: string } => ({
    bio: user?.bio || "",
    address: user?.address || "",
  });

  const [formData, setFormData] = useState(buildInitialMetadataValues());

  useEffect(() => {
    if (open && user) {
      setFormData(buildInitialMetadataValues());
    }
  }, [open, user]);

  const handleUpdate = async () => {
    if (!user) return;

    if (formData.bio && formData.bio.length > 500) {
      toast.error("Bio must be less than 500 characters");
      return;
    }

    if (formData.address && formData.address.length > 100) {
      toast.error("Location must be less than 100 characters");
      return;
    }

    setIsUpdating(true);

    try {
      await updateCurrentUserProfile({
        bio: formData.bio,
        address: formData.address,
      });

      await reload();

      toast.success("Additional information updated successfully!");
      onOpenChange(false);
    } catch (error: unknown) {
      console.error("Error updating metadata:", error);
      toast.error("Failed to update information. Please try again.");
    } finally {
      setIsUpdating(false);
    }
  };

  const handleCancel = () => {
    setFormData(buildInitialMetadataValues());
    onOpenChange(false);
  };

  if (!isLoaded || !user) {
    return null;
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{t("profile.metadataDialog.title")}</DialogTitle>
          <DialogDescription>
            {t("profile.metadataDialog.description")}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-4">
          <div className="grid gap-2">
            <Label htmlFor="bio">{t("profile.metadataDialog.bio")}</Label>
            <Textarea
              id="bio"
              value={formData.bio}
              onChange={(e) =>
                setFormData({ ...formData, bio: e.target.value })
              }
              placeholder={t("profile.metadataDialog.bioPlaceholder")}
              rows={4}
              disabled={isUpdating}
              maxLength={500}
            />
            <p className="text-xs text-muted-foreground">
              {t("profile.metadataDialog.charCount", {
                count: formData.bio.length,
              })}
            </p>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="address">
              {t("profile.metadataDialog.location")}
            </Label>
            <Input
              id="address"
              value={formData.address}
              onChange={(e) =>
                setFormData({ ...formData, address: e.target.value })
              }
              placeholder={t("profile.metadataDialog.locationPlaceholder")}
              disabled={isUpdating}
              maxLength={100}
            />
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={handleCancel}
            disabled={isUpdating}
          >
            {t("profile.metadataDialog.cancel")}
          </Button>
          <Button onClick={handleUpdate} disabled={isUpdating}>
            {isUpdating ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {t("profile.metadataDialog.saving")}
              </>
            ) : (
              t("profile.metadataDialog.save")
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
