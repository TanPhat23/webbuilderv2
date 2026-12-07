import type { EditorElement } from "../types/global.type";
import React, { createContext, useContext } from "react";
import { getView } from "../elements/registry";
import { getViewChildren } from "../elements/element-children";
import { elementUtils } from "../elements/lib/elementhelper";
import { isMissingComponent } from "../projects/components";
import { useSiteNavigationOptional } from "../elements/context/SiteNavigationContext";
import {
  readElementAuthRoles,
  readElementAuthVisibility,
  shouldRenderForAuthVisibility,
} from "../lib/site-auth";
import { PreviewCMSCollection, PreviewCMSItem } from "./PreviewCMSContent";
import { useElementCodeBindings } from "./CodeBindingsContext";
import { applyRuntimeText, mergeRuntimeElementProps } from "./runtimeElementProps";
import { useInteractionVariables } from "../interactions/components/InteractionHost";
import { resolveElementConditions } from "../interactions/conditions";
import { runtimeCn } from "./runtimeCn";

const MissingComponentContext = createContext(false);

interface PreviewElementLoaderProps {
  elements?: EditorElement[];
  showMissing?: boolean;
  /** Used by the canvas to drag an instance by its rendered roots. */
  draggableRoot?: boolean;
  data?: Record<string, unknown>;
}

function PreviewElement({ element: sourceElement, data, draggableRoot }: {
  element: EditorElement;
  data?: Record<string, unknown>;
  draggableRoot?: boolean;
}) {
  const showMissing = useContext(MissingComponentContext);
  const siteNav = useSiteNavigationOptional();
  const binding = useElementCodeBindings(sourceElement.id);
  const vars = useInteractionVariables();
  const condResult = vars
    ? resolveElementConditions(sourceElement, (name) => vars.get(name))
    : null;
  if (
    siteNav &&
    !shouldRenderForAuthVisibility(
      readElementAuthVisibility(sourceElement.settings),
      siteNav.user ?? null,
      readElementAuthRoles(sourceElement.settings),
    )
  ) {
    return null;
  }
  if (binding?.visible === false) return null;
  if (condResult && !condResult.visible) return null;
  const element = binding?.text !== undefined ? applyRuntimeText(sourceElement, binding.text) : sourceElement;
  if (isMissingComponent(element)) {
    return showMissing ? <div data-element-id={element.id} draggable={draggableRoot} className="min-h-10 rounded border border-dashed border-border bg-muted px-2 py-1.5 text-xs text-muted-foreground">Missing component</div> : null;
  }

  const View = getView(element.type);
  if (!View) return null;
  const safeStyles = elementUtils.getSafeStyles(element);
  const combinedStyle =
    Object.keys(safeStyles).length > 0 || condResult?.extraStyle
      ? { ...safeStyles, ...(condResult?.extraStyle ?? {}) }
      : undefined;
  const rootProps = mergeRuntimeElementProps(
    {
      id: element.id,
      "data-element-id": element.id,
      className: runtimeCn(element.tailwindStyles, condResult?.extraClassName),
      style: combinedStyle,
      draggable: draggableRoot,
    },
    binding?.props,
  );
  const props = { rootProps, mode: "preview" as const };

  const renderElements = (
    nestedElements: EditorElement[],
    nestedData?: Record<string, unknown>,
  ) => <PreviewElementLoader elements={nestedElements} data={nestedData} />;

  if (element.type === "CMSContentList" || element.type === "CMSContentGrid") {
    return <PreviewCMSCollection {...props} element={element} renderElements={renderElements} />;
  }
  if (element.type === "CMSContentItem") {
    return <PreviewCMSItem {...props} element={element} renderElements={renderElements} />;
  }

  const elements = getViewChildren(element);
  let children: React.ReactNode;
  if (element.type === "Carousel") {
    children = elements?.map((slide, index) => (
      <PreviewElementLoader key={slide.id || index} elements={[slide]} data={data} />
    ));
  } else if (element.type === "List" && Array.isArray(data)) {
    children = data.map((item, index) => (
      <PreviewElementLoader key={index} elements={elements} data={item} />
    ));
  } else if (elements?.length) {
    children = <PreviewElementLoader elements={elements} data={data} />;
  }

  return <View {...props} element={element} data={data}>{children}</View>;
}

export default function PreviewElementLoader({ elements, data, showMissing, draggableRoot }: PreviewElementLoaderProps) {
  const content = elements?.map((element) => <PreviewElement key={element.id} element={element} data={data} draggableRoot={draggableRoot} />);
  return showMissing === undefined ? <>{content}</> : (
    <MissingComponentContext.Provider value={showMissing}>{content}</MissingComponentContext.Provider>
  );
}
