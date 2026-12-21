import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

/** Left rail entries, in display order. */
export const RAIL_IDS = [
  "insert",
  "layers",
  "pages",
  "components",
  "assets",
  "cms",
  "logic",
  "history",
  "ai",
] as const;
export type RailId = (typeof RAIL_IDS)[number];

type ChromeLayout = {
  activePanel: RailId;
  panelOpen: boolean;
  inspectorOpen: boolean;
};

export const DEFAULT_CHROME: ChromeLayout = {
  activePanel: "insert",
  panelOpen: true,
  inspectorOpen: true,
};

/** Persisted values may come from an older build: trust nothing. */
export function sanitizeChrome(value: unknown): ChromeLayout {
  const v = (value && typeof value === "object" ? value : {}) as Record<
    string,
    unknown
  >;
  const validPanel = (RAIL_IDS as readonly unknown[]).includes(v.activePanel);
  return {
    activePanel: validPanel
      ? (v.activePanel as RailId)
      : DEFAULT_CHROME.activePanel,
    panelOpen:
      typeof v.panelOpen === "boolean" ? v.panelOpen : DEFAULT_CHROME.panelOpen,
    inspectorOpen:
      typeof v.inspectorOpen === "boolean"
        ? v.inspectorOpen
        : DEFAULT_CHROME.inspectorOpen,
  };
}

export type InspectorTab = "style" | "settings" | "interact";
export type SettingsTab =
  | "general"
  | "auth"
  | "tokens"
  | "colors"
  | "typography"
  | "layout"
  | "css";

interface EditorChromeState extends ChromeLayout {
  settingsOpen: boolean;
  settingsTab: SettingsTab;
  inspectorTab: InspectorTab;
  /** True while Code is open inside Design (auto-hides sidebars without mutating persisted prefs). */
  codeFocus: boolean;
  /** Ephemeral left-panel peek state while `codeFocus` is true. */
  codePanelOpen: boolean;
  /** Ephemeral right-inspector peek state while `codeFocus` is true. */
  codeInspectorOpen: boolean;
  /** Ephemeral width (px) of the floating Code overlay card. */
  codeOverlayWidth: number;
  /** Opens `id`; re-selecting the open panel collapses it. */
  selectPanel: (id: RailId) => void;
  /** Shows `id` and never collapses it (unlike selectPanel on the open panel). */
  openPanel: (id: RailId) => void;
  togglePanel: () => void;
  closePanel: () => void;
  toggleInspector: () => void;
  setInspectorTab: (tab: InspectorTab) => void;
  /** Shows the inspector (if collapsed) and switches to `tab`. */
  openInspectorTab: (tab: InspectorTab) => void;
  setSettingsOpen: (open: boolean) => void;
  /** Opens Project Settings directly to `tab`. */
  openSettingsTab: (tab: SettingsTab) => void;
  /** Toggles ephemeral code-focus layout; always resets peek panels cleanly on transition. */
  setCodeFocus: (active: boolean) => void;
  /** Updates the floating Code overlay width (px). */
  setCodeOverlayWidth: (width: number) => void;
}

export const useEditorChromeStore = create<EditorChromeState>()(
  persist(
    (set) => ({
      ...DEFAULT_CHROME,
      settingsOpen: false,
      settingsTab: "general",
      inspectorTab: "style",
      codeFocus: false,
      codePanelOpen: false,
      codeInspectorOpen: false,
      codeOverlayWidth: 560,
      selectPanel: (id) =>
        set((s) => {
          if (s.codeFocus) {
            return s.activePanel === id && s.codePanelOpen
              ? { codePanelOpen: false }
              : { activePanel: id, codePanelOpen: true };
          }
          return s.activePanel === id && s.panelOpen
            ? { panelOpen: false }
            : { activePanel: id, panelOpen: true };
        }),
      openPanel: (id) =>
        set((s) =>
          s.codeFocus
            ? { activePanel: id, codePanelOpen: true }
            : { activePanel: id, panelOpen: true },
        ),
      togglePanel: () =>
        set((s) =>
          s.codeFocus
            ? { codePanelOpen: !s.codePanelOpen }
            : { panelOpen: !s.panelOpen },
        ),
      closePanel: () =>
        set((s) => (s.codeFocus ? { codePanelOpen: false } : { panelOpen: false })),
      toggleInspector: () =>
        set((s) =>
          s.codeFocus
            ? { codeInspectorOpen: !s.codeInspectorOpen }
            : { inspectorOpen: !s.inspectorOpen },
        ),
      setInspectorTab: (inspectorTab) => set({ inspectorTab }),
      openInspectorTab: (inspectorTab) =>
        set((s) =>
          s.codeFocus
            ? { codeInspectorOpen: true, inspectorTab }
            : { inspectorOpen: true, inspectorTab },
        ),
      setSettingsOpen: (open) =>
        set((s) => ({
          settingsOpen: open,
          settingsTab: open ? s.settingsTab : "general",
        })),
      openSettingsTab: (tab) => set({ settingsOpen: true, settingsTab: tab }),
      setCodeFocus: (active) =>
        set((s) => ({
          codeFocus: active,
          codePanelOpen: false,
          codeInspectorOpen: active ? s.inspectorOpen : false,
        })),
      setCodeOverlayWidth: (codeOverlayWidth) => set({ codeOverlayWidth }),
    }),
    {
      name: "editor-chrome",
      version: 1,
      // Node (SSR) exposes `localStorage` as undefined rather than throwing;
      // throwing here makes zustand fall back to in-memory state.
      storage: createJSONStorage(() => {
        if (typeof window === "undefined" || !window.localStorage) {
          throw new Error("localStorage unavailable");
        }
        return window.localStorage;
      }),
      // The server renders defaults; EditorLayout rehydrates after mount so
      // the first client render matches the server HTML.
      skipHydration: true,
      partialize: ({ activePanel, panelOpen, inspectorOpen }) => ({
        activePanel,
        panelOpen,
        inspectorOpen,
      }),
      merge: (persisted, current) => ({
        ...current,
        ...sanitizeChrome(persisted),
      }),
    },
  ),
);
