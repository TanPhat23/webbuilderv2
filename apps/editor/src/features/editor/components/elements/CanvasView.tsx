import React from "react";
import type { EditorComponentProps } from "@/features/editor/interfaces/editor.interface";
import { getView } from "@webbuilder/site-runtime/elements/registry";
import { getViewChildren } from "@webbuilder/site-runtime/elements/element-children";
import { mergeRuntimeElementProps } from "@webbuilder/site-runtime/preview/runtimeElementProps";
import { useInteractionVariables } from "@webbuilder/site-runtime/interactions/components/InteractionHost";
import { resolveElementConditions } from "@webbuilder/site-runtime/interactions/conditions";
import { runtimeCn } from "@webbuilder/site-runtime/preview/runtimeCn";
import { isOverlayElement } from "@webbuilder/site-runtime/types/elements/element-types";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import type {
  DialogElement,
  DrawerElement,
  PopoverElement,
} from "@webbuilder/site-runtime/types/elements";
import { ChildElements } from "../context/ChildElementLoaderContext";
import { useCanvasElement } from "./shared/useCanvasElement";
import {
  applyCanvasBindingText,
  containsElementId,
  useResolvedCanvasBinding,
  useShouldHideCanvasElement,
} from "./shared/canvasCodeBindings";
import {
  useSelectedElementId,
  useSetSelectedElement,
} from "@/features/editor/store/selectors/selection-selectors";

function isOverlayNode(
  element: EditorElement,
): element is DialogElement | DrawerElement | PopoverElement {
  return isOverlayElement(element.type);
}

export default function CanvasView({ element: sourceElement, data }: EditorComponentProps) {
  const { rootProps, isEditing, eventsActive } = useCanvasElement(sourceElement);
  const selectedElementId = useSelectedElementId();
  const setSelectedElement = useSetSelectedElement();
  // While editing, the canvas shows what the code computes (texts, classes, links) for the
  // item or sample around the element, but keeps hidden elements visible so they can be edited.
  const binding = useResolvedCanvasBinding(sourceElement.id, data);
  const hidden = useShouldHideCanvasElement(sourceElement, binding, eventsActive, selectedElementId);
  const showsCode = eventsActive || !isEditing;
  const vars = useInteractionVariables();
  const condResult =
    eventsActive && vars
      ? resolveElementConditions(sourceElement, (name) => vars.get(name))
      : null;
  const View = getView(sourceElement.type);
  if (!View) return null;
  if (hidden) return null;
  if (condResult && !condResult.visible) return null;

  const element = applyCanvasBindingText(sourceElement, binding, showsCode);
  const condRootProps = condResult
    ? {
        ...rootProps,
        className: runtimeCn(rootProps.className, condResult.extraClassName),
        style: condResult.extraStyle
          ? { ...(rootProps.style ?? {}), ...condResult.extraStyle }
          : rootProps.style,
      }
    : rootProps;
  const baseRootProps =
    showsCode && binding?.props
      ? mergeRuntimeElementProps(condRootProps, binding.props)
      : condRootProps;

  let effectiveRootProps: Record<string, unknown> = baseRootProps;
  if (isOverlayNode(sourceElement) && !eventsActive) {
    const isEditorOverlayOpen =
      sourceElement.settings?.open === true ||
      (selectedElementId !== undefined &&
        containsElementId(sourceElement, selectedElementId));
    effectiveRootProps = {
      ...baseRootProps,
      open: isEditorOverlayOpen,
      onClose: () => setSelectedElement(undefined),
    };
  }

  const elements = getViewChildren(element);
  const children = element.type === "Carousel"
    ? elements?.map((slide, index) => <ChildElements key={slide.id || index} elements={[slide]} data={data} />)
    : elements?.length ? <ChildElements elements={elements} data={data} /> : undefined;
  return (
    <View
      element={element}
      rootProps={effectiveRootProps}
      data={isEditing ? undefined : data}
      mode={eventsActive ? "preview" : "edit"}
    >
      {children}
    </View>
  );
}
