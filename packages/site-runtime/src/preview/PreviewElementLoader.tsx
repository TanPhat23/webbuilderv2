import type { EditorElement } from "../types/global.type";
import React, { createContext, useCallback, useContext } from "react";
import { getView } from "../elements/registry";
import { getViewChildren } from "../elements/element-children";
import { elementUtils } from "../elements/lib/elementhelper";
import { isMissingComponent, readComponentInstance, type ComponentInstanceRef } from "../projects/components";
import { useSiteNavigationOptional } from "../elements/context/SiteNavigationContext";
import {
  readElementAuthRoles,
  readElementAuthVisibility,
  shouldRenderForAuthVisibility,
} from "../lib/site-auth";
import { PreviewCMSCollection, PreviewCMSItem } from "./PreviewCMSContent";
import { CodeBindingsProvider, useElementCodeBindings } from "./CodeBindingsContext";
import { useComponentRuntimes, type ComponentRuntimes } from "./ComponentRuntimesContext";
import { applyRuntimeText, mergeRuntimeElementProps } from "./runtimeElementProps";
import { resolveElementBindings } from "./elementBindings";
import { useCmsItemScope } from "./cmsItemScope";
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
  const binding = resolveElementBindings(useElementCodeBindings(sourceElement.id), data, useCmsItemScope());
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
  // Shown by code whose value is not known yet (on the server, or before the code loads): wait
  // for it rather than show the element by mistake; code text likewise shows nothing, not source.
  const codeSettings = sourceElement.settings as Readonly<Record<string, unknown>> | null | undefined;
  if (binding?.visible === undefined && typeof codeSettings?.codeVisible === "string") return null;
  if (condResult && !condResult.visible) return null;
  const pendingText = binding?.text === undefined && Array.isArray(codeSettings?.codeText);
  const element = binding?.text !== undefined
    ? applyRuntimeText(sourceElement, binding.text)
    : pendingText ? applyRuntimeText(sourceElement, "") : sourceElement;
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
      className: runtimeCn(element.tailwindStyles, condResult?.extraClassName) || undefined,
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
    return (
      <PreviewCMSCollection
        {...props}
        element={element}
        renderElements={renderElements}
        where={binding?.props?.where}
        search={binding?.props?.search}
        items={binding?.props?.items}
      />
    );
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

type PreviewElementProps = React.ComponentProps<typeof PreviewElement>;

/** Runs the master's code for one instance, with its own state, bound to the instance's copied nodes. */
function ComponentInstanceScope({ instance, compiledJs, runtimes, ...props }: PreviewElementProps & {
  readonly instance: ComponentInstanceRef;
  readonly compiledJs: string;
  readonly runtimes: ComponentRuntimes;
}) {
  const instanceId = props.element.id;
  const { rootId } = instance;
  const mapId = useCallback(
    (id: string) => (id === rootId ? instanceId : `${instanceId}~${id}`),
    [rootId, instanceId],
  );
  return (
    <CodeBindingsProvider
      pageId={`${instance.pageId}@${instanceId}`}
      compiledJs={compiledJs}
      theme={runtimes.theme}
      isPreview={runtimes.isPreview}
      props={instance.props}
      mapId={mapId}
    >
      <PreviewElement {...props} />
    </CodeBindingsProvider>
  );
}

function PreviewNode(props: PreviewElementProps) {
  const runtimes = useComponentRuntimes();
  const instance = readComponentInstance(props.element);
  const compiledJs = instance ? runtimes?.compiled[instance.pageId] : undefined;
  if (!instance || !runtimes || !compiledJs) return <PreviewElement {...props} />;
  return <ComponentInstanceScope {...props} instance={instance} compiledJs={compiledJs} runtimes={runtimes} />;
}

export default function PreviewElementLoader({ elements, data, showMissing, draggableRoot }: PreviewElementLoaderProps) {
  const content = elements?.map((element) => <PreviewNode key={element.id} element={element} data={data} draggableRoot={draggableRoot} />);
  return showMissing === undefined ? <>{content}</> : (
    <MissingComponentContext.Provider value={showMissing}>{content}</MissingComponentContext.Provider>
  );
}
