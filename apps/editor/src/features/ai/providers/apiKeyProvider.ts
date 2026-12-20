import { URLBuilder } from "@/utils/urlbuilder";
import { streamSSE } from "./sseClient";
import {
  type ApiKeyProviderConfig,
  type ApiProviderSlug,
  type ChatStreamEvent,
  type ChatTurnRequest,
  isRecord,
  parseApiKeyProviderConfig,
  parseErrorMessageFromBody,
} from "./types";

const AI_PROVIDERS_BASE = "/api/v1/ai/providers";
const AI_CHAT_STREAM = "/api/v1/ai/chat/stream";

function apiUrl(path: string): string {
  return new URLBuilder("api").setPath(path).build();
}

export interface SaveApiProviderInput {
  readonly apiKey: string;
  readonly baseUrl?: string;
  readonly defaultModel?: string;
}

export async function listApiProviders(
  authToken?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<readonly ApiKeyProviderConfig[]> {
  const headers: Record<string, string> = {};
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const response = await fetchImpl(apiUrl(AI_PROVIDERS_BASE), {
    method: "GET",
    headers,
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      parseErrorMessageFromBody(body, `Failed to load API providers (${response.status})`),
    );
  }
  const payload: unknown = await response.json();
  const list =
    isRecord(payload) && Array.isArray(payload.providers) ? payload.providers : [];
  const parsed: ApiKeyProviderConfig[] = [];
  for (const item of list) {
    const entry = parseApiKeyProviderConfig(item);
    if (entry) parsed.push(entry);
  }
  return parsed;
}

export async function saveApiProvider(
  provider: ApiProviderSlug,
  input: SaveApiProviderInput,
  authToken?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ApiKeyProviderConfig> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const response = await fetchImpl(apiUrl(`${AI_PROVIDERS_BASE}/${provider}`), {
    method: "PUT",
    headers,
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      parseErrorMessageFromBody(body, `Failed to save ${provider} key (${response.status})`),
    );
  }
  const payload: unknown = await response.json();
  const parsed = parseApiKeyProviderConfig(payload);
  if (!parsed) {
    throw new Error("Unexpected response from API provider endpoint.");
  }
  return parsed;
}

export async function deleteApiProvider(
  provider: ApiProviderSlug,
  authToken?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const headers: Record<string, string> = {};
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const response = await fetchImpl(apiUrl(`${AI_PROVIDERS_BASE}/${provider}`), {
    method: "DELETE",
    headers,
  });
  if (!response.ok && response.status !== 204) {
    const body = await response.text().catch(() => "");
    throw new Error(
      parseErrorMessageFromBody(body, `Failed to remove ${provider} (${response.status})`),
    );
  }
}

export async function testApiProvider(
  provider: ApiProviderSlug,
  authToken?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ readonly ok: boolean; readonly message: string }> {
  const headers: Record<string, string> = {};
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const response = await fetchImpl(apiUrl(`${AI_PROVIDERS_BASE}/${provider}/test`), {
    method: "POST",
    headers,
  });
  const body = await response.text().catch(() => "");
  if (!response.ok) {
    return {
      ok: false,
      message: parseErrorMessageFromBody(body, `Test failed (${response.status})`),
    };
  }
  return { ok: true, message: "Connection verified." };
}

export async function streamApiProviderTurn(
  request: ChatTurnRequest,
  authToken: string | undefined,
  onEvent: (event: ChatStreamEvent) => void,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const headers: Record<string, string> = {};
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  await streamSSE({
    url: apiUrl(AI_CHAT_STREAM),
    headers,
    body: {
      conversationId: request.conversationId,
      providerId: request.providerId,
      prompt: request.prompt,
      systemContext: request.systemContext,
      model: request.model,
    },
    signal: request.signal,
    onEvent,
    fetchImpl,
  });
}
