import { newEntityId } from "../lib/entity-id";
import {
  CONTAINER_ELEMENT_TYPES,
  componentSetting,
  type ComponentOverride,
  type ComponentOverrides,
  type ComponentSetting,
} from "../types/elements";
import type { EditorElement } from "../types/global.type";

export { componentSetting };
export type { ComponentOverride, ComponentOverrides, ComponentSetting };

export interface ComponentSource {
  elements: EditorElement[];
  pageIds: ReadonlySet<string>;
}

const MAX_DEPTH = 8;
const overrideFields = ["text", "src", "alt", "href"] as const;
const containerTypes = new Set<string>([...CONTAINER_ELEMENT_TYPES, "Select"]);
const textTypes = new Set(["Text", "Span", "Heading", "Label", "Blockquote", "Code", "Link", "Button"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function validComponentOverrides(value: unknown): value is ComponentOverrides {
  if (!isRecord(value)) return false;
  const entries = Object.entries(value);
  if (entries.length > 200) return false;
  return entries.every(([id, fields]) =>
    id.length > 0 && id.length <= 255 && !["__proto__", "constructor", "prototype"].includes(id) &&
    isRecord(fields) && Object.entries(fields).every(([key, val]) =>
      overrideFields.some((field) => field === key) && typeof val === "string" && val.length <= 20_000,
    ),
  ) && JSON.stringify(value).length <= 20_000;
}

export function componentChildren(element: EditorElement): EditorElement[] | undefined {
  const elements = (element as { elements?: unknown }).elements;
  return Array.isArray(elements) ? elements as EditorElement[] : undefined;
}

/** A master must be the single root of a component page in this project. */
export function componentRoots({ elements, pageIds }: ComponentSource) {
  const roots = new Map<string, EditorElement>();
  const multiple = new Set<string>();
  for (const element of elements) {
    if (!pageIds.has(element.pageId)) continue;
    if (roots.has(element.pageId)) multiple.add(element.pageId);
    roots.set(element.pageId, element);
  }
  for (const pageId of multiple) roots.delete(pageId);
  return roots;
}

export function componentOverrideFields(element: EditorElement): (keyof ComponentOverride)[] {
  if (element.type === "Image") return ["src", "alt"];
  if (element.type === "Link" || element.type === "Button") return ["text", "href"];
  return textTypes.has(element.type) ? ["text"] : [];
}

function applyOverrides(element: EditorElement, override?: ComponentOverride) {
  if (!override) return element;
  for (const field of componentOverrideFields(element)) {
    const value = override[field];
    if (typeof value === "string") {
      if (field === "text") element.content = value;
      else if (field === "alt") {
        element.content = value;
        element.name = value;
      }
      else element[field] = value;
    }
  }
  return element;
}

/** Marks the root of a resolved instance so the runtime can run its master's code for it. */
export interface ComponentInstanceRef {
  readonly pageId: string;
  readonly rootId: string;
  /** Prop values for the master's code: the instance's overrides, else the master's defaults. */
  readonly props: Readonly<Record<string, string>>;
}

type InstanceRoot = EditorElement & { componentInstance?: ComponentInstanceRef };

export function readComponentInstance(element: EditorElement): ComponentInstanceRef | undefined {
  return (element as InstanceRoot).componentInstance;
}

function instanceProps(master: EditorElement, overrides?: ComponentOverrides): Record<string, string> {
  const settings = master.settings;
  if (!isRecord(settings) || !isRecord(settings.componentProps)) return {};
  const props: Record<string, string> = {};
  for (const [name, binding] of Object.entries(settings.componentProps)) {
    if (!isRecord(binding) || typeof binding.nodeId !== "string" || typeof binding.field !== "string") continue;
    const override = overrides?.[binding.nodeId]?.[binding.field as keyof ComponentOverride];
    props[name] = typeof override === "string"
      ? override
      : typeof binding.defaultValue === "string" ? binding.defaultValue : "";
  }
  return props;
}

/** A popover anchored to a node of the master anchors to that node's copy. */
function remapAnchor(
  settings: unknown, masterIds: ReadonlySet<string>, instanceIdOf: (id: string) => string,
): EditorElement["settings"] {
  if (!isRecord(settings) || typeof settings.anchorId !== "string" || !masterIds.has(settings.anchorId)) {
    return settings as EditorElement["settings"];
  }
  return { ...settings, anchorId: instanceIdOf(settings.anchorId) } as EditorElement["settings"];
}

const missingComponent = Symbol("missing component");
type MissingComponent = EditorElement & { [missingComponent]?: true };

export function isMissingComponent(element: EditorElement): boolean {
  return (element as MissingComponent)[missingComponent] === true;
}

const placementProperty = /^(?:margin.*|(?:min|max)?(?:Width|Height)|width|height|position|inset.*|top|right|bottom|left|zIndex|alignSelf|justifySelf|order|flexBasis|flexGrow|flexShrink|gridArea|gridRow.*|gridColumn.*)$/;

function placementStyles(styles: EditorElement["styles"]): EditorElement["styles"] {
  return Object.fromEntries(Object.entries(styles ?? {}).map(([breakpoint, declarations]) => [
    breakpoint, Object.fromEntries(Object.entries(declarations ?? {}).filter(([key]) => placementProperty.test(key))),
  ]));
}

function mergeRootStyles(master: EditorElement["styles"], instance: EditorElement["styles"]) {
  if (!instance) return master;
  const styles = { ...master };
  for (const [breakpoint, properties] of Object.entries(instance)) {
    styles[breakpoint] = { ...styles[breakpoint], ...properties };
  }
  return styles;
}

export function resolveComponents(
  pageElements: EditorElement[],
  projectElements: EditorElement[],
  componentPageIds: ReadonlySet<string>,
  { showMissing = false } = {},
): EditorElement[] {
  const roots = componentRoots({ elements: projectElements, pageIds: componentPageIds });

  function resolve(instance: EditorElement, path: ReadonlySet<string>, depth: number): EditorElement | undefined {
    const setting = componentSetting(instance);
    if (!setting) {
      const children = componentChildren(instance);
      if (!children?.length) return instance;
      const resolved = resolveList(children, path, depth);
      return resolved === children ? instance : { ...instance, elements: resolved } as EditorElement;
    }

    const master = roots.get(setting.pageId);
    if (!master || master.id !== setting.rootId || path.has(setting.pageId) || depth >= MAX_DEPTH) {
      return showMissing ? { ...instance, [missingComponent]: true } as MissingComponent : undefined;
    }

    const nextPath = new Set([...path, setting.pageId]);
    const overrides = setting.overrides;
    const masterIds = new Set<string>();
    visitComponentTree([master], (node) => { masterIds.add(node.id); });
    const instanceIdOf = (id: string) => (id === master.id ? instance.id : `${instance.id}~${id}`);
    function copy(node: EditorElement, id: string, parentId?: string, isRoot = false): EditorElement | undefined {
      const clone = { ...node, id, pageId: instance.pageId, parentId, settings: remapAnchor(node.settings, masterIds, instanceIdOf) } as EditorElement;
      if (isRoot) {
        clone.order = instance.order;
        clone.orderKey = instance.orderKey;
        clone.styles = mergeRootStyles(clone.styles, instance.styles);
      }
      if (componentSetting(node)) {
        const nested = resolve(clone, nextPath, depth + 1);
        return nested && applyOverrides(nested, overrides?.[node.id]);
      }
      const children = componentChildren(node);
      const elements = children?.flatMap((child) => copy(child, `${instance.id}~${child.id}`, id) ?? []);
      return applyOverrides({ ...clone, ...(elements && { elements }) }, overrides?.[node.id]);
    }

    const root = copy(structuredClone(master), instance.id, instance.parentId, true);
    if (root && !readComponentInstance(root)) {
      (root as InstanceRoot).componentInstance = {
        pageId: setting.pageId,
        rootId: setting.rootId,
        props: instanceProps(master, overrides),
      };
    }
    return root;
  }

  function resolveList(list: EditorElement[], path: ReadonlySet<string>, depth: number) {
    const output = list.flatMap((element) => resolve(element, path, depth) ?? []);
    return output.length === list.length && output.every((element, index) => element === list[index]) ? list : output;
  }

  // The open master counts for cycle detection, but not as an expansion.
  return pageElements.flatMap((element) => resolve(
    element,
    componentPageIds.has(element.pageId) ? new Set([element.pageId]) : new Set(),
    0,
  ) ?? []);
}

/** Counts stored links once each, including those inside other masters. */
export function usageCount(elements: EditorElement[], pageId: string): number {
  let count = 0;
  visitComponentTree(elements, (element) => { if (componentSetting(element)?.pageId === pageId) count++; });
  return count;
}

export function visitComponentTree(elements: EditorElement[], visit: (element: EditorElement) => void) {
  for (const element of elements) {
    visit(element);
    if (!componentSetting(element)) visitComponentTree(componentChildren(element) ?? [], visit);
  }
}

/** A new link must not close a dependency path back to its containing master. */
export function wouldCreateComponentCycle(pageId: string, targetId: string, source: ComponentSource): boolean {
  if (!source.pageIds.has(pageId)) return false;
  const roots = componentRoots(source);
  const visited = new Set<string>();
  const pending = [targetId];
  while (pending.length) {
    const id = pending.pop()!;
    if (id === pageId) return true;
    if (visited.has(id)) continue;
    visited.add(id);
    const root = roots.get(id);
    if (!root) continue;
    visitComponentTree([root], (element) => {
      const link = componentSetting(element);
      if (link) pending.push(link.pageId);
    });
  }
  return false;
}

export function makeComponentInstance(
  root: EditorElement, pageId: string, overrides?: ComponentOverrides, original?: EditorElement,
): EditorElement {
  return {
    id: original?.id ?? newEntityId(),
    pageId,
    type: root.type,
    name: original?.name ?? root.name,
    content: original?.content ?? "",
    styles: placementStyles(original?.styles),
    parentId: original?.parentId,
    order: original?.order,
    orderKey: original?.orderKey,
    settings: { component: { pageId: root.pageId, rootId: root.id, ...(overrides && { overrides }) } },
  } as EditorElement;
}

/** Points a node's componentProps bindings at the copied nodes. */
function remapPropBindings(settings: unknown, ids: ReadonlyMap<string, string>): unknown {
  if (!isRecord(settings) || !isRecord(settings.componentProps)) return settings;
  const componentProps = Object.fromEntries(
    Object.entries(settings.componentProps).map(([name, binding]) => {
      const nodeId = isRecord(binding) && typeof binding.nodeId === "string" ? ids.get(binding.nodeId) : undefined;
      return [name, nodeId && isRecord(binding) ? { ...binding, nodeId } : binding];
    }),
  );
  return { ...settings, componentProps };
}

/**
 * Copies a component tree under new ids. Its componentProps follow the copy, and `ids`
 * maps each old id to its new one, so overrides keyed by the old ids can be moved too.
 */
export function cloneComponentTreeWithIds(
  element: EditorElement, pageId: string, rootId = newEntityId(),
): { root: EditorElement; ids: ReadonlyMap<string, string> } {
  const ids = new Map<string, string>();
  function rekey(source: EditorElement, id: string, parentId?: string): EditorElement {
    const { componentInstance: _resolvedInstance, ...node } = source as InstanceRoot;
    ids.set(node.id, id);
    const children = componentChildren(node as EditorElement);
    return {
      ...node, id, pageId, parentId,
      ...(children && { elements: children.map((child) => rekey(child, newEntityId(), id)) }),
    } as EditorElement;
  }
  function rebind(node: EditorElement): EditorElement {
    const children = componentChildren(node);
    return {
      ...node, settings: remapPropBindings(node.settings, ids),
      ...(children && { elements: children.map(rebind) }),
    } as EditorElement;
  }
  return { root: rebind(rekey(structuredClone(element), rootId)), ids };
}

export function cloneComponentTree(element: EditorElement, pageId: string, rootId = newEntityId()): EditorElement {
  return cloneComponentTreeWithIds(element, pageId, rootId).root;
}

export function detach(
  instance: EditorElement, projectElements: EditorElement[], componentPageIds: ReadonlySet<string>,
): EditorElement {
  if (!componentSetting(instance)) return instance;
  const [resolved] = resolveComponents([instance], projectElements, componentPageIds);
  if (resolved) {
    const rootId = resolved.type === instance.type ? instance.id : newEntityId();
    return { ...cloneComponentTree(resolved, instance.pageId, rootId), parentId: instance.parentId };
  }
  const { component: _component, ...settings } = instance.settings as Record<string, unknown>;
  return { ...instance, settings, ...((componentChildren(instance) || containerTypes.has(instance.type)) && { elements: [] }) } as EditorElement;
}
