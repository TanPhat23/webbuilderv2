import React, { useContext } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowUpRight, Database, LayoutGrid, Plus, Table2 } from "lucide-react";
import PanelIntro from "@/components/PanelIntro";
import { Button } from "@/components/ui/button";
import { EditorContext } from "@/features/editor/context/EditorContext";
import { useAddElement } from "@/features/editor/store/selectors/element-selectors";
import { useSetSelectedElement } from "@/features/editor/store/selectors/selection-selectors";
import { listContentTypes } from "@/features/cms/api/cms.api";
import { cmsKeys } from "@/features/cms/query-keys";
import { buildCollectionSectionElement } from "@/features/cms/lib/cmsCanvasInsert";
import type { ContentType } from "@/features/cms/interfaces/cms.interface";

export default function CmsPanel(): React.ReactElement {
  const editorContext = useContext(EditorContext);
  const projectId = editorContext?.projectId ?? undefined;
  const pageId = editorContext?.pageId ?? undefined;
  const addElement = useAddElement();
  const setSelectedElement = useSetSelectedElement();

  const { data: collections = [], isLoading } = useQuery<ContentType[], Error>({
    queryKey: cmsKeys.contentTypes(projectId),
    queryFn: () => listContentTypes({ data: { projectId } }),
    enabled: Boolean(projectId),
  });

  const openWorkspace = (): void => {
    editorContext?.setEditingMode("visual");
    editorContext?.setMode("cms");
  };

  const handleInsertCollection = (collection: ContentType): void => {
    if (!pageId) {
      toast.error("Open a page first to insert a collection");
      return;
    }
    const section = buildCollectionSectionElement(
      collection,
      collection.fields ?? [],
      pageId,
    );
    addElement(section);
    setSelectedElement(section);
    toast.success(`Inserted "${collection.name}" grid onto page`);
  };

  if (isLoading) {
    return (
      <div className="space-y-2 p-3">
        <div className="h-7 animate-pulse rounded-md bg-muted/50" />
        <div className="h-10 animate-pulse rounded-md bg-muted/40" />
        <div className="h-10 animate-pulse rounded-md bg-muted/40" />
      </div>
    );
  }

  if (collections.length === 0) {
    return (
      <PanelIntro
        icon={Database}
        title="No collections yet"
        description="Create a typed collection from a template, manage rows in a spreadsheet, and bind them onto pages."
      >
        <Button
          type="button"
          size="sm"
          onClick={openWorkspace}
          className="w-full gap-1.5"
        >
          <Plus className="size-3.5" />
          Open CMS Workspace
        </Button>
      </PanelIntro>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-border/50 px-3 py-2">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Collections ({collections.length})
        </span>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={openWorkspace}
          className="h-6 gap-1 px-2 text-[11px] text-primary hover:text-primary"
        >
          Open CMS
          <ArrowUpRight className="size-3" />
        </Button>
      </div>

      <div className="flex-1 space-y-1 overflow-y-auto p-2">
        {collections.map((col) => (
          <div
            key={col.id}
            className="group flex items-center gap-2 rounded-lg border border-transparent px-2 py-2 transition-colors hover:border-border/60 hover:bg-accent/50"
          >
            <button
              type="button"
              onClick={openWorkspace}
              className="flex min-w-0 flex-1 items-center gap-2 text-left"
            >
              <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                <Table2 className="size-3.5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-medium text-foreground">
                  {col.name}
                </div>
                <div className="truncate font-mono text-[10px] text-muted-foreground">
                  /{col.slug || col.id}
                </div>
              </div>
            </button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              title={`Insert ${col.name} grid onto page`}
              aria-label={`Insert ${col.name} grid onto page`}
              onClick={() => handleInsertCollection(col)}
              className="size-6 shrink-0 text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
            >
              <LayoutGrid className="size-3.5" />
            </Button>
          </div>
        ))}
      </div>

      <div className="border-t border-border/50 p-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={openWorkspace}
          className="h-8 w-full gap-1.5 text-xs"
        >
          <Database className="size-3.5" />
          Manage in CMS
        </Button>
      </div>
    </div>
  );
}
