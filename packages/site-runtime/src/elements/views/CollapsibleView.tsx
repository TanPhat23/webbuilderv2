import React, { useState } from "react";
import type { CollapsibleElement } from "../../types/elements";
import type { ViewProps } from "../view-props";
import { runtimeCn } from "../../preview/runtimeCn";

export default function CollapsibleView({
  element,
  rootProps,
  children,
}: ViewProps<CollapsibleElement>): React.JSX.Element {
  const settings = element.settings;
  const title = settings?.title || element.content || "Show details";
  const disabled = Boolean(settings?.disabled);
  const [isOpen, setIsOpen] = useState<boolean>(settings?.defaultOpen ?? true);

  return (
    <div
      {...rootProps}
      className={runtimeCn(
        "w-full rounded-xl border border-border bg-card overflow-hidden",
        disabled && "opacity-60",
        typeof rootProps.className === "string" ? rootProps.className : undefined,
      )}
    >
      <button
        type="button"
        disabled={disabled}
        aria-expanded={isOpen}
        onClick={(e) => {
          e.stopPropagation();
          if (!disabled) setIsOpen((prev) => !prev);
        }}
        className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left text-sm font-medium text-foreground hover:bg-muted/40 transition-colors cursor-pointer disabled:cursor-not-allowed"
      >
        <span>{title}</span>
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={runtimeCn(
            "shrink-0 text-muted-foreground transition-transform duration-200",
            isOpen && "rotate-180",
          )}
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {isOpen && (
        <div className="border-t border-border/60 p-4 text-sm text-muted-foreground">
          {children ?? (
            <span>Drop elements inside this Collapsible container.</span>
          )}
        </div>
      )}
    </div>
  );
}
