import { elementTree } from "@webbuilder/site-runtime/elements/lib/element-tree-helper";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";

/** The element, if the store actually accepted it into the tree; otherwise undefined. */
export function confirmPlaced(elements: EditorElement[], el: EditorElement): EditorElement | undefined {
  return elementTree.findById(elements, el.id) ? el : undefined;
}
