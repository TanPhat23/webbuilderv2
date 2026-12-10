import { registerInteractionsEditorAdapter } from "@/features/interactions/editor-bridge";
import { useEditorContext } from "../context/EditorContext";
import { useEventModeStore } from "../store/event-mode-store";
import { ElementStore } from "../store/element-store";
import { useElements, useUpdateElement } from "../store/selectors/element-selectors";
import {
  useSelectedElement,
  useSetSelectedElement,
} from "../store/selectors/selection-selectors";

function useSetEditingMode() {
  return useEditorContext().setEditingMode;
}

function useEventMode() {
  const enabled = useEventModeStore((s) => s.isEventModeEnabled);
  const toggle = useEventModeStore((s) => s.toggleEventMode);
  return { enabled, toggle };
}

let registered = false;

export function ensureInteractionsEditorBridge(): void {
  if (registered) return;
  registered = true;
  registerInteractionsEditorAdapter({
    elementStore: ElementStore,
    useElements,
    useSelectedElement,
    useSetSelectedElement,
    useUpdateElement,
    useSetEditingMode,
    useEventMode,
  });
}
