import type React from "react";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { useEventModeStore, useIsEditingElement, useUpdateElement } from "@/features/editor";
import { useSelectionStore } from "@/features/editor/store/selection-store";
import { useEditorFlagsOptional } from "@/features/editor/components/context/EditorFlagsContext";
import { elementUtils } from "@webbuilder/site-runtime/elements/lib/elementhelper";
import { useCmsItemScope } from "@webbuilder/site-runtime/preview/cmsItemScope";
import { staticStyleFromCodeProps } from "@/features/editor/lib/code/codePropsStyle";
import { eventsStyle } from "./eventsStyle";
import { takeCaretRequest, type CaretPoint } from "./caretRequest";
import { hasCodeTextBinding, readScopeItemId } from "./canvasCodeBindings";

interface UseCanvasElementOptions {
  /** Extra inline styles, applied over the element's own styles. */
  style?: React.CSSProperties;
}

type CaretDocument = Document & {
  caretPositionFromPoint?: (
    x: number,
    y: number,
  ) => { offsetNode: Node; offset: number } | null;
  caretRangeFromPoint?: (x: number, y: number) => Range | null;
};

/** The collapsed range under `point`, when it falls inside `node`. */
function caretRangeAt(node: HTMLElement, point: CaretPoint): Range | null {
  const doc = node.ownerDocument as CaretDocument;
  let range: Range | null = null;
  if (typeof doc.caretPositionFromPoint === "function") {
    const position = doc.caretPositionFromPoint(point.x, point.y);
    if (position) {
      range = doc.createRange();
      range.setStart(position.offsetNode, position.offset);
      range.collapse(true);
    }
  } else if (typeof doc.caretRangeFromPoint === "function") {
    range = doc.caretRangeFromPoint(point.x, point.y);
  }
  return range && node.contains(range.startContainer) ? range : null;
}

/**
 * Focuses `node` and parks the caret under `point` when the document can
 * resolve it, otherwise after its last character.
 */
function focusWithCaret(node: HTMLElement, point: CaretPoint | null): void {
  const view = node.ownerDocument.defaultView;
  const selection = view?.getSelection();
  // Resolve the caret before focusing so any focus-triggered scroll or layout
  // change cannot shift the element out from under the double-click point.
  let range = point ? caretRangeAt(node, point) : null;
  node.focus({ preventScroll: true });
  if (!selection) return;
  if (!range) {
    range = node.ownerDocument.createRange();
    range.selectNodeContents(node);
    range.collapse(false);
  }
  selection.removeAllRanges();
  selection.addRange(range);
}

export type CanvasElementRootProps = {
  id: string;
  ref: React.RefCallback<HTMLElement>;
  "data-element-id": string;
  "data-element-type": string;
  "data-item-id"?: string;
  className: string | undefined;
  contentEditable: true | undefined;
  suppressContentEditableWarning: true;
  onBlur: (e: React.FocusEvent<HTMLElement>) => void;
  style: React.CSSProperties;
};

export interface UseCanvasElementResult {
  rootProps: CanvasElementRootProps;
  eventsActive: boolean;
  isEditing: boolean;
}

/**
 * Root-node props shared by element renderers: data attributes, the
 * element's own classes and styles, drag source and contentEditable state,
 * plus element event handlers. Spread `rootProps` onto the element's root
 * node.
 *
 * Hover, selection, drag & drop and the context menu are handled once for
 * the whole canvas (see useCanvasController), which finds elements through
 * `data-element-id`. The root node is the element itself, with no editor
 * wrapper, so it lays out exactly as in the preview.
 *
 * Selecting an element does not edit its text: inline editing starts only
 * when `editingElementId` names it (double click), and ends on blur/Escape.
 */
