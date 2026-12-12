import React from "react";
import type { EditorComponentProps } from "@/features/editor/interfaces/editor.interface";
import { getView } from "@webbuilder/site-runtime/elements/registry";
import { getViewChildren } from "@webbuilder/site-runtime/elements/element-children";
import { useElementCodeBindings } from "@webbuilder/site-runtime/preview/ProgramBindings";
import { resolveElementBindings } from "@webbuilder/site-runtime/preview/elementBindings";
import { useCmsItemScope } from "@webbuilder/site-runtime/preview/cmsItemScope";
import { applyRuntimeText, mergeRuntimeElementProps } from "@webbuilder/site-runtime/preview/runtimeElementProps";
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

function isOverlayNode(
  element: EditorElement,
): element is DialogElement | DrawerElement | PopoverElement {
  return isOverlayElement(element.type);
}
import { ChildElements } from "../context/ChildElementLoaderContext";
import { useCanvasElement } from "./shared/useCanvasElement";
import {
  useSelectedElementId,
  useSetSelectedElement,
} from "@/features/editor/store/selectors/selection-selectors";

function containsElementId(element: EditorElement, targetId: string): boolean {
  if (element.id === targetId) return true;
  const children = getViewChildren(element);
  if (!children?.length) return false;
  for (const child of children) {
    if (containsElementId(child, targetId)) return true;
  }
  return false;
}

export default function CanvasView({ element: sourceElement, data }: EditorComponentProps) {
  const { rootProps, isEditing, eventsActive } = useCanvasElement(sourceElement);
  const selectedElementId = useSelectedElementId();
  const setSelectedElement = useSetSelectedElement();
  // While editing, the canvas shows what the code computes (texts, classes, links) for the
  // item or sample around the element, but keeps hidden elements visible so they can be edited.
  const binding = resolveElementBindings(useElementCodeBindings(sourceElement.id), data, useCmsItemScope());
  const showsCode = eventsActive || !isEditing;
  const vars = useInteractionVariables();
  const condResult =
    eventsActive && vars
      ? resolveElementConditions(sourceElement, (name) => vars.get(name))
      : null;
  const View = getView(sourceElement.type);
  if (!View) return null;
  if (binding?.visible === false) {
    if (eventsActive) return null;
    const isSelectedOrContainsSelected =
      selectedElementId !== undefined &&
      containsElementId(sourceElement, selectedElementId);
    if (!isSelectedOrContainsSelected) return null;
  }
  if (condResult && !condResult.visible) return null;

  const element =
    showsCode && binding?.text !== undefined
      ? applyRuntimeText(sourceElement, binding.text)
      : sourceElement;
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
