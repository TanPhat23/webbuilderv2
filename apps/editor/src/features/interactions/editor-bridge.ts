import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";

export interface ElementStoreLike {
  getState(): {
    elements: unknown[];
    activePage?: { projectId: string; pageId: string } | null;
    updateElement(id: string, patch: Partial<EditorElement>): unknown;
  };
}

export interface InteractionsEditorAdapter {
  elementStore: ElementStoreLike;
  useElements: () => EditorElement[];
  useSelectedElement: () => EditorElement | undefined;
  useSetSelectedElement: () => (element: EditorElement | undefined) => void;
  useUpdateElement: () => (id: string, patch: Partial<EditorElement>) => unknown;
  useSetEditingMode: () => (mode: "visual" | "code") => void;
  useEventMode: () => { readonly enabled: boolean; readonly toggle: () => void };
}

const emptyElements: EditorElement[] = [];
const noopSetSelected = (_element: EditorElement | undefined): void => {};
const noopUpdate = (_id: string, _patch: Partial<EditorElement>): void => {};
const noopSetEditingMode = (_mode: "visual" | "code"): void => {};
const offEventMode = { enabled: false, toggle: (): void => {} } as const;
const fallbackElementStore: ElementStoreLike = {
  getState: () => ({
    elements: emptyElements,
    activePage: null,
    updateElement: () => undefined,
  }),
};

let currentAdapter: InteractionsEditorAdapter = {
  elementStore: fallbackElementStore,
  useElements: () => emptyElements,
  useSelectedElement: () => undefined,
  useSetSelectedElement: () => noopSetSelected,
  useUpdateElement: () => noopUpdate,
  useSetEditingMode: () => noopSetEditingMode,
  useEventMode: () => offEventMode,
};

export function registerInteractionsEditorAdapter(
  adapter: InteractionsEditorAdapter,
): void {
  currentAdapter = adapter;
}

export function getInteractionsEditorAdapter(): InteractionsEditorAdapter {
  return currentAdapter;
}