export function useCanvasElement(
  element: EditorElement,
  { style }: UseCanvasElementOptions = {},
): UseCanvasElementResult {
  const eventsActive = useEventModeStore(
    (state) => state.isEventModeEnabled && !state.disabledElementEvents.has(element.id),
  );
  const canEdit = useEditorFlagsOptional()?.canEdit ?? false;
  const isEditingThis = useIsEditingElement(element.id);
  const editingElementNode = useSelectionStore((s) => s.editingElementNode);
  const updateElement = useUpdateElement();
  const scope = useCmsItemScope();
  const scopeItemId = readScopeItemId(scope);
  const nodeRef = useRef<HTMLElement | null>(null);

  // Repeated list items share one element id, so match the specific DOM node
  // when one was targeted; otherwise only the first card would fight the last
  // for focus and immediately blur out of edit mode.
  const matchesEditingNode =
    editingElementNode === null || editingElementNode === nodeRef.current;
  // Code-bound text (`settings.codeText`) stores raw JSX expressions in
  // `element.content`; never expose raw code inline on the visual canvas.
  const isDynamicText = hasCodeTextBinding(element.settings);
  const isEditing =
    canEdit &&
    isEditingThis &&
    matchesEditingNode &&
    !isDynamicText &&
    elementUtils.isEditableElement(element);

  useEffect(() => {
    if (isEditing && nodeRef.current) {
      focusWithCaret(nodeRef.current, takeCaretRequest(element.id));
    }
  }, [isEditing, element.id]);

  const setNode = useCallback((node: HTMLElement | null) => {
    nodeRef.current = node;
  }, []);

  const onBlur = useCallback(
    (e: React.FocusEvent<HTMLElement>) => {
      if (!isEditing) return;
      const content = e.currentTarget.textContent ?? "";
      if (content !== element.content) {
        updateElement(element.id, { content });
      }
      useSelectionStore.getState().setEditingElementId(undefined);
    },
    [isEditing, element.id, element.content, updateElement],
  );

const CODE_PROP_STRING_RE = /(["'`])((?:\\.|(?!\1)[^\\])*)\1/g;

function fallbackClassNameFromCodeProps(element: EditorElement): string | undefined {
  const settings = element.settings;
  if (!settings || typeof settings !== "object" || !("codeProps" in settings)) {
    return undefined;
  }
  const codeProps = (settings as { codeProps?: unknown }).codeProps;
  if (!Array.isArray(codeProps)) return undefined;
  for (const prop of codeProps) {
    if (typeof prop !== "string" || !prop.startsWith("className=")) continue;
    const qIdx = prop.indexOf("?");
    const searchRegion = qIdx >= 0 ? prop.slice(qIdx + 1) : prop.slice("className=".length);
    const literals: string[] = [];
    for (const m of searchRegion.matchAll(CODE_PROP_STRING_RE)) {
      const val = m[2]?.trim();
      if (val) literals.push(val);
    }
    if (literals.length === 0) continue;
    // For a ternary like `cond ? "active-classes" : "inactive-classes"`, pick the
    // non-hidden branch or the last (default/inactive) branch so the element is
    // cleanly styled on the static editor canvas.
    const visible = literals.filter((s) => s !== "hidden");
    if (visible.length === 0) continue;
    if (visible.length === 1) return visible[0];
    return visible[visible.length - 1];
  }
  return undefined;
}

  const codeProps = (element.settings as { codeProps?: unknown } | null | undefined)?.codeProps;
  const codeStyle = useMemo(() => staticStyleFromCodeProps(codeProps), [codeProps]);

  const rootProps: CanvasElementRootProps = {
    id: element.id,
    ref: setNode,
    "data-element-id": element.id,
    "data-element-type": element.type,
    ...(scopeItemId !== undefined ? { "data-item-id": scopeItemId } : {}),
    className: element.tailwindStyles || fallbackClassNameFromCodeProps(element),
    contentEditable: isEditing || undefined,
    suppressContentEditableWarning: true,
    onBlur,
    style: {
      ...codeStyle,
      ...style,
      ...eventsStyle(eventsActive),
    } as React.CSSProperties,
  };

  return { rootProps, eventsActive, isEditing };
}
