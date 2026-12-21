import React, { useContext, useState } from "react";
import { useAuth } from "@/features/auth/context/AuthContext";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ExternalLink, Loader2, Store } from "lucide-react";
import { toast } from "sonner";
import { errorMessage } from "@webbuilder/site-runtime/api-error";
import { Button } from "@/components/ui/button";
import { EditorContext } from "@/features/editor/context/EditorContext";
import { getProjectPages } from "@/features/projects/api/project.api";
import { projectKeys } from "@/features/projects/hooks/useProjects";
import { createShopPages } from "../services/shop-pages.service";
import { useTranslation } from "@/features/i18n";

interface Props {
  readonly projectId: string;
  readonly canEdit: boolean;
}

function normalizeSlug(slug: string | null | undefined): string {
  return (slug ?? "").trim().replace(/^\/+|\/+$/g, "").toLowerCase();
}

export function CreateShopPagesButton({ projectId, canEdit }: Props): React.ReactElement | null {
  const { t } = useTranslation();
  const { userId, getToken } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const editorContext = useContext(EditorContext);
  const [creating, setCreating] = useState(false);

  const pagesQuery = useQuery({
    queryKey: projectKeys.pages(projectId),
    queryFn: () => getProjectPages({ data: { projectId } }),
    enabled: projectId !== "",
  });

  const activePages = (pagesQuery.data ?? []).filter((p) => !p.DeletedAt);
  const shopPage = activePages.find((p) => normalizeSlug(p.Slug) === "shop");
  const productDetailPage = activePages.find((p) => normalizeSlug(p.Slug) === "products/[slug]");
  const allReady = Boolean(shopPage && productDetailPage);

  const openPageInEditor = (pageId: string): void => {
    editorContext?.setEditingMode("visual");
    editorContext?.setMode("editor");
    void navigate({ to: `/editor/${projectId}?page=${pageId}` });
  };

  const handleClick = async (): Promise<void> => {
    if (allReady && shopPage) {
      openPageInEditor(shopPage.Id);
      return;
    }
    if (!canEdit || !userId) {
      toast.error(t("editor.shop.signInError"));
      return;
    }
    setCreating(true);
    try {
      const result = await createShopPages({
        projectId,
        queryClient,
        session: { userId, getToken },
      });
      const createdNames = result.created.map((p) => `/${normalizeSlug(p.Slug)}`).join(" & ");
      toast.success(
        result.created.length > 0
          ? t("editor.shop.createdToast", { pages: createdNames })
          : t("editor.shop.readyToast"),
        result.shopPageId
          ? {
              action: {
                label: t("editor.shop.openShop"),
                onClick: () => openPageInEditor(result.shopPageId!),
              },
            }
          : undefined,
      );
      if (result.shopPageId) {
        openPageInEditor(result.shopPageId);
      }
    } catch (error) {
      toast.error(errorMessage(error, t("editor.shop.createError")));
    } finally {
      setCreating(false);
    }
  };

  if (!canEdit && !allReady) return null;

  return (
    <Button
      type="button"
      size="sm"
      variant={allReady ? "outline" : "default"}
      className="h-8 gap-1.5 text-xs"
      disabled={creating}
      onClick={() => void handleClick()}
    >
      {creating ? (
        <>
          <Loader2 className="size-3.5 animate-spin" />
          {t("editor.shop.creating")}
        </>
      ) : allReady ? (
        <>
          <ExternalLink className="size-3.5" />
          {t("editor.shop.openShopPage")}
        </>
      ) : (
        <>
          <Store className="size-3.5" />
          {t("editor.shop.createPages")}
        </>
      )}
    </Button>
  );
}
