import React, { useState } from "react";
import type { SwitchElement } from "../../types/elements";
import type { ViewProps } from "../view-props";
import { runtimeCn } from "../../preview/runtimeCn";

const TRACK_SIZES = {
  sm: { track: "h-4 w-7", thumb: "h-3 w-3", on: "translate-x-3" },
  md: { track: "h-5 w-9", thumb: "h-4 w-4", on: "translate-x-4" },
  lg: { track: "h-6 w-11", thumb: "h-5 w-5", on: "translate-x-5" },
} as const;

export default function SwitchView({
  element,
  rootProps,
}: ViewProps<SwitchElement>): React.JSX.Element {
  const settings = element.settings;
  const size = settings?.size ?? "md";
  const disabled = Boolean(settings?.disabled);
  const label = settings?.label ?? element.content;
  const [internalChecked, setInternalChecked] = useState<boolean>(
    Boolean(settings?.checked ?? settings?.defaultChecked ?? false),
  );

  const isControlled = typeof settings?.checked === "boolean";
  const checked = isControlled ? Boolean(settings?.checked) : internalChecked;
  const sizing = TRACK_SIZES[size];

  const toggle = (e: React.MouseEvent<HTMLButtonElement>): void => {
    e.stopPropagation();
    if (disabled) return;
    setInternalChecked((prev) => !prev);
  };

  return (
    <label
      {...rootProps}
      className={runtimeCn(
        "inline-flex items-center gap-2.5 select-none",
        disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer",
        typeof rootProps.className === "string" ? rootProps.className : undefined,
      )}
    >
      {settings?.name && (
        <input
          type="checkbox"
          name={settings.name}
          checked={checked}
          readOnly
          className="sr-only"
        />
      )}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={toggle}
        className={runtimeCn(
          "relative inline-flex shrink-0 items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
          sizing.track,
          checked ? "bg-primary" : "bg-muted-foreground/30",
        )}
      >
        <span
          aria-hidden="true"
          className={runtimeCn(
            "pointer-events-none block rounded-full bg-white shadow-xs transition-transform",
            sizing.thumb,
            checked ? sizing.on : "translate-x-0",
          )}
        />
      </button>
      {label && <span className="text-sm text-foreground">{label}</span>}
    </label>
  );
}
