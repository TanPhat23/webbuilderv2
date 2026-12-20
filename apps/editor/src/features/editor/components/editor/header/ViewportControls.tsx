import type { ReactElement } from "react";
import { Monitor, Smartphone, Tablet } from "lucide-react";
import type { Breakpoint } from "@webbuilder/site-runtime/types/elements";
import type { Viewport } from "@/features/editor/context/EditorContext";
import {
  computeEffectiveZoom,
  useCanvasViewportStore,
} from "@/features/editor/store/canvas-viewport-store";
import { Separator } from "@/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@webbuilder/site-runtime/lib/utils";

export interface ViewportControlsProps {
  currentView?: Viewport;
  setCurrentView?: (view: Viewport) => void;
  className?: string;
}

const VIEWPORT_OPTIONS = [
  { view: "mobile" as const, icon: Smartphone, label: "Mobile" },
  { view: "tablet" as const, icon: Tablet, label: "Tablet" },
  { view: "desktop" as const, icon: Monitor, label: "Desktop" },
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
  const frameWidthPx = useCanvasViewportStore((s) => s.frameWidthPx);
  const preset = useCanvasViewportStore((s) => s.preset);
  const activeBreakpoint = useCanvasViewportStore((s) => s.activeBreakpoint);
  const zoomMode = useCanvasViewportStore((s) => s.zoomMode);
  const manualZoom = useCanvasViewportStore((s) => s.manualZoom);
  const stageWidthPx = useCanvasViewportStore((s) => s.stageWidthPx);
  const fitInsets = useCanvasViewportStore((s) => s.fitInsets);
  const resetZoomToFit = useCanvasViewportStore((s) => s.resetZoomToFit);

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
        {VIEWPORT_OPTIONS.map(({ view, icon: Icon, label }) => {
          const active = activeView === view;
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
        aria-label={`Active viewport width: ${frameWidthPx}px`}
        className="hidden items-center gap-1 px-1.5 font-mono text-[11px] text-muted-foreground tabular-nums select-none sm:inline-flex"
      >
        <span>{frameWidthPx}px</span>
        <span className="font-sans text-[10px] font-medium text-foreground/75">
          {BREAKPOINT_LABELS[activeBreakpoint]}
        </span>
      </span>

      <Separator orientation="vertical" className="mx-0.5 h-4" />

      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={() => resetZoomToFit()}
            aria-label="Reset zoom to fit"
            className={cn(
              "inline-flex h-full items-center rounded-md px-2 font-mono text-[11px] tabular-nums transition-colors select-none",
              zoomMode === "fit"
                ? "text-muted-foreground hover:text-foreground"
                : "bg-background text-foreground shadow-xs ring-1 ring-border/60",
            )}
          >
            {Math.round(effectiveZoom * 100)}%
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          {zoomMode === "fit" ? "Auto-fit zoom (click to reset)" : "Reset zoom to fit"}
        </TooltipContent>
      </Tooltip>
    </div>
  );
}
