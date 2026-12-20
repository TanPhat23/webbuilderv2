import React, { type ReactElement } from "react";
import IconView from "@webbuilder/site-runtime/elements/views/IconView";
import { EditorComponentProps } from "@/features/editor";
import { IconElement } from "@/features/editor";
import { useCanvasElement } from "./shared";

const IconComponent = ({ element }: EditorComponentProps): ReactElement => {
  const iconElement = element as IconElement;
  const { rootProps } = useCanvasElement(iconElement);
  const size = iconElement.settings?.size ?? 24;

  // DynamicIcon renders `fallback` while lazy-loading valid icon chunks, so keep
  // it as a quiet sized placeholder to avoid flashing an error / "star" label.
  const fallback = (): ReactElement => (
    <span
      aria-hidden="true"
      className="inline-block rounded bg-muted/40"
      style={{ width: size, height: size }}
    />
  );

  return <IconView element={iconElement} rootProps={rootProps} mode="edit" fallback={fallback} />;
};

export default IconComponent;
