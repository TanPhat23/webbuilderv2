import { Database, MoreHorizontal } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuGroup,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useElementStore } from "@/features/editor/store/element-store";
import { useEditorChromeStore } from "@/features/editor/store/editor-chrome-store";
import { describeDataBinding } from "@/features/editor/components/elements/shared/canvasCodeBindings";
import { BREAKPOINTS, isTextElement, type Breakpoint } from "./styleModel";
import { useStyleProps } from "./useStyleProps";
import { useStyleClipboard } from "./styleClipboard";
import { LayoutSection } from "./LayoutSection";
import { SpacingSection } from "./SpacingSection";
import { PositionSection } from "./PositionSection";
import { TypographySection } from "./TypographySection";
import { FillSection } from "./FillSection";
import { BorderSection } from "./BorderSection";
import { ShadowSection } from "./ShadowSection";
import { EffectsSection } from "./EffectsSection";
import { AdvancedSection } from "./AdvancedSection";
import { RevealSection } from "./RevealSection";
import { useTranslation } from "@/features/i18n";

export default function StyleTab({ breakpoint }: { breakpoint: Breakpoint }) {
  const { t } = useTranslation();
  const sp = useStyleProps(breakpoint);
  const copied = useStyleClipboard((s) => s.copied);
  const copy = useStyleClipboard((s) => s.copy);
  const elements = useElementStore((s) => s.elements);
  const openInspectorTab = useEditorChromeStore((s) => s.openInspectorTab);
  const element = sp.element;
  if (!element) return null;

  const binding = describeDataBinding(elements, element);
  const bpLabel = BREAKPOINTS.find((b) => b.id === breakpoint)?.label ?? "Base";
  const name = element.name || element.type;

  return (
    // Keyed by element id so per-section UI state (⋯, per-side) resets on selection change.
    <fieldset
      key={`${element.id}:${breakpoint}`}
      disabled={sp.disabled}
      className="m-0 flex min-w-0 flex-col border-0 p-0"
    >
      <div className="flex h-9 items-center gap-2 border-b border-border/60 px-3">
        <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary">
          {element.type}
        </span>
        <span className="min-w-0 flex-1 truncate text-[11px] font-medium">
          {name}
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild disabled={sp.disabled}>
            <button
              type="button"
              aria-label={t("editor.style.actionsAria")}
              className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="text-xs">
            <DropdownMenuGroup>
              <DropdownMenuItem onSelect={() => copy(sp.values)}>
                {t("editor.style.copy", { bp: bpLabel })}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!copied || sp.disabled}
                onSelect={() => copied && sp.replace(copied)}
              >
                {t("editor.style.paste")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={sp.disabled}
                onSelect={() => sp.replace({})}
                className="text-destructive focus:text-destructive"
              >
                {t("editor.style.reset", { bp: bpLabel })}
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {(binding.isDynamicText || binding.isInsideRepeat) && (
        <div className="flex items-start gap-2 border-b border-border/60 bg-primary/5 px-3 py-2">
          <Database className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-[11px] font-medium leading-tight text-foreground">
              {binding.isDynamicText
                ? t("editor.style.dataBound", { source: binding.sourceLabel ?? "dynamic" })
                : t("editor.style.sharedElement", { source: binding.sourceLabel ?? "card" })}
            </p>
            <p className="text-[10px] leading-snug text-muted-foreground">
              {binding.isDynamicText
                ? t("editor.style.dynamicHint")
                : t("editor.style.repeatHint")}
            </p>
            <button
              type="button"
              onClick={() => openInspectorTab("settings")}
              className="text-[10px] font-medium text-primary hover:underline"
            >
              {binding.isDynamicText
                ? t("editor.style.editItemInSettings")
                : t("editor.style.editCardInSettings")}
            </button>
          </div>
        </div>
      )}

      <LayoutSection sp={sp} />
      <SpacingSection sp={sp} />
      <PositionSection sp={sp} />
      {isTextElement(element.type) && <TypographySection sp={sp} />}
      <FillSection sp={sp} />
      <BorderSection sp={sp} />
      <ShadowSection sp={sp} />
      <EffectsSection sp={sp} />
      <RevealSection disabled={sp.disabled} />
      <AdvancedSection disabled={sp.disabled} />
    </fieldset>
  );
}
