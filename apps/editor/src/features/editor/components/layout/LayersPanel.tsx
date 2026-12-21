import { Layers, PanelRight, Plus, Square, MessageSquare } from "lucide-react";
import { CollaboratorRole } from "@/features/collaboration";
import { useElements } from "@/features/editor";
import { useEditorPermissions } from "@/features/editor/hooks/useEditorPermissions";
import { useEditorContext } from "@/features/editor/context/EditorContext";
import { useAddElement } from "@/features/editor/store/selectors/element-selectors";
import { useSetSelectedElement } from "@/features/editor/store/selectors/selection-selectors";
import { ElementFactory } from "@/features/editor/lib/ElementFactory";
import {
  isOverlayElement,
  type OverlayElementType,
} from "@webbuilder/site-runtime/types/elements/element-types";
import { getViewChildren } from "@webbuilder/site-runtime/elements/element-children";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";

function collectOverlays(elements: readonly EditorElement[]): EditorElement[] {
  const found: EditorElement[] = [];
  const walk = (nodes: readonly EditorElement[]): void => {
    for (const node of nodes) {
      if (isOverlayElement(node.type)) {
        found.push(node);
      } else {
        const children = getViewChildren(node);
        if (children?.length) walk(children);
      }
    }
  };
  walk(elements);
  return found;
}
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import EditorContextMenu from "../EditorContextMenu";
import ElementTreeItem from "../sidebar/ElementTreeItem";
import PanelIntro from "@/components/PanelIntro";
import { useTranslation } from "@/features/i18n";

const OVERLAY_CREATE_OPTIONS: ReadonlyArray<{
  readonly type: OverlayElementType;
  readonly labelKey: string;
  readonly descKey: string;
  readonly icon: typeof Square;
}> = [
  {
    type: "Dialog",
    labelKey: "editor.layers.overlay.dialog",
    descKey: "editor.layers.overlay.dialogDesc",
    icon: Square,
  },
  {
    type: "Drawer",
    labelKey: "editor.layers.overlay.drawer",
    descKey: "editor.layers.overlay.drawerDesc",
    icon: PanelRight,
  },
  {
    type: "Popover",
    labelKey: "editor.layers.overlay.popover",
    descKey: "editor.layers.overlay.popoverDesc",
    icon: MessageSquare,
  },
];

export default function LayersPanel() {
  const { t } = useTranslation();
  const elements = useElements();
  const { editor, projectId, pageId } = useEditorContext();
  const { role, canCreateElements } = useEditorPermissions(projectId);
  const addElement = useAddElement();
  const setSelectedElement = useSetSelectedElement();

  const pageElements = elements.filter((el) => !isOverlayElement(el.type));
  const overlayElements = collectOverlays(elements);

  const canAddOverlay =
    role !== CollaboratorRole.VIEWER &&
    canCreateElements &&
    !editor.isReadOnly &&
    !editor.isLocked &&
    Boolean(pageId);

  const handleAddOverlay = (type: OverlayElementType): void => {
    if (!pageId) return;
    const created = ElementFactory.getInstance().createElement({
      type,
      pageId,
    });
    if (!created) return;
    addElement(created);
    setSelectedElement(created);
  };

  if (elements.length === 0 && !canAddOverlay) {
    return (
      <PanelIntro
        icon={Layers}
        title={t("editor.layers.emptyTitle")}
        description={t("editor.layers.emptyDescription")}
      />
    );
  }

  const tree = (
    <div
      role="tree"
      aria-label={t("editor.layers.ariaLabel")}
      className="flex flex-col py-1.5"
      onContextMenu={(event) => {
        if (!(event.target as Element).closest?.("[data-layer-row]")) event.preventDefault();
      }}
    >
      <div className="px-2.5 pb-1 pt-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80">
        {t("editor.layers.page")}
      </div>
      {pageElements.length === 0 ? (
        <p className="px-3 py-2 text-xs text-muted-foreground/70">
          {t("editor.layers.noPageElements")}
        </p>
      ) : (
        pageElements.map((element) => (
          <ElementTreeItem key={element.id} element={element} excludeOverlays />
        ))
      )}

      <div className="mt-3 border-t border-border/60 pt-2">
        <div className="flex items-center justify-between px-2.5 pb-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80">
            {t("editor.layers.overlays")}
            {overlayElements.length > 0 ? ` (${overlayElements.length})` : ""}
          </span>
          {canAddOverlay && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-5 w-5 text-muted-foreground hover:text-foreground"
                  aria-label={t("editor.layers.addOverlay")}
                >
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                {OVERLAY_CREATE_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  return (
                    <DropdownMenuItem
                      key={opt.type}
                      onSelect={() => handleAddOverlay(opt.type)}
                      className="flex items-start gap-2 py-2"
                    >
                      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <div className="flex flex-col">
                        <span className="text-xs font-medium">{t(opt.labelKey)}</span>
                        <span className="text-[11px] text-muted-foreground">
                          {t(opt.descKey)}
                        </span>
                      </div>
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        {overlayElements.length === 0 ? (
          <p className="px-3 py-1.5 text-[11px] leading-snug text-muted-foreground/70">
            {t("editor.layers.overlaysEmpty")}
          </p>
        ) : (
          overlayElements.map((element) => (
            <ElementTreeItem key={element.id} element={element} />
          ))
        )}
      </div>
    </div>
  );

  if (role === CollaboratorRole.VIEWER) return tree;
  return (
    <EditorContextMenu isReadOnly={editor.isReadOnly} isLocked={editor.isLocked}>
      {tree}
    </EditorContextMenu>
  );
}
