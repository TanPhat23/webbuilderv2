
import { useState, useEffect } from "react";
import { useUser } from "@/features/auth/context/AuthContext";
import { isApiError } from "@webbuilder/site-runtime/api-error";
import { imageService } from "@/features/images/services/image.service";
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
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Loader2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { useCreateProfileUpdateNotification } from "@/features/notifications";
import { useTranslation } from "@/features/i18n";

interface EditProfileDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditProfileDialog({
  open,
  onOpenChange,
}: EditProfileDialogProps) {
  const { user, isLoaded, reload } = useUser();
  const { t } = useTranslation();
  const createProfileNotification = useCreateProfileUpdateNotification();
  const [isUpdating, setIsUpdating] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  const buildInitialProfileValues = (): {
    firstName: string;
    lastName: string;
    username: string;
  } => ({
    firstName: user?.firstName || "",
    lastName: user?.lastName || "",
    username: user?.username || "",
  });

  const [formData, setFormData] = useState(buildInitialProfileValues());

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  const usernameError =
    formData.username && !/^[a-zA-Z0-9_]{3,20}$/.test(formData.username)
      ? t("profile.editDialog.usernameError")
      : null;

  useEffect(() => {
    if (open && user) {
      setFormData(buildInitialProfileValues());
    }
  }, [open, user]);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 10 * 1024 * 1024) {
        toast.error("Image size must be less than 10MB");
        return;
      }

      if (!file.type.startsWith("image/")) {
        toast.error("Please select a valid image file");
        return;
      }

      setImageFile(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview(typeof reader.result === "string" ? reader.result : null);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleRemoveImage = () => {
    setImageFile(null);
    setImagePreview(null);
  };

  const handleUpdateProfile = async () => {
    if (!user) return;

    // Validate username
    if (formData.username && !/^[a-zA-Z0-9_]{3,20}$/.test(formData.username)) {
      toast.error(
        "Username must be 3-20 characters, letters, numbers, and underscores only",
      );
      return;
    }

    setIsUpdating(true);

    try {
      let uploadedImageUrl: string | undefined;
      if (imageFile) {
        setIsUploadingImage(true);
        const uploaded = await imageService.uploadImage(
          imageFile,
          `avatar-${user.id}`,
        );
        uploadedImageUrl = uploaded.imageLink;
        setIsUploadingImage(false);
        toast.success("Profile image updated successfully!");
      }

      await updateCurrentUserProfile({
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),
        username: formData.username.trim(),
        ...(uploadedImageUrl ? { imageUrl: uploadedImageUrl } : {}),
      });

      await reload();

      // Create notification for profile update
      const updates: string[] = [];
      if (formData.firstName) updates.push("first name");
      if (formData.lastName) updates.push("last name");
      if (formData.username) updates.push("username");
      if (imageFile) updates.push("profile picture");

      const description =
        updates.length > 0
          ? `You updated your ${updates.join(", ")}.`
          : "You updated your profile information.";

      await createProfileNotification.mutateAsync({ description });

      toast.success("Profile updated successfully!");
      onOpenChange(false);
      setImageFile(null);
      setImagePreview(null);
    } catch (error: unknown) {
      console.error("Error updating profile:", error);

      if (isApiError(error)) {
        if (error.status === 409) {
          toast.error("This username is already taken");
        } else {
          toast.error(error.message || "Failed to update profile");
        }
      } else {
        toast.error("Failed to update profile");
      }
    } finally {
      setIsUpdating(false);
      setIsUploadingImage(false);
    }
  };

  const handleCancel = () => {
    setFormData(buildInitialProfileValues());
    setImageFile(null);
    setImagePreview(null);
    onOpenChange(false);
  };

  if (!isLoaded || !user) {
    return null;
  }

  const currentImage = imagePreview || user.imageUrl;
  const initials = `${formData.firstName?.[0] || ""}${
    formData.lastName?.[0] || ""
  }`.toUpperCase();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("profile.editDialog.title")}</DialogTitle>
          <DialogDescription>
            {t("profile.editDialog.description")}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-6 py-4">
          <div className="flex flex-col items-center gap-4">
            <Avatar className="h-24 w-24 border-4 border-background shadow-lg">
              <AvatarImage
                src={currentImage}
                alt={`${user.firstName} ${user.lastName}`.trim() || "User"}
              />
              <AvatarFallback className="bg-primary/20 text-primary text-2xl font-bold">
                {initials || "U"}
              </AvatarFallback>
            </Avatar>

            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  document.getElementById("avatar-upload")?.click()
                }
                disabled={isUpdating}
              >
                <Upload className="h-4 w-4 mr-2" />
                {imagePreview
                  ? t("profile.editDialog.changePhoto")
                  : t("profile.editDialog.uploadPhoto")}
              </Button>
              {imagePreview && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleRemoveImage}
                  disabled={isUpdating}
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>

            <input
              id="avatar-upload"
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleImageChange}
              disabled={isUpdating}
            />

            <p className="text-xs text-muted-foreground text-center">
              {t("profile.editDialog.photoHint")}
            </p>
          </div>
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="firstName">
                {t("profile.editDialog.firstName")}
              </Label>
              <Input
                id="firstName"
                value={formData.firstName}
                onChange={(e) =>
                  setFormData({ ...formData, firstName: e.target.value })
                }
                placeholder={t("profile.editDialog.firstNamePlaceholder")}
                disabled={isUpdating}
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="lastName">
                {t("profile.editDialog.lastName")}
              </Label>
              <Input
                id="lastName"
                value={formData.lastName}
                onChange={(e) =>
                  setFormData({ ...formData, lastName: e.target.value })
                }
                placeholder={t("profile.editDialog.lastNamePlaceholder")}
                disabled={isUpdating}
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="username">
                {t("profile.editDialog.username")}
              </Label>
              <Input
                id="username"
                value={formData.username}
                onChange={(e) =>
                  setFormData({ ...formData, username: e.target.value })
                }
                placeholder={t("profile.editDialog.usernamePlaceholder")}
                disabled={isUpdating}
                className={usernameError ? "border-red-500" : ""}
              />
              {usernameError && (
                <p className="text-xs text-red-500">{usernameError}</p>
              )}
            </div>

            <div className="grid gap-2">
              <Label htmlFor="email">{t("profile.editDialog.email")}</Label>
              <Input
                id="email"
                value={user.email || ""}
                disabled
                className="bg-muted"
              />
              <p className="text-xs text-muted-foreground">
                {t("profile.editDialog.emailHint")}
              </p>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={handleCancel}
            disabled={isUpdating}
          >
            {t("profile.editDialog.cancel")}
          </Button>
          <Button
            onClick={handleUpdateProfile}
            disabled={
              isUpdating ||
              (!formData.firstName.trim() &&
                !formData.lastName.trim() &&
                !formData.username.trim()) ||
              !!usernameError
            }
          >
            {isUpdating ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {isUploadingImage
                  ? t("profile.editDialog.uploading")
                  : t("profile.editDialog.saving")}
              </>
            ) : (
              t("profile.editDialog.save")
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
