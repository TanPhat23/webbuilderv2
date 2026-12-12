import React, { useState } from "react";
import type { AlertElement, AlertVariant } from "../../types/elements";
import type { ViewProps } from "../view-props";
import { runtimeCn } from "../../preview/runtimeCn";

const ALERT_STYLES: Readonly<Record<AlertVariant, string>> = {
  info: "border-blue-500/30 bg-blue-500/10 text-blue-900 dark:text-blue-200",
  success: "border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200",
  warning: "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200",
  destructive: "border-destructive/40 bg-destructive/10 text-destructive",
};

function AlertIcon({ variant }: { variant: AlertVariant }): React.JSX.Element {
  if (variant === "success") {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 mt-0.5">
        <circle cx="12" cy="12" r="10" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    );
  }
  if (variant === "warning" || variant === "destructive") {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 mt-0.5">
        <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
        <path d="M12 9v4" />
        <path d="M12 17h.01" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 mt-0.5">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </svg>
  );
}

export default function AlertView({
  element,
  rootProps,
  children,
  mode,
}: ViewProps<AlertElement>): React.JSX.Element | null {
  const settings = element.settings;
  const variant: AlertVariant = settings?.variant ?? "info";
  const title = settings?.title ?? "Heads up!";
  const showIcon = settings?.showIcon !== false;
  const dismissible = Boolean(settings?.dismissible);
  const [dismissed, setDismissed] = useState<boolean>(false);

  if (dismissed && mode === "preview") {
    return null;
  }

  return (
    <div
      {...rootProps}
      role="alert"
      className={runtimeCn(
        "w-full flex items-start gap-3 rounded-xl border px-4 py-3 text-sm",
        ALERT_STYLES[variant],
        typeof rootProps.className === "string" ? rootProps.className : undefined,
      )}
    >
      {showIcon && <AlertIcon variant={variant} />}
      <div className="flex-1 min-w-0">
        {title && <div className="font-semibold leading-snug">{title}</div>}
        <div className="mt-0.5 opacity-90 leading-relaxed">
          {children ?? (element.content || "Use alerts to highlight important messages or status updates.")}
        </div>
      </div>
      {dismissible && (
        <button
          type="button"
          aria-label="Dismiss alert"
          onClick={(e) => {
            e.stopPropagation();
            if (mode === "preview") setDismissed(true);
          }}
          className="shrink-0 rounded-md p-1 opacity-70 hover:opacity-100 transition-opacity cursor-pointer"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
      )}
    </div>
  );
}
