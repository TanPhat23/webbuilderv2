import { create } from "zustand";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";

export interface InspectorHighlight {
  readonly id: string;
  readonly label: string;
  readonly mode?: "hover" | "focus" | "locate";
  readonly scrollNonce?: number;
}

type SelectionStoreState = {
  selectedElementId: string | undefined;
  /** Specific DOM node selected when repeated list items share an element id. */
  selectedElementNode: HTMLElement | null;
  /** Element whose text is being edited inline; always implies it is selected. */
  editingElementId: string | undefined;
  /** Specific DOM node being edited when repeated list items share an element id. */
  editingElementNode: HTMLElement | null;
  draggingElementId: string | undefined;
  draggedOverElementId: string | undefined;
  hoveredElementId: string | undefined;
  /** Element highlighted from an inspector panel (e.g. hovering a component override card). */
  highlightedElement: InspectorHighlight | undefined;
  setSelectedElement: (element: EditorElement | undefined) => void;
  setEditingElementId: (id: string | undefined, node?: HTMLElement | null) => void;
  setDraggingElement: (element: EditorElement | undefined) => void;
  setDraggedOverElement: (element: EditorElement | undefined) => void;
  setHoveredElement: (element: EditorElement | undefined) => void;
  setHighlightedElement: (highlight: InspectorHighlight | undefined) => void;
  clearSelection: () => void;
};

export const useSelectionStore = create<SelectionStoreState>((set) => ({
  selectedElementId: undefined,
  selectedElementNode: null,
  editingElementId: undefined,
  editingElementNode: null,
  draggingElementId: undefined,
  draggedOverElementId: undefined,
  hoveredElementId: undefined,
  highlightedElement: undefined,
  // Selecting a different element (or nothing) always leaves text editing.
  setSelectedElement: (element) =>
    set((state) =>
      element?.id === state.selectedElementId
        ? state
        : {
            selectedElementId: element?.id,
            selectedElementNode: null,
            editingElementId: undefined,
            editingElementNode: null,
            highlightedElement: undefined,
          },
    ),
  setEditingElementId: (id, node) =>
    set({
      editingElementId: id,
      editingElementNode: id !== undefined ? (node ?? null) : null,
    }),
  setDraggingElement: (element) => set({ draggingElementId: element?.id }),
  setDraggedOverElement: (element) => set({ draggedOverElementId: element?.id }),
  setHoveredElement: (element) => set({ hoveredElementId: element?.id }),
  setHighlightedElement: (highlight) => set({ highlightedElement: highlight }),
  clearSelection: () =>
    set({
      selectedElementId: undefined,
      selectedElementNode: null,
      editingElementId: undefined,
      editingElementNode: null,
      draggingElementId: undefined,
      draggedOverElementId: undefined,
      hoveredElementId: undefined,
      highlightedElement: undefined,
    }),
}));

export const SelectionStore = useSelectionStore;
