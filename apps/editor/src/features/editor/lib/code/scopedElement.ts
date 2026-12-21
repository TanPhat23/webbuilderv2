import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";

/** Finds the element subtree matching `id` anywhere in `elements`. */
export function findElementSubtree(
  elements: readonly EditorElement[],
  id: string,
): EditorElement | null {
  for (const el of elements) {
    if (el.id === id) return el;
    if ("elements" in el && Array.isArray(el.elements) && el.elements.length > 0) {
      const hit = findElementSubtree(el.elements, id);
      if (hit) return hit;
    }
  }
  return null;
}

/** Replaces the element matching `targetId` with `nextSubtree` immutably, preserving array identity when unchanged. */
export function replaceElementSubtree(
  elements: readonly EditorElement[],
  targetId: string,
  nextSubtree: EditorElement,
): readonly EditorElement[] {
  let changed = false;
  const next = elements.map((el) => {
    if (el.id === targetId) {
      changed = true;
      return {
        ...nextSubtree,
        id: el.id,
        ...(el.parentId !== undefined ? { parentId: el.parentId } : {}),
        ...(el.order !== undefined ? { order: el.order } : {}),
        ...(el.orderKey !== undefined ? { orderKey: el.orderKey } : {}),
      };
    }
    if ("elements" in el && Array.isArray(el.elements) && el.elements.length > 0) {
      const nextChildren = replaceElementSubtree(el.elements, targetId, nextSubtree);
      if (nextChildren !== el.elements) {
        changed = true;
        return { ...el, elements: [...nextChildren] };
      }
    }
    return el;
  });
  return changed ? next : elements;
}
