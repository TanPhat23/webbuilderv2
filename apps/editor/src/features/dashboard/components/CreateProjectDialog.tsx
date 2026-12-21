import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import React from "react";
import { useCreateProject } from "@/features/projects/hooks/useProjects";
import {
  CreateProjectSchema,
  type CreateProjectInput,
} from "@/features/projects/schema/project";
import { useTranslation } from "@/features/i18n";

type CreateProjectDialogProps = {
  children?: React.ReactNode;
  isCreateDialogOpen: boolean;
  setIsCreateDialogOpen: (open: boolean) => void;
};

export function CreateProjectDialog({
  children,
  isCreateDialogOpen,
  setIsCreateDialogOpen,
}: CreateProjectDialogProps) {
  const { mutate: createProject, isPending } = useCreateProject();
  const { t } = useTranslation();

  const form = useForm<CreateProjectInput>({
    resolver: zodResolver(CreateProjectSchema),
    defaultValues: {
      name: "",
      description: "",
    },
  });

  const handleSubmit = (data: CreateProjectInput) => {
    createProject(data, {
      onSuccess: () => {
        setIsCreateDialogOpen(false);
        form.reset();
      },
    });
  };

  return (
    <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
      <DialogTrigger asChild>
        {children ? (
          children
        ) : (
          <Button className="mt-4 sm:mt-0">
            <Plus className="mr-2 h-4 w-4" />
            {t("dashboard.create.trigger")}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("dashboard.create.title")}</DialogTitle>
          <DialogDescription>
            {t("dashboard.create.description")}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(handleSubmit)}
            className="space-y-4"
          >
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("dashboard.create.nameLabel")}</FormLabel>
                  <FormControl>
                    <Input
                      placeholder={t("dashboard.create.namePlaceholder")}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("dashboard.create.descLabel")}</FormLabel>
                  <FormControl>
                    <Input
                      placeholder={t("dashboard.create.descPlaceholder")}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="flex justify-end space-x-2 pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsCreateDialogOpen(false)}
              >
                {t("dashboard.create.cancel")}
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending
                  ? t("dashboard.create.submitting")
                  : t("dashboard.create.submit")}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
