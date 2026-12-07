/// <reference path="../../lucide-dynamic.d.ts" />
import React from "react";
import { DynamicIcon, type IconName } from "lucide-react/dynamic.mjs";
import type { IconElement } from "../../types/elements";
import type { ViewProps } from "../view-props";
import { runtimeCn } from "../../preview/runtimeCn";

interface IconViewProps extends ViewProps<IconElement> {
  fallback?: () => React.ReactNode;
}

export default function IconView({ element, rootProps, fallback }: IconViewProps) {
  const size = element.settings?.size ?? 24;
  return (
    <span
      {...rootProps}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        flexShrink: 0,
        ...rootProps.style,
      }}
      className={runtimeCn("inline-flex items-center justify-center shrink-0", rootProps.className)}
    >
      <DynamicIcon
        name={(element.settings?.iconName ?? "star") as IconName}
        size={size}
        strokeWidth={element.settings?.strokeWidth ?? 2}
        color={element.settings?.color || "currentColor"}
        fill={element.settings?.fill || "none"}
        absoluteStrokeWidth={element.settings?.absoluteStrokeWidth}
        fallback={fallback}
      />
    </span>
  );
}
