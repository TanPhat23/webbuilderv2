import type { ReactElement } from "react";
import { ChevronDown, Monitor, Smartphone, Tablet, ZoomIn, ZoomOut } from "lucide-react";
import type { Breakpoint } from "@webbuilder/site-runtime/types/elements";
import type { Viewport } from "@/features/editor/context/EditorContext";
import {
  ZOOM_PRESETS,
  computeEffectiveZoom,
  useCanvasViewportStore,
} from "@/features/editor/store/canvas-viewport-store";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import { useTranslation } from "@/features/i18n";

export interface ViewportControlsProps {
  currentView?: Viewport;
  setCurrentView?: (view: Viewport) => void;
  className?: string;
}

const VIEWPORT_OPTIONS = [
  { view: "mobile" as const, icon: Smartphone, labelKey: "editor.viewport.mobile" },
  { view: "tablet" as const, icon: Tablet, labelKey: "editor.viewport.tablet" },
  { view: "desktop" as const, icon: Monitor, labelKey: "editor.viewport.desktop" },
] as const;

const BREAKPOINT_LABELS: Readonly<Record<Breakpoint, string>> = {
  default: "Base",
  sm: "SM",
  md: "MD",
  lg: "LG",
  xl: "XL",
};

export default function ViewportControls({
  currentView,
  setCurrentView,
  className,
}: ViewportControlsProps): ReactElement {
  const { t } = useTranslation();
  const frameWidthPx = useCanvasViewportStore((s) => s.frameWidthPx);
  const preset = useCanvasViewportStore((s) => s.preset);
  const activeBreakpoint = useCanvasViewportStore((s) => s.activeBreakpoint);
  const zoomMode = useCanvasViewportStore((s) => s.zoomMode);
  const manualZoom = useCanvasViewportStore((s) => s.manualZoom);
  const stageWidthPx = useCanvasViewportStore((s) => s.stageWidthPx);
  const fitInsets = useCanvasViewportStore((s) => s.fitInsets);
  const resetZoomToFit = useCanvasViewportStore((s) => s.resetZoomToFit);
  const setManualZoom = useCanvasViewportStore((s) => s.setManualZoom);
  const stepZoom = useCanvasViewportStore((s) => s.stepZoom);

  const effectiveZoom = computeEffectiveZoom({
    zoomMode,
    manualZoom,
    frameWidthPx,
    stageWidthPx,
    fitInsets,
  });
  const activeView = currentView ?? (preset === "custom" ? null : preset);

  return (
    <div
      className={cn(
        "flex h-8 shrink-0 items-center rounded-lg border border-border/80 bg-muted/40 p-0.5",
        className,
      )}
    >
      <div className="flex h-full items-center gap-0.5">
        {VIEWPORT_OPTIONS.map(({ view, icon: Icon, labelKey }) => {
          const active = activeView === view;
          const label = t(labelKey);
          return (
            <Tooltip key={view}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => {
                    useCanvasViewportStore.getState().setPreset(view);
                    setCurrentView?.(view);
                  }}
                  aria-pressed={active}
                  aria-label={label}
                  className={cn(
                    "inline-flex size-7 items-center justify-center rounded-md transition-all",
                    active
                      ? "bg-background text-foreground shadow-xs ring-1 ring-border/60"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="size-3.5" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{label}</TooltipContent>
            </Tooltip>
          );
        })}
      </div>

      <Separator orientation="vertical" className="mx-1 hidden h-4 sm:block" />

      <span
        aria-label={t("editor.viewport.widthAria", { width: frameWidthPx })}
        className="hidden items-center gap-1 px-1.5 font-mono text-[11px] text-muted-foreground tabular-nums select-none sm:inline-flex"
      >
        <span>{frameWidthPx}px</span>
        <span className="font-sans text-[10px] font-medium text-foreground/75">
          {BREAKPOINT_LABELS[activeBreakpoint]}
        </span>
      </span>

      <Separator orientation="vertical" className="mx-0.5 h-4" />

      <div className="flex h-full items-center">
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => resetZoomToFit()}
              aria-label={t("editor.viewport.resetZoom")}
              className={cn(
                "inline-flex h-full items-center rounded-l-md pl-2 pr-1 font-mono text-[11px] tabular-nums transition-colors select-none",
                zoomMode === "fit"
                  ? "text-muted-foreground hover:text-foreground"
                  : "bg-background text-foreground shadow-xs ring-1 ring-border/60",
              )}
            >
              {Math.round(effectiveZoom * 100)}%
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {zoomMode === "fit"
              ? t("editor.viewport.autoFitZoom")
              : t("editor.viewport.resetZoom")}{" "}
            <kbd className="ml-1 font-mono text-[10px] opacity-60">⌘0</kbd>
          </TooltipContent>
        </Tooltip>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={t("editor.viewport.zoomOptions")}
              className="inline-flex h-full items-center rounded-r-md px-1 text-muted-foreground transition-colors hover:text-foreground"
            >
              <ChevronDown className="size-3" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem onSelect={() => resetZoomToFit()}>
              {t("editor.viewport.fitToScreen")}
              <span className="ml-auto font-mono text-[10px] tracking-widest text-muted-foreground">
                ⌘0
              </span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {ZOOM_PRESETS.map((presetZoom) => {
              const pct = Math.round(presetZoom * 100);
              const isCurrent =
                zoomMode === "manual" && Math.abs(manualZoom - presetZoom) < 0.005;
              return (
                <DropdownMenuItem
                  key={pct}
                  onSelect={() => setManualZoom(presetZoom)}
                  className={cn(isCurrent && "font-medium text-foreground")}
                >
                  <span className="font-mono tabular-nums">{pct}%</span>
                  {pct === 100 ? (
                    <span className="ml-auto font-mono text-[10px] tracking-widest text-muted-foreground">
                      ⌘1
                    </span>
                  ) : null}
                </DropdownMenuItem>
              );
            })}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => stepZoom("in")}>
              <ZoomIn className="mr-2 size-3.5" />
              {t("editor.viewport.zoomIn")}
              <span className="ml-auto font-mono text-[10px] tracking-widest text-muted-foreground">
                ⌘+
              </span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => stepZoom("out")}>
              <ZoomOut className="mr-2 size-3.5" />
              {t("editor.viewport.zoomOut")}
              <span className="ml-auto font-mono text-[10px] tracking-widest text-muted-foreground">
                ⌘-
              </span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
