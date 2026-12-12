import React from "react";
import type { SkeletonElement } from "../../types/elements";
import type { ViewProps } from "../view-props";
import { runtimeCn } from "../../preview/runtimeCn";

export default function SkeletonView({
  element,
  rootProps,
}: ViewProps<SkeletonElement>): React.JSX.Element {
  const settings = element.settings;
  const variant = settings?.variant ?? "rect";
  const lines = Math.max(1, Math.min(10, settings?.lines ?? 3));
  const animated = settings?.animated !== false;
  const pulse = animated ? "animate-pulse" : "";

  if (variant === "circle") {
    return (
      <div
        {...rootProps}
        aria-hidden="true"
        className={runtimeCn(
          "h-12 w-12 rounded-full bg-muted",
          pulse,
          typeof rootProps.className === "string" ? rootProps.className : undefined,
        )}
      />
    );
  }

  if (variant === "text") {
    return (
      <div
        {...rootProps}
        aria-hidden="true"
        className={runtimeCn(
          "w-full flex flex-col gap-2",
          typeof rootProps.className === "string" ? rootProps.className : undefined,
        )}
      >
        {Array.from({ length: lines }, (_, idx) => (
          <div
            key={idx}
            className={runtimeCn(
              "h-3.5 rounded-md bg-muted",
              pulse,
              idx === lines - 1 && lines > 1 ? "w-2/3" : "w-full",
            )}
          />
        ))}
      </div>
    );
  }

  if (variant === "card") {
    return (
      <div
        {...rootProps}
        aria-hidden="true"
        className={runtimeCn(
          "w-full rounded-xl border border-border p-4 flex flex-col gap-3 bg-card",
          typeof rootProps.className === "string" ? rootProps.className : undefined,
        )}
      >
        <div className={runtimeCn("h-36 w-full rounded-lg bg-muted", pulse)} />
        <div className={runtimeCn("h-4 w-3/4 rounded-md bg-muted", pulse)} />
        <div className={runtimeCn("h-3 w-1/2 rounded-md bg-muted", pulse)} />
      </div>
    );
  }

  return (
    <div
      {...rootProps}
      aria-hidden="true"
      className={runtimeCn(
        "h-24 w-full rounded-lg bg-muted",
        pulse,
        typeof rootProps.className === "string" ? rootProps.className : undefined,
      )}
    />
  );
}
