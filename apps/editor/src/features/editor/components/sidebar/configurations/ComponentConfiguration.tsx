import { useEffect, useMemo, useState, type ReactElement } from "react";
import { Link } from "@tanstack/react-router";
import { Component as ComponentIcon, ExternalLink, RotateCcw, Unlink } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  componentSetting,
  detach,
  resolveComponents,
  validComponentOverrides,
  type ComponentOverride,
  type ComponentOverrides,
} from "@webbuilder/site-runtime/projects/components";
import { elementUtils } from "@webbuilder/site-runtime/elements/lib/elementhelper";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { useEditorContext } from "@/features/editor/context/EditorContext";
import { useCollaborationOptional } from "@/features/collaboration/context/CollaborationContext";
import { useProjectComponents } from "../../../hooks/useProjectComponents";
import { useEditorPermissions } from "../../../hooks/useEditorPermissions";
import { useSelectionStore } from "../../../store/selection-store";
import { ElementStore } from "../../../store/element-store";
import {
  ComponentOverrideCard,
  buildOverrideNodeEntries,
  overrideFieldBaseline,
  type OverrideNodeEntry,
} from "./ComponentOverrideCard";

export function ComponentConfiguration({
  element,
}: {
  element: EditorElement;
}): ReactElement | null {
  const { projectId, editor, setMode } = useEditorContext();
  const permissions = useEditorPermissions(projectId);
  const collaboration = useCollaborationOptional();
  const source = useProjectComponents();
  const [filterEditedOnly, setFilterEditedOnly] = useState(false);
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string> | null>(null);

  const setting = componentSetting(element);

  useEffect(() => {
    return () => {
      useSelectionStore.getState().setHighlightedElement(undefined);
    };
  }, [element.id]);

  const entries: OverrideNodeEntry[] = useMemo(() => {
    if (!setting) return [];
    const root = source.roots.get(setting.pageId);
    if (root?.id !== setting.rootId) return [];
    const resolved = resolveComponents([root], source.elements, source.pageIds);
    return buildOverrideNodeEntries(root, resolved, element.id);
  }, [element.id, setting, source.elements, source.pageIds, source.roots]);

  if (!setting) return null;

  const page = source.pages.find((p) => p.Id === setting.pageId);
  const editable =
    !editor.isReadOnly &&
    !editor.isLocked &&
    !editor.isLoading &&
    !!collaboration?.isSynced &&
    permissions.canEditElements &&
    !source.isLoading &&
    !source.isError;
  const overrides = setting.overrides;
  const defaultCollapseAll = entries.length > 2;
  const isNodeExpanded = (nodeId: string): boolean =>
    expandedIds ? expandedIds.has(nodeId) : !defaultCollapseAll;
  const allExpanded = entries.length > 0 && entries.every((e) => isNodeExpanded(e.node.id));

  const toggleNodeExpanded = (nodeId: string, next: boolean): void => {
    setExpandedIds((prev) => {
      const base =
        prev ?? new Set(defaultCollapseAll ? [] : entries.map((item) => item.node.id));
      const updated = new Set(base);
      if (next) updated.add(nodeId);
      else updated.delete(nodeId);
      return updated;
    });
  };

  const toggleAllExpanded = (): void => {
    setExpandedIds(allExpanded ? new Set() : new Set(entries.map((item) => item.node.id)));
  };

  const editedCount = entries.filter(({ node }) => {
    const nodeOverrides = overrides?.[node.id];
    if (!nodeOverrides) return false;
    return (Object.keys(nodeOverrides) as (keyof ComponentOverride)[]).some((field) => {
      const val = nodeOverrides[field];
      return typeof val === "string" && val !== overrideFieldBaseline(node, field);
    });
  }).length;

  function setOverrides(next?: ComponentOverrides): void {
    if (!setting || !editable) return;
    if (next && !validComponentOverrides(next)) {
      toast.error("The component overrides exceed the size limit.");
      return;
    }
    const { pageId, rootId } = setting;
    ElementStore.getState().updateElement(element.id, {
      settings: {
        ...element.settings,
        component: { pageId, rootId, ...(next && { overrides: next }) },
      },
    });
  }

  function changeField(
    nodeId: string,
    field: keyof ComponentOverride,
    value: string,
    baseline: string,
  ): void {
    const next: Record<string, ComponentOverride> = { ...overrides };
    const fields: ComponentOverride = { ...next[nodeId] };
    if (value === baseline) delete fields[field];
    else fields[field] = value;
    if (Object.keys(fields).length) next[nodeId] = fields;
    else delete next[nodeId];
    setOverrides(Object.keys(next).length ? next : undefined);
  }

  function resetNode(nodeId: string): void {
    if (!overrides?.[nodeId]) return;
    const next: Record<string, ComponentOverride> = { ...overrides };
    delete next[nodeId];
    setOverrides(Object.keys(next).length ? next : undefined);
  }

  function detachInstance(): void {
    if (!editable) return;
    const store = ElementStore.getState();
    const live = elementUtils.findById(store.elements, element.id);
    if (!live || !componentSetting(live)) return;
    const next = detach(live, source.elements, source.pageIds);
    store.replaceTree(elementUtils.mapUpdateById(store.elements, element.id, () => next));
    useSelectionStore.setState({ selectedElementId: next.id, highlightedElement: undefined });
  }

  const visibleEntries =
    filterEditedOnly && editedCount > 0
      ? entries.filter(({ node }) => Boolean(overrides?.[node.id]))
      : entries;

  return (
    <div className="min-h-0 min-w-0 flex-1 space-y-3.5 overflow-x-hidden overflow-y-auto p-3 text-xs">
      <div className="min-w-0 space-y-2.5 rounded-lg border border-border/80 bg-muted/30 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-violet-500/15 text-violet-400">
              <ComponentIcon className="h-3.5 w-3.5" />
            </span>
            <p className="truncate font-semibold text-foreground">
              {page?.Name ?? (source.isLoading ? "Loading component…" : "Missing component")}
            </p>
          </div>
          {editedCount > 0 && (
            <span className="shrink-0 rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-medium text-violet-300">
              {editedCount} edited
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {projectId && page && (
            <Button size="sm" variant="outline" className="h-7 flex-1 gap-1.5 text-[11px]" asChild>
              <Link
                to="/editor/$id"
                params={{ id: projectId }}
                search={{ page: page.Id }}
                onClick={() => setMode("editor")}
              >
                <ExternalLink className="h-3 w-3" />
                Edit component
              </Link>
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1.5 text-[11px]"
            disabled={!editable || !permissions.canCreateElements}
            onClick={detachInstance}
          >
            <Unlink className="h-3 w-3" />
            Detach
          </Button>
        </div>
      </div>

      {source.isError && (
        <p role="alert" className="text-destructive">
          Could not load the component master.
        </p>
      )}

      {(entries.length > 0 || overrides) && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Overrides
              </h3>
              <span className="text-[10px] text-muted-foreground/70">({entries.length})</span>
            </div>
            <div className="flex items-center gap-1">
              {editedCount > 0 && (
                <div className="flex items-center rounded-md border border-border/70 bg-muted/40 p-0.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setFilterEditedOnly(false)}
                    className={cn(
                      "rounded px-1.5 py-0.5 transition-colors",
                      !filterEditedOnly
                        ? "bg-background font-medium text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterEditedOnly(true)}
                    className={cn(
                      "rounded px-1.5 py-0.5 transition-colors",
                      filterEditedOnly
                        ? "bg-background font-medium text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Edited
                  </button>
                </div>
              )}
              <Button
                size="sm"
                variant="ghost"
                className="h-6 gap-1 px-1.5 text-[11px] text-muted-foreground hover:text-foreground"
                disabled={!editable || !overrides}
                onClick={() => setOverrides()}
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </Button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground/80">
            <span>Click an item to edit &amp; highlight it.</span>
            {entries.length > 2 && (
              <button
                type="button"
                onClick={toggleAllExpanded}
                className="shrink-0 font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                {allExpanded ? "Collapse all" : "Expand all"}
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            {visibleEntries.map((entry) => (
              <ComponentOverrideCard
                key={entry.node.id}
                entry={entry}
                override={overrides?.[entry.node.id]}
                editable={editable}
                expanded={isNodeExpanded(entry.node.id)}
                onToggleExpand={toggleNodeExpanded}
                onChangeField={changeField}
                onResetNode={resetNode}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
