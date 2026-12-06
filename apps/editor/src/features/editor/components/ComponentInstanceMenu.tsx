import type { ReactElement } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ExternalLink, RotateCcw, Unlink } from "lucide-react";
import { toast } from "sonner";
import {
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/components/ui/context-menu";
import {
  componentSetting,
  detach,
  type ComponentSource,
} from "@webbuilder/site-runtime/projects/components";
import { elementUtils } from "@webbuilder/site-runtime/elements/lib/elementhelper";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { useEditorContext } from "@/features/editor/context/EditorContext";
import { useCollaborationOptional } from "@/features/collaboration/context/CollaborationContext";
import { useEditorPermissions } from "@/features/editor/hooks/useEditorPermissions";
import { useProjectComponents } from "@/features/editor/hooks/useProjectComponents";
import { ElementStore, useElementStore } from "@/features/editor/store/element-store";
import { useSelectionStore } from "@/features/editor/store/selection-store";

/** Replaces a linked component instance with its resolved subtree and selects the root. */
export function detachComponentInstance(
  elementId: string,
  source: ComponentSource,
): EditorElement | undefined {
  const store = ElementStore.getState();
  const live = elementUtils.findById(store.elements, elementId);
  if (!live || !componentSetting(live)) return undefined;
  const next = detach(live, source.elements, source.pageIds);
  store.replaceTree(elementUtils.mapUpdateById(store.elements, elementId, () => next));
  useSelectionStore.setState({ selectedElementId: next.id, highlightedElement: undefined });
  return next;
}

/** Removes all per-instance overrides from a component instance element. */
export function clearComponentOverrides(
  element: EditorElement,
  setting: { readonly pageId: string; readonly rootId: string },
): void {
  ElementStore.getState().updateElement(element.id, {
    settings: {
      ...element.settings,
      component: { pageId: setting.pageId, rootId: setting.rootId },
    },
  });
}

/**
 * Context-menu actions rendered when a linked component instance is selected:
 * edit the master component, reset instance overrides, or detach to plain elements.
 */
export function ComponentInstanceMenu({
  canEdit,
}: {
  readonly canEdit: boolean;
}): ReactElement | null {
  const navigate = useNavigate();
  const { projectId, setMode } = useEditorContext();
  const permissions = useEditorPermissions(projectId);
  const collaboration = useCollaborationOptional();
  const source = useProjectComponents();
  const elements = useElementStore((s) => s.elements);
  const selectedId = useSelectionStore((s) => s.selectedElementId);
  const selected = selectedId ? elementUtils.findById(elements, selectedId) : undefined;
  const setting = selected ? componentSetting(selected) : undefined;

  if (!selected || !setting) return null;

  const editable =
    canEdit &&
    !source.isLoading &&
    !source.isError &&
    (!collaboration || collaboration.isSynced) &&
    permissions.canEditElements;
  const hasMaster = source.pageIds.has(setting.pageId);
  const hasOverrides = Boolean(
    setting.overrides && Object.keys(setting.overrides).length > 0,
  );

  return (
    <>
      <ContextMenuItem
        data-action="edit-component"
        disabled={!projectId || !hasMaster}
        onSelect={() => {
          if (!projectId) return;
          setMode("editor");
          void navigate({
            to: "/editor/$id",
            params: { id: projectId },
            search: { page: setting.pageId },
          });
        }}
      >
        <ExternalLink />
        Edit component
      </ContextMenuItem>
      {hasOverrides && (
        <ContextMenuItem
          data-action="reset-overrides"
          disabled={!editable}
          onSelect={() => {
            clearComponentOverrides(selected, setting);
            toast.success("Component overrides reset");
          }}
        >
          <RotateCcw />
          Reset overrides
        </ContextMenuItem>
      )}
      <ContextMenuItem
        data-action="detach-component"
        disabled={!editable || !hasMaster}
        onSelect={() => {
          detachComponentInstance(selected.id, source);
        }}
      >
        <Unlink />
        Detach instance
      </ContextMenuItem>
      <ContextMenuSeparator />
    </>
  );
}
