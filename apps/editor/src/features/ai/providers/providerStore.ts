import { create } from "zustand";
import { DEFAULT_BRIDGE_URL, normalizeBridgeUrl } from "./localBridgeProvider";
import type { ApiKeyProviderConfig, ProviderDescriptor } from "./types";

const KEY_BRIDGE_URL = "wb:copilot:bridgeUrl";
const KEY_BRIDGE_TOKEN = "wb:copilot:bridgeToken";
const KEY_REMEMBER_TOKEN = "wb:copilot:rememberBridgeToken";
const KEY_SELECTED_PROVIDER = "wb:copilot:selectedProviderId";
const KEY_MODEL_OVERRIDES = "wb:copilot:modelOverrides";
const KEY_ATTACH_MCP = "wb:copilot:attachMcp";
const KEY_MCP_TOKEN = "wb:copilot:mcpToken";
const KEY_MCP_URL = "wb:copilot:mcpUrl";

function readStorage(store: "local" | "session", key: string): string | null {
  try {
    const target = store === "local" ? window.localStorage : window.sessionStorage;
    return target.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(
  store: "local" | "session",
  key: string,
  value: string | null,
): void {
  try {
    const target = store === "local" ? window.localStorage : window.sessionStorage;
    if (value === null) {
      target.removeItem(key);
    } else {
      target.setItem(key, value);
    }
  } catch {
    // Storage unavailable (private browsing / node tests).
  }
}

function readModelOverrides(): Record<string, string> {
  const raw = readStorage("local", KEY_MODEL_OVERRIDES);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string") out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export type BridgeConnectionState = "idle" | "connecting" | "connected" | "error";

export interface ProviderStoreState {
  readonly bridgeUrl: string;
  readonly bridgeToken: string;
  readonly rememberBridgeToken: boolean;
  readonly bridgeState: BridgeConnectionState;
  readonly bridgeError: string | null;
  readonly bridgeProviders: readonly ProviderDescriptor[];
  readonly apiProviders: readonly ApiKeyProviderConfig[];
  readonly selectedProviderId: string | null;
  readonly modelOverrides: Readonly<Record<string, string>>;
  readonly attachMcp: boolean;
  readonly mcpToken: string;
  readonly mcpUrl: string;
  readonly sessionIds: Readonly<Record<string, string>>;

  setBridgeUrl: (url: string) => void;
  setBridgeToken: (token: string) => void;
  setRememberBridgeToken: (remember: boolean) => void;
  setBridgeStatus: (
    state: BridgeConnectionState,
    providers?: readonly ProviderDescriptor[],
    error?: string | null,
  ) => void;
  setApiProviders: (providers: readonly ApiKeyProviderConfig[]) => void;
  setSelectedProviderId: (providerId: string | null) => void;
  setModelOverride: (providerId: string, model: string) => void;
  setAttachMcp: (enabled: boolean) => void;
  setMcpCredentials: (url: string, token: string) => void;
  setSessionId: (key: string, sessionId: string | null) => void;
}

const initialRemember = readStorage("local", KEY_REMEMBER_TOKEN) === "1";
const initialBridgeToken =
  readStorage("session", KEY_BRIDGE_TOKEN) ??
  (initialRemember ? readStorage("local", KEY_BRIDGE_TOKEN) : null) ??
  "";

export function makeSessionKey(conversationId: string, providerId: string): string {
  return `${conversationId}::${providerId}`;
}

export const useProviderStore = create<ProviderStoreState>((set, get) => ({
  bridgeUrl: normalizeBridgeUrl(
    readStorage("local", KEY_BRIDGE_URL) ?? DEFAULT_BRIDGE_URL,
  ),
  bridgeToken: initialBridgeToken,
  rememberBridgeToken: initialRemember,
  bridgeState: "idle",
  bridgeError: null,
  bridgeProviders: [],
  apiProviders: [],
  selectedProviderId: readStorage("local", KEY_SELECTED_PROVIDER),
  modelOverrides: readModelOverrides(),
  attachMcp: readStorage("local", KEY_ATTACH_MCP) === "1",
  mcpToken: readStorage("session", KEY_MCP_TOKEN) ?? "",
  mcpUrl: readStorage("session", KEY_MCP_URL) ?? "",
  sessionIds: {},

  setBridgeUrl: (url: string): void => {
    const normalized = normalizeBridgeUrl(url);
    writeStorage("local", KEY_BRIDGE_URL, normalized);
    set({ bridgeUrl: normalized });
  },

  setBridgeToken: (token: string): void => {
    writeStorage("session", KEY_BRIDGE_TOKEN, token || null);
    if (get().rememberBridgeToken) {
      writeStorage("local", KEY_BRIDGE_TOKEN, token || null);
    }
    set({ bridgeToken: token });
  },

  setRememberBridgeToken: (remember: boolean): void => {
    writeStorage("local", KEY_REMEMBER_TOKEN, remember ? "1" : "0");
    if (remember) {
      const current = get().bridgeToken;
      writeStorage("local", KEY_BRIDGE_TOKEN, current || null);
    } else {
      writeStorage("local", KEY_BRIDGE_TOKEN, null);
    }
    set({ rememberBridgeToken: remember });
  },

  setBridgeStatus: (
    state: BridgeConnectionState,
    providers?: readonly ProviderDescriptor[],
    error: string | null = null,
  ): void => {
    set((prev) => {
      const nextProviders = providers ?? prev.bridgeProviders;
      let nextSelected = prev.selectedProviderId;
      if (state === "connected" && !nextSelected) {
        const firstAvailable = nextProviders.find((p) => p.available);
        if (firstAvailable) {
          nextSelected = firstAvailable.id;
          writeStorage("local", KEY_SELECTED_PROVIDER, firstAvailable.id);
        }
      }
      return {
        bridgeState: state,
        bridgeProviders: nextProviders,
        bridgeError: error,
        selectedProviderId: nextSelected,
      };
    });
  },

  setApiProviders: (providers: readonly ApiKeyProviderConfig[]): void => {
    set({ apiProviders: providers });
  },

  setSelectedProviderId: (providerId: string | null): void => {
    writeStorage("local", KEY_SELECTED_PROVIDER, providerId);
    set({ selectedProviderId: providerId });
  },

  setModelOverride: (providerId: string, model: string): void => {
    set((prev) => {
      const next: Record<string, string> = { ...prev.modelOverrides };
      if (model.trim()) {
        next[providerId] = model.trim();
      } else {
        delete next[providerId];
      }
      writeStorage("local", KEY_MODEL_OVERRIDES, JSON.stringify(next));
      return { modelOverrides: next };
    });
  },

  setAttachMcp: (enabled: boolean): void => {
    writeStorage("local", KEY_ATTACH_MCP, enabled ? "1" : "0");
    set({ attachMcp: enabled });
  },

  setMcpCredentials: (url: string, token: string): void => {
    // MCP tokens are kept strictly in sessionStorage, never localStorage.
    writeStorage("session", KEY_MCP_URL, url || null);
    writeStorage("session", KEY_MCP_TOKEN, token || null);
    set({ mcpUrl: url, mcpToken: token });
  },

  setSessionId: (key: string, sessionId: string | null): void => {
    set((prev) => {
      const next: Record<string, string> = { ...prev.sessionIds };
      if (sessionId) {
        next[key] = sessionId;
      } else {
        delete next[key];
      }
      return { sessionIds: next };
    });
  },
}));
