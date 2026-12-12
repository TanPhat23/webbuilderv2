import React, { useState } from "react";
import type { SliderElement } from "../../types/elements";
import type { ViewProps } from "../view-props";
import { runtimeCn } from "../../preview/runtimeCn";

export default function SliderView({
  element,
  rootProps,
}: ViewProps<SliderElement>): React.JSX.Element {
  const settings = element.settings;
  const min = settings?.min ?? 0;
  const max = settings?.max ?? 100;
  const step = settings?.step ?? 1;
  const showValue = settings?.showValue !== false;
  const unit = settings?.unit ?? "";
  const disabled = Boolean(settings?.disabled);
  const label = settings?.label;

  const [value, setValue] = useState<number>(
    settings?.defaultValue ?? Math.round((min + max) / 2),
  );

  const clamped = Math.min(max, Math.max(min, value));

  return (
    <div
      {...rootProps}
      className={runtimeCn(
        "w-full flex flex-col gap-1.5",
        disabled && "opacity-50",
        typeof rootProps.className === "string" ? rootProps.className : undefined,
      )}
    >
      {(label || showValue) && (
        <div className="flex items-center justify-between gap-2 text-xs">
          {label ? (
            <span className="font-medium text-foreground">{label}</span>
          ) : (
            <span />
          )}
          {showValue && (
            <span className="font-mono text-muted-foreground tabular-nums">
              {clamped}
              {unit}
            </span>
          )}
        </div>
      )}
      <input
        type="range"
        name={settings?.name}
        min={min}
        max={max}
        step={step}
        value={clamped}
        disabled={disabled}
        onChange={(e) => setValue(Number(e.target.value))}
        onClick={(e) => e.stopPropagation()}
        className="w-full h-2 rounded-full accent-primary cursor-pointer disabled:cursor-not-allowed"
      />
    </div>
  );
}
