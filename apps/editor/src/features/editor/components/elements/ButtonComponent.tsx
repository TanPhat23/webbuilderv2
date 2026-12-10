import React from "react";
import type { EditorComponentProps } from "@/features/editor/interfaces/editor.interface";
import ButtonView from "@webbuilder/site-runtime/elements/views/ButtonView";
import { getViewChildren } from "@webbuilder/site-runtime/elements/element-children";
import { ChildElements } from "../context/ChildElementLoaderContext";
import { useCanvasElement } from "./shared/useCanvasElement";

export default function ButtonComponent({ element, data }: EditorComponentProps) {
  const { rootProps, isEditing } = useCanvasElement(element);
  if (element.type !== "Button") return null;
  const elements = getViewChildren(element);
  const { onBlur, contentEditable } = rootProps;
  // With child elements, only the label span is editable, so editing text can't touch the children.
  const editLabel = isEditing && !!elements?.length;
  const preventNavigation = (event: React.MouseEvent<HTMLElement>) => {
    if (event.currentTarget.tagName === "A") event.preventDefault();
  };
  return (
    <ButtonView element={element} mode="edit" data={isEditing ? undefined : data}
      rootProps={{
        ...rootProps,
        onClick: preventNavigation,
        onAuxClick: preventNavigation,
        ...(editLabel && { onBlur: undefined, contentEditable: undefined }),
      }}
      labelProps={editLabel ? { onBlur, contentEditable, suppressContentEditableWarning: true } : undefined}>
      {elements?.length ? <ChildElements elements={elements} data={data} /> : undefined}
    </ButtonView>
  );
}
