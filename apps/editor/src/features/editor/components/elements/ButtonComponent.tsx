import React from "react";
import type { EditorComponentProps } from "@/features/editor/interfaces/editor.interface";
import ButtonView from "@webbuilder/site-runtime/elements/views/ButtonView";
import { getViewChildren } from "@webbuilder/site-runtime/elements/element-children";
import { mergeRuntimeElementProps } from "@webbuilder/site-runtime/preview/runtimeElementProps";
import { useSelectedElementId } from "@/features/editor/store/selectors/selection-selectors";
import { ChildElements } from "../context/ChildElementLoaderContext";
import { useCanvasElement } from "./shared/useCanvasElement";
import {
  applyCanvasBindingText,
  useResolvedCanvasBinding,
  useShouldHideCanvasElement,
} from "./shared/canvasCodeBindings";

export default function ButtonComponent({ element: sourceElement, data }: EditorComponentProps) {
  const { rootProps, isEditing, eventsActive } = useCanvasElement(sourceElement);
  const selectedElementId = useSelectedElementId();
  const binding = useResolvedCanvasBinding(sourceElement.id, data);
  const hidden = useShouldHideCanvasElement(sourceElement, binding, eventsActive, selectedElementId);
  if (sourceElement.type !== "Button") return null;
  if (hidden) return null;

  const showsCode = eventsActive || !isEditing;
  const element = applyCanvasBindingText(sourceElement, binding, showsCode);
  const boundRootProps =
    showsCode && binding?.props
      ? mergeRuntimeElementProps(rootProps, binding.props)
      : rootProps;
  const elements = getViewChildren(element);
  const { onBlur, contentEditable } = rootProps;
  // With child elements, only the label span is editable, so editing text can't touch the children.
  const editLabel = isEditing && !!elements?.length;
  const preventNavigation = (event: React.MouseEvent<HTMLElement>) => {
    if (event.currentTarget.tagName === "A") event.preventDefault();
  };
  return (
    <ButtonView element={element} mode={eventsActive ? "preview" : "edit"} data={isEditing ? undefined : data}
      rootProps={{
        ...boundRootProps,
        onClick: preventNavigation,
        onAuxClick: preventNavigation,
        ...(editLabel && { onBlur: undefined, contentEditable: undefined }),
      }}
      labelProps={editLabel ? { onBlur, contentEditable, suppressContentEditableWarning: true } : undefined}>
      {elements?.length ? <ChildElements elements={elements} data={data} /> : undefined}
    </ButtonView>
  );
}
