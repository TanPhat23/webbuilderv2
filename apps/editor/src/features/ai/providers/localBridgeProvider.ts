import { streamSSE } from "./sseClient";
import {
  type ChatStreamEvent,
  type ChatTurnRequest,
  type ProviderDescriptor,
  isRecord,
  parseErrorMessageFromBody,
  parseProviderDescriptor,
} from "./types";

export const DEFAULT_BRIDGE_URL = "http://127.0.0.1:8091";
export const DEFAULT_BRIDGE_DOWNLOAD_URL =
  "https://webbuildermcp-production.up.railway.app";

export type BridgePlatform = "unix" | "windows";

function resolveDefaultBridgeDownloadUrl(): string {
  const env: unknown =
    typeof import.meta !== "undefined" ? import.meta.env : undefined;
  if (isRecord(env) && typeof env.VITE_BRIDGE_DOWNLOAD_URL === "string") {
    const trimmed = env.VITE_BRIDGE_DOWNLOAD_URL.trim().replace(/\/+$/, "");
    if (trimmed) return trimmed;
  }
  return DEFAULT_BRIDGE_DOWNLOAD_URL;
}

export function detectBridgePlatform(
  userAgent: string = typeof navigator !== "undefined" ? navigator.userAgent : "",
): BridgePlatform {
  return /windows|win32|win64/i.test(userAgent) ? "windows" : "unix";
}

export function getBridgeLaunchCommand(
  platform: BridgePlatform,
  baseUrl: string = resolveDefaultBridgeDownloadUrl(),
): string {
  const normalizedBase =
    baseUrl.trim().replace(/\/+$/, "") || DEFAULT_BRIDGE_DOWNLOAD_URL;
  if (platform === "windows") {
    return `irm ${normalizedBase}/bridge/install.ps1 | iex`;
  }
  return `curl -fsSL ${normalizedBase}/bridge/install.sh | sh`;
}

export function normalizeBridgeUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return DEFAULT_BRIDGE_URL;
  return trimmed;
}

export function isLoopbackBridgeUrl(raw: string): boolean {
  try {
    const parsed = new URL(normalizeBridgeUrl(raw));
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return host === "127.0.0.1" || host === "localhost" || host === "::1" || host === "[::1]";
  } catch {
    return false;
  }
}

export interface BridgeDiscoveryResult {
  readonly ok: boolean;
  readonly providers: readonly ProviderDescriptor[];
  readonly error?: string;
  readonly code?: "bridge_offline" | "unauthorized" | "invalid_request";
}

export async function discoverBridgeProviders(
  bridgeUrl: string,
  pairingToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<BridgeDiscoveryResult> {
  const base = normalizeBridgeUrl(bridgeUrl);
  if (!isLoopbackBridgeUrl(base)) {
    return {
      ok: false,
      providers: [],
      code: "invalid_request",
      error: "Bridge URL must point to 127.0.0.1, localhost, or ::1.",
    };
  }
  const token = pairingToken.trim();
  if (!token) {
    return {
      ok: false,
      providers: [],
      code: "unauthorized",
      error: "Enter the pairing token printed by webbuilder-bridge.",
    };
  }

  let response: Response;
  try {
    response = await fetchImpl(`${base}/v1/providers`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    return {
      ok: false,
      providers: [],
      code: "bridge_offline",
      error: `Could not reach ${base}. Start webbuilder-bridge on your computer and try again.`,
    };
  }

  if (response.status === 401 || response.status === 403) {
    const text = await response.text().catch(() => "");
    return {
      ok: false,
      providers: [],
      code: "unauthorized",
      error: parseErrorMessageFromBody(
        text,
        "Pairing token rejected or browser origin not allowed.",
      ),
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      providers: [],
      error: `Bridge responded with HTTP ${response.status}.`,
    };
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return {
      ok: false,
      providers: [],
      error: "Bridge returned invalid JSON.",
    };
  }

  const rawList =
    isRecord(payload) && Array.isArray(payload.providers) ? payload.providers : [];
  const providers: ProviderDescriptor[] = [];
  for (const item of rawList) {
    const parsed = parseProviderDescriptor(item);
    if (parsed) providers.push(parsed);
  }
  return { ok: true, providers };
}

export async function streamBridgeTurn(
  bridgeUrl: string,
  pairingToken: string,
  request: ChatTurnRequest,
  onEvent: (event: ChatStreamEvent) => void,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const base = normalizeBridgeUrl(bridgeUrl);
  if (!isLoopbackBridgeUrl(base)) {
    onEvent({
      type: "error",
      code: "invalid_request",
      message: "Bridge URL must point to 127.0.0.1, localhost, or ::1.",
    });
    return;
  }
  if (!pairingToken.trim()) {
    onEvent({
      type: "error",
      code: "unauthorized",
      message: "Enter your bridge pairing token in Connect Provider.",
    });
    return;
  }

  await streamSSE({
    url: `${base}/v1/chat/stream`,
    headers: { Authorization: `Bearer ${pairingToken.trim()}` },
    body: {
      conversationId: request.conversationId,
      providerId: request.providerId,
      prompt: request.prompt,
      systemContext: request.systemContext,
      sessionId: request.sessionId,
      model: request.model,
      mcp: request.mcp,
    },
    signal: request.signal,
    onEvent: (ev) => {
      if (ev.type === "error" && ev.code === "bridge_offline") {
        onEvent({
          ...ev,
          hint: "Run the one-line webbuilder-bridge launcher from Connect Provider and check the URL and origin.",
        });
        return;
      }
      onEvent(ev);
    },
    fetchImpl,
  });
}
