import React, { useState } from "react";
import type { RatingElement } from "../../types/elements";
import type { ViewProps } from "../view-props";
import { runtimeCn } from "../../preview/runtimeCn";

const STAR_PX = {
  sm: 14,
  md: 20,
  lg: 26,
} as const;

export default function RatingView({
  element,
  rootProps,
}: ViewProps<RatingElement>): React.JSX.Element {
  const settings = element.settings;
  const max = Math.max(1, Math.min(10, settings?.max ?? 5));
  const readonly = Boolean(settings?.readonly);
  const size = settings?.size ?? "md";
  const showValue = Boolean(settings?.showValue);
  const starColor = settings?.color || "#f59e0b";

  const [value, setValue] = useState<number>(settings?.value ?? 4);
  const [hovered, setHovered] = useState<number | null>(null);

  const displayVal = hovered ?? value;
  const px = STAR_PX[size];

  return (
    <div
      {...rootProps}
      role="radiogroup"
      aria-label="Rating"
      className={runtimeCn(
        "inline-flex items-center gap-1",
        typeof rootProps.className === "string" ? rootProps.className : undefined,
      )}
      onMouseLeave={() => setHovered(null)}
    >
      {settings?.name && (
        <input type="hidden" name={settings.name} value={value} />
      )}
      {Array.from({ length: max }, (_, idx) => {
        const starNum = idx + 1;
        const filled = starNum <= displayVal;
        return (
          <button
            key={starNum}
            type="button"
            disabled={readonly}
            aria-label={`${starNum} out of ${max} stars`}
            onMouseEnter={() => {
              if (!readonly) setHovered(starNum);
            }}
            onClick={(e) => {
              e.stopPropagation();
              if (!readonly) setValue(starNum);
            }}
            className={runtimeCn(
              "p-0 bg-transparent border-0 transition-transform",
              readonly ? "cursor-default" : "cursor-pointer hover:scale-110",
            )}
          >
            <svg
              width={px}
              height={px}
              viewBox="0 0 24 24"
              fill={filled ? starColor : "none"}
              stroke={filled ? starColor : "currentColor"}
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={filled ? "" : "text-muted-foreground/40"}
            >
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
            </svg>
          </button>
        );
      })}
      {showValue && (
        <span className="ml-1.5 text-xs font-medium text-muted-foreground tabular-nums">
          {value}/{max}
        </span>
      )}
    </div>
  );
}
