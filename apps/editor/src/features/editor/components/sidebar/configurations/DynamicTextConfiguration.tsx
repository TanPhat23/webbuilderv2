import React from "react";
import { ArrowUpRight, Code2, Database, Layers, Type } from "lucide-react";
import { elementTree } from "@webbuilder/site-runtime/elements/lib/element-tree-helper";
import { Button } from "@/components/ui/button";
import { useElementStore, useUpdateElement } from "@/features/editor";
import { useEditorContext } from "@/features/editor/context/EditorContext";
import {
  describeDataBinding,
  stripCodeTextSetting,
} from "@/features/editor/components/elements/shared/canvasCodeBindings";
import { SelectionStore } from "@/features/editor/store/selection-store";
import { showSuccessToast } from "@/utils/errors/errorToast";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { useTranslation } from "@/features/i18n";
import { InlineItemEditor } from "./InlineItemEditor";

interface DynamicTextConfigurationProps {
  readonly element: EditorElement;
}

function readVisibleCanvasText(elementId: string): string | undefined {
  const frame = document.getElementById("preview-iframe");
  if (!(frame instanceof HTMLIFrameElement)) return undefined;
  const doc = frame.contentDocument;
  if (!doc) return undefined;
  const escaped =
    typeof CSS !== "undefined" && typeof CSS.escape === "function"
      ? CSS.escape(elementId)
      : elementId.replace(/["\\]/g, "\\$&");
  const node = doc.querySelector<HTMLElement>(`[data-element-id="${escaped}"]`);
  const text = node?.textContent?.trim();
  if (!text) return undefined;
  if (text.startsWith("{") && text.endsWith("}")) return undefined;
  return text;
}

/**
 * Friendly inspector notice for text elements driven by `settings.codeText`
 * (e.g. MCP- or code-generated data expressions). Explains the binding in
 * plain English and offers one-click conversion to editable fixed text.
 */
export function DynamicTextConfiguration({
  element,
}: DynamicTextConfigurationProps): React.ReactElement | null {
  const { t } = useTranslation();
  const updateElement = useUpdateElement();
  const elements = useElementStore((s) => s.elements);
  const { editor, setMode, setEditingMode } = useEditorContext();
  const binding = describeDataBinding(elements, element);

  if (!binding.isDynamicText && !binding.isInsideRepeat) {
    return null;
  }

  const disabled = Boolean(editor.isReadOnly || editor.isLocked);
  const sourceLabel =
    binding.sourceLabel === "Dynamic binding"
      ? t("editor.dynamic.bindingLabel")
      : (binding.sourceLabel ?? t("editor.dynamic.defaultSource"));

  const selectRepeatAncestor = (): void => {
    if (!binding.repeatAncestorId) return;
    const ancestor = elementTree.findById(elements, binding.repeatAncestorId);
    if (ancestor) {
      SelectionStore.getState().setSelectedElement(ancestor);
    }
  };

  if (!binding.isDynamicText) {
    return (
      <>
        <InlineItemEditor element={element} binding={binding} disabled={disabled} />
        <div className="mb-3 rounded-md border border-border bg-muted/20 px-3 py-2.5 space-y-2">
          <div className="flex items-start gap-2">
            <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded bg-primary/10 text-primary">
              <Layers className="h-3 w-3" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-medium text-foreground">{t("editor.dynamic.sharedTitle")}</p>
              <p className="text-[11px] leading-snug text-muted-foreground">
                {t("editor.dynamic.sharedDesc", { source: sourceLabel.toLowerCase() })}
              </p>
            </div>
          </div>
          {binding.repeatAncestorId && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={selectRepeatAncestor}
              className="h-7 w-full justify-start gap-1.5 text-[11px]"
            >
              <Database className="h-3 w-3" />
              {t("editor.dynamic.selectSource")}
            </Button>
          )}
        </div>
      </>
    );
  }

  const handleReplaceWithFixedText = (): void => {
    if (disabled) return;
    const nextContent = readVisibleCanvasText(element.id) ?? binding.friendlyText ?? "Text";
    const nextSettings = stripCodeTextSetting(element.settings);
    updateElement(element.id, {
      content: nextContent,
      settings: nextSettings,
    } as Parameters<typeof updateElement>[1]);
    showSuccessToast(t("editor.dynamic.replacedToast"));
  };

  const primaryDataLabel =
    binding.sourceKind === "appData"
      ? t("editor.dynamic.openAppData")
      : binding.sourceKind === "cms"
        ? t("editor.dynamic.openCmsCollection")
        : binding.sourceKind === "api"
          ? t("editor.dynamic.editApiSource")
          : t("editor.dynamic.openCmsData");

  const handlePrimaryDataAction = (): void => {
    if (binding.sourceKind === "api") {
      selectRepeatAncestor();
      return;
    }
    setMode("cms");
  };

  return (
    <>
      <InlineItemEditor element={element} binding={binding} disabled={disabled} />
      <div className="mb-3 rounded-md border border-border px-3 py-3 space-y-2.5 bg-muted/20">
      <div className="flex items-start gap-2">
        <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded bg-primary/10 text-primary">
          <Database className="h-3 w-3" />
        </div>
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-medium text-foreground">
            {t("editor.dynamic.title", { source: sourceLabel })}
          </p>
          <p className="text-[11px] leading-snug text-muted-foreground">
            {binding.isInsideRepeat
              ? t("editor.dynamic.repeatDesc")
              : t("editor.dynamic.singleDesc")}
          </p>
        </div>
      </div>

      {binding.friendlyText && (
        <div className="rounded border border-border bg-background px-2 py-1 text-[11px] text-foreground truncate">
          <span className="text-muted-foreground">{t("editor.dynamic.field")}</span>
          <span className="font-medium">{binding.friendlyText}</span>
        </div>
      )}

      <div className="space-y-1.5">
        <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          {t("editor.dynamic.whereToEdit")}
        </p>
        <div className="flex flex-col gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="default"
            onClick={handlePrimaryDataAction}
            className="h-7 justify-between gap-1.5 text-[11px]"
          >
            <span className="inline-flex items-center gap-1.5 truncate">
              <Database className="h-3 w-3 shrink-0" />
              {primaryDataLabel}
            </span>
            <ArrowUpRight className="h-3 w-3 shrink-0" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={disabled}
            onClick={handleReplaceWithFixedText}
            className="h-7 justify-start gap-1.5 text-[11px]"
          >
            <Type className="h-3 w-3" />
            {t("editor.dynamic.replaceFixed")}
          </Button>
          <div className="grid grid-cols-2 gap-1.5">
            {binding.repeatAncestorId && binding.sourceKind !== "api" ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={selectRepeatAncestor}
                className="h-7 justify-start gap-1.5 text-[11px]"
              >
                <Layers className="h-3 w-3" />
                {t("editor.dynamic.selectList")}
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setMode("cms")}
                className="h-7 justify-start gap-1.5 text-[11px]"
              >
                <Database className="h-3 w-3" />
                {t("editor.dynamic.openCms")}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setEditingMode("code")}
              className="h-7 justify-start gap-1.5 text-[11px]"
            >
              <Code2 className="h-3 w-3" />
              {t("editor.dynamic.editCode")}
            </Button>
          </div>
        </div>
      </div>
    </div>
    </>
  );
}
