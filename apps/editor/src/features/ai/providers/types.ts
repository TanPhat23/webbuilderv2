export type ProviderKind = "local-bridge" | "api-key" | "default";

export type ChatErrorCode =
  | "bridge_offline"
  | "unauthorized"
  | "cli_missing"
  | "auth_required"
  | "rate_limited"
  | "timeout"
  | "cancelled"
  | "provider_error"
  | "invalid_request";

export interface ProviderDescriptor {
  readonly id: string;
  readonly kind: ProviderKind;
  readonly label: string;
  readonly available: boolean;
  readonly reason?: string;
  readonly defaultModel?: string;
  readonly supportsMcp: boolean;
  readonly supportsResume: boolean;
}

export type ChatStreamEvent =
  | { readonly type: "session"; readonly sessionId: string }
  | { readonly type: "text_delta"; readonly text: string }
  | { readonly type: "tool_status"; readonly label: string; readonly detail?: string }
  | { readonly type: "done"; readonly sessionId?: string }
  | {
      readonly type: "error";
      readonly code: ChatErrorCode;
      readonly message: string;
      readonly hint?: string;
    };

export interface ChatTurnMcpConfig {
  readonly url: string;
  readonly token: string;
}

export interface ChatTurnRequest {
  readonly conversationId: string;
  readonly providerId: string;
  readonly prompt: string;
  readonly systemContext?: string;
  readonly sessionId?: string;
  readonly model?: string;
  readonly mcp?: ChatTurnMcpConfig;
  readonly signal: AbortSignal;
}

export interface ApiKeyProviderConfig {
  readonly provider: ApiProviderSlug;
  readonly label: string;
  readonly configured: boolean;
  readonly accountHandle?: string;
  readonly updatedAt?: string;
}

export type ApiProviderSlug =
  | "anthropic"
  | "openai"
  | "gemini"
  | "openrouter"
  | "openai-compat";

export const API_PROVIDER_META: ReadonlyArray<{
  readonly slug: ApiProviderSlug;
  readonly label: string;
  readonly defaultModel: string;
  readonly requiresBaseUrl: boolean;
}> = [
  {
    slug: "anthropic",
    label: "Anthropic (Claude)",
    defaultModel: "claude-sonnet-4-5",
    requiresBaseUrl: false,
  },
  {
    slug: "openai",
    label: "OpenAI",
    defaultModel: "gpt-4o",
    requiresBaseUrl: false,
  },
  {
    slug: "gemini",
    label: "Google Gemini",
    defaultModel: "gemini-2.5-flash",
    requiresBaseUrl: false,
  },
  {
    slug: "openrouter",
    label: "OpenRouter",
    defaultModel: "anthropic/claude-sonnet-4.5",
    requiresBaseUrl: false,
  },
  {
    slug: "openai-compat",
    label: "OpenAI-Compatible",
    defaultModel: "gpt-4o-mini",
    requiresBaseUrl: true,
  },
];

const ERROR_CODES: ReadonlySet<string> = new Set<ChatErrorCode>([
  "bridge_offline",
  "unauthorized",
  "cli_missing",
  "auth_required",
  "rate_limited",
  "timeout",
  "cancelled",
  "provider_error",
  "invalid_request",
]);

const PROVIDER_KINDS: ReadonlySet<string> = new Set<ProviderKind>([
  "local-bridge",
  "api-key",
  "default",
]);

const API_PROVIDER_SLUGS: ReadonlySet<string> = new Set<ApiProviderSlug>([
  "anthropic",
  "openai",
  "gemini",
  "openrouter",
  "openai-compat",
]);

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isChatErrorCode(value: unknown): value is ChatErrorCode {
  return typeof value === "string" && ERROR_CODES.has(value);
}

export function isProviderKind(value: unknown): value is ProviderKind {
  return typeof value === "string" && PROVIDER_KINDS.has(value);
}

export function isApiProviderSlug(value: unknown): value is ApiProviderSlug {
  return typeof value === "string" && API_PROVIDER_SLUGS.has(value);
}

export function parseChatStreamEvent(
  eventType: string,
  payload: unknown,
): ChatStreamEvent | null {
  if (!isRecord(payload)) return null;
  switch (eventType) {
    case "session":
      return typeof payload.sessionId === "string" && payload.sessionId.length > 0
        ? { type: "session", sessionId: payload.sessionId }
        : null;
    case "text_delta":
      return typeof payload.text === "string"
        ? { type: "text_delta", text: payload.text }
        : null;
    case "tool_status":
      if (typeof payload.label !== "string" || payload.label.length === 0) {
        return null;
      }
      return {
        type: "tool_status",
        label: payload.label,
        detail: typeof payload.detail === "string" ? payload.detail : undefined,
      };
    case "done":
      return {
        type: "done",
        sessionId:
          typeof payload.sessionId === "string" && payload.sessionId.length > 0
            ? payload.sessionId
            : undefined,
      };
    case "error": {
      const code: ChatErrorCode = isChatErrorCode(payload.code)
        ? payload.code
        : "provider_error";
      const message =
        typeof payload.message === "string" && payload.message.length > 0
          ? payload.message
          : "Provider returned an error.";
      const hint =
        typeof payload.hint === "string" && payload.hint.length > 0
          ? payload.hint
          : undefined;
      return { type: "error", code, message, hint };
    }
    default:
      return null;
  }
}

export function parseProviderDescriptor(value: unknown): ProviderDescriptor | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.id !== "string" ||
    typeof value.label !== "string" ||
    typeof value.available !== "boolean"
  ) {
    return null;
  }
  const kind: ProviderKind = isProviderKind(value.kind) ? value.kind : "local-bridge";
  return {
    id: value.id,
    kind,
    label: value.label,
    available: value.available,
    reason: typeof value.reason === "string" ? value.reason : undefined,
    defaultModel:
      typeof value.defaultModel === "string" ? value.defaultModel : undefined,
    supportsMcp: value.supportsMcp === true,
    supportsResume: value.supportsResume === true,
  };
}

export function parseApiKeyProviderConfig(
  value: unknown,
): ApiKeyProviderConfig | null {
  if (!isRecord(value) || !isApiProviderSlug(value.provider)) return null;
  return {
    provider: value.provider,
    label:
      typeof value.label === "string" ? value.label : value.provider,
    configured: value.configured === true,
    accountHandle:
      typeof value.accountHandle === "string" ? value.accountHandle : undefined,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : undefined,
  };
}

export function parseErrorMessageFromBody(body: string, fallback: string): string {
  try {
    const parsed: unknown = JSON.parse(body);
    if (isRecord(parsed) && typeof parsed.error === "string" && parsed.error.trim()) {
      return parsed.error.trim();
    }
    if (isRecord(parsed) && typeof parsed.message === "string" && parsed.message.trim()) {
      return parsed.message.trim();
    }
  } catch {
    // Non-JSON response body; fall back to status text.
  }
  return body.trim() || fallback;
}
