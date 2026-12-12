import React, { useState } from "react";
import type { AvatarElement } from "../../types/elements";
import type { ViewProps } from "../view-props";
import { runtimeCn } from "../../preview/runtimeCn";

const SIZE_PX = {
  xs: { box: "h-6 w-6 text-[10px]", dot: "h-1.5 w-1.5" },
  sm: { box: "h-8 w-8 text-xs", dot: "h-2 w-2" },
  md: { box: "h-10 w-10 text-sm", dot: "h-2.5 w-2.5" },
  lg: { box: "h-14 w-14 text-base", dot: "h-3 w-3" },
  xl: { box: "h-20 w-20 text-xl", dot: "h-3.5 w-3.5" },
} as const;

const SHAPE_CLASSES = {
  circle: "rounded-full",
  rounded: "rounded-xl",
  square: "rounded-none",
} as const;

const STATUS_COLORS = {
  none: "",
  online: "bg-emerald-500",
  offline: "bg-slate-400",
  busy: "bg-rose-500",
  away: "bg-amber-400",
} as const;

export default function AvatarView({
  element,
  rootProps,
}: ViewProps<AvatarElement>): React.JSX.Element {
  const settings = element.settings;
  const size = settings?.size ?? "md";
  const shape = settings?.shape ?? "circle";
  const status = settings?.status ?? "none";
  const initials = (settings?.initials || "JD").slice(0, 3).toUpperCase();
  const [imgFailed, setImgFailed] = useState<boolean>(false);

  const hasImage = Boolean(element.src) && !imgFailed;

  return (
    <div
      {...rootProps}
      className={runtimeCn(
        "relative inline-flex items-center justify-center shrink-0 select-none font-semibold bg-primary/15 text-primary border border-border/60 overflow-visible",
        SIZE_PX[size].box,
        SHAPE_CLASSES[shape],
        typeof rootProps.className === "string" ? rootProps.className : undefined,
      )}
    >
      <div className={runtimeCn("h-full w-full overflow-hidden flex items-center justify-center", SHAPE_CLASSES[shape])}>
        {hasImage ? (
          <img
            src={element.src}
            alt={settings?.alt || initials}
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <span>{initials}</span>
        )}
      </div>
      {status !== "none" && (
        <span
          aria-label={`Status: ${status}`}
          className={runtimeCn(
            "absolute bottom-0 right-0 rounded-full ring-2 ring-background",
            SIZE_PX[size].dot,
            STATUS_COLORS[status],
          )}
        />
      )}
    </div>
  );
}
