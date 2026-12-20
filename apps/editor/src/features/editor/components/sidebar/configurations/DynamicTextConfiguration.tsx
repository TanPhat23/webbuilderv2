import React from "react";
import { Code2, Database, Type } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useElementStore, useUpdateElement } from "@/features/editor";
import { useEditorContext } from "@/features/editor/context/EditorContext";
import {
  formatFriendlyCodeText,
  hasCodeTextBinding,
  isInsideRepeatingElement,
  stripCodeTextSetting,
} from "@/features/editor/components/elements/shared/canvasCodeBindings";
import { showSuccessToast } from "@/utils/errors/errorToast";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";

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
  const updateElement = useUpdateElement();
  const elements = useElementStore((s) => s.elements);
  const { editor, setMode, setEditingMode } = useEditorContext();

  if (!hasCodeTextBinding(element.settings)) {
    return null;
  }

  const disabled = Boolean(editor.isReadOnly || editor.isLocked);
  const friendlyLabel = formatFriendlyCodeText(element.settings);
  const repeating = isInsideRepeatingElement(elements, element.id);

  const handleReplaceWithFixedText = (): void => {
    if (disabled) return;
    const nextContent = readVisibleCanvasText(element.id) ?? friendlyLabel ?? "Text";
    const nextSettings = stripCodeTextSetting(element.settings);
    updateElement(element.id, {
      content: nextContent,
      settings: nextSettings,
    } as Parameters<typeof updateElement>[1]);
    showSuccessToast("Replaced with fixed text — double-click on the canvas to edit");
  };

  return (
    <div className="border-b border-border px-3 py-3 space-y-2.5 bg-muted/20">
      <div className="flex items-start gap-2">
        <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded bg-primary/10 text-primary">
          <Database className="h-3 w-3" />
        </div>
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-medium text-foreground">Dynamic text</p>
          <p className="text-[11px] leading-snug text-muted-foreground">
            {repeating
              ? "Updates automatically from your card data. Replacing it with fixed text affects every card."
              : "Updates automatically from your site's data or code."}
          </p>
        </div>
      </div>

      {friendlyLabel && (
        <div className="rounded border border-border bg-background px-2 py-1 text-[11px] text-foreground truncate">
          <span className="text-muted-foreground">Showing: </span>
          <span className="font-medium">{friendlyLabel}</span>
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={disabled}
          onClick={handleReplaceWithFixedText}
          className="h-7 justify-start gap-1.5 text-[11px]"
        >
          <Type className="h-3 w-3" />
          Replace with fixed text
        </Button>
        <div className="grid grid-cols-2 gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setMode("cms")}
            className="h-7 justify-start gap-1.5 text-[11px]"
          >
            <Database className="h-3 w-3" />
            Open CMS
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setEditingMode("code")}
            className="h-7 justify-start gap-1.5 text-[11px]"
          >
            <Code2 className="h-3 w-3" />
            Edit code
          </Button>
        </div>
      </div>
    </div>
  );
}
