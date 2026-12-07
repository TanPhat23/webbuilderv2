import React from "react";
import type { EditorComponentProps } from "@/features/editor/interfaces/editor.interface";
import { getView } from "@webbuilder/site-runtime/elements/registry";
import { getViewChildren } from "@webbuilder/site-runtime/elements/element-children";
import { useElementCodeBindings } from "@webbuilder/site-runtime/preview/CodeBindingsContext";
import { applyRuntimeText, mergeRuntimeElementProps } from "@webbuilder/site-runtime/preview/runtimeElementProps";
import { useInteractionVariables } from "@webbuilder/site-runtime/interactions/components/InteractionHost";
import { resolveElementConditions } from "@webbuilder/site-runtime/interactions/conditions";
import { runtimeCn } from "@webbuilder/site-runtime/preview/runtimeCn";
import { ChildElements } from "../context/ChildElementLoaderContext";
import { useCanvasElement } from "./shared/useCanvasElement";

export default function CanvasView({ element: sourceElement, data }: EditorComponentProps) {
  const { rootProps, isEditing, eventsActive } = useCanvasElement(sourceElement);
  const binding = useElementCodeBindings(sourceElement.id);
  const vars = useInteractionVariables();
  const condResult =
    eventsActive && vars
      ? resolveElementConditions(sourceElement, (name) => vars.get(name))
      : null;
  const View = getView(sourceElement.type);
  if (!View) return null;
  if (eventsActive && binding?.visible === false) return null;
  if (condResult && !condResult.visible) return null;

  const element =
    eventsActive && binding?.text !== undefined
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
  const effectiveRootProps =
    eventsActive && binding?.props
      ? mergeRuntimeElementProps(condRootProps, binding.props)
      : condRootProps;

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
