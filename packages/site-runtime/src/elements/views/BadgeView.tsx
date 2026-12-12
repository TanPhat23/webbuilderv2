import React from "react";
import type { BadgeElement, BadgeVariant } from "../../types/elements";
import type { ViewProps } from "../view-props";
import { runtimeCn } from "../../preview/runtimeCn";

const VARIANT_CLASSES: Readonly<Record<BadgeVariant, string>> = {
  default: "bg-primary text-primary-foreground border-transparent",
  secondary: "bg-secondary text-secondary-foreground border-transparent",
  outline: "bg-transparent text-foreground border-border",
  destructive: "bg-destructive/15 text-destructive border-destructive/30",
  success: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  warning: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
};

const SIZE_CLASSES = {
  sm: "px-2 py-0.5 text-[11px]",
  md: "px-2.5 py-0.5 text-xs",
  lg: "px-3 py-1 text-sm",
} as const;

export default function BadgeView({
  element,
  rootProps,
  children,
}: ViewProps<BadgeElement>): React.JSX.Element {
  const settings = element.settings;
  const variant: BadgeVariant = settings?.variant ?? "default";
  const size = settings?.size ?? "md";
  const showDot = Boolean(settings?.dot);

  return (
    <span
      {...rootProps}
      className={runtimeCn(
        "inline-flex items-center gap-1.5 rounded-full border font-medium leading-none whitespace-nowrap",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        typeof rootProps.className === "string" ? rootProps.className : undefined,
      )}
    >
      {showDot && (
        <span
          aria-hidden="true"
          className="h-1.5 w-1.5 rounded-full bg-current opacity-85"
        />
      )}
      {children ?? (element.content || "Badge")}
    </span>
  );
}
