import type { ReactElement } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import { BREAKPOINTS, type Breakpoint } from "./styleModel";
import { useTranslation } from "@/features/i18n";

export interface BreakpointButtonsProps {
  readonly value: Breakpoint;
  readonly onChange: (breakpoint: Breakpoint) => void;
}

export function BreakpointButtons({
  value,
  onChange,
}: BreakpointButtonsProps): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      role="radiogroup"
      aria-label={t("editor.breakpoint.ariaLabel")}
      className="grid w-full grid-cols-5 gap-0.5 rounded-md border border-border/60 bg-muted/60 p-0.5 dark:bg-background/60"
    >
      {BREAKPOINTS.map((b) => {
        const active = value === b.id;
        return (
          <Tooltip key={b.id}>
            <TooltipTrigger asChild>
              <button
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onChange(b.id)}
                className={cn(
                  "h-6 min-w-0 rounded-[4px] px-1 text-[11px] font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                  active
                    ? "bg-background text-foreground shadow-xs dark:bg-muted dark:shadow-none"
                    : "text-muted-foreground hover:bg-background/50 hover:text-foreground dark:hover:bg-muted/50",
                )}
              >
                {b.label}
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="text-xs">
              {t("editor.breakpoint.tooltip", { label: b.label, minWidth: b.minWidth })}
            </TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}
