import { networkError, parseErrorResponse } from "./api-error";

export const DEFAULT_GO_REQUEST_TIMEOUT_MS = 15_000;

export type GoHttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface GoFetchInit {
  readonly method?: GoHttpMethod;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: unknown;
  readonly timeoutMs?: number;
  readonly baseUrl?: string;
}

/**
 * Resolves the Go API server base URL consistently across `apps/sites` and
 * `apps/editor`, stripping trailing slashes.
 */
export function resolveGoServerBaseUrl(
  override?: string,
  fallback = "http://localhost:8080",
): string {
  const fromImportMeta =
    typeof import.meta !== "undefined"
      ? (import.meta as { env?: Record<string, string | undefined> }).env
          ?.VITE_GO_SERVER_URL?.trim()
      : undefined;
  const fromProcess =
    typeof process !== "undefined"
      ? process.env?.GO_SERVER_URL?.trim()
      : undefined;
  const raw = override?.trim() || fromProcess || fromImportMeta || fallback;
  return raw.replace(/\/+$/, "");
}

/**
 * URL-encodes each path segment of a multi-segment page or item slug.
 */
export function encodeSlugPath(slug: string): string {
  return slug
    .split("/")
    .filter((segment) => segment.length > 0)
    .map(encodeURIComponent)
    .join("/");
}

/**
 * Typed JSON fetch wrapper against the Go API server with timeout handling
 * and normalized ApiError parsing.
 */
export async function fetchGoJson<T>(
  path: string,
  init: GoFetchInit = {},
): Promise<T> {
  const method = init.method ?? "GET";
  const baseUrl = resolveGoServerBaseUrl(init.baseUrl);
  const url = `${baseUrl}${path}`;
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
    ...(init.headers ?? {}),
  };

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      signal: AbortSignal.timeout(init.timeoutMs ?? DEFAULT_GO_REQUEST_TIMEOUT_MS),
    });
  } catch (cause: unknown) {
    throw networkError(cause, { method, url });
  }

  const text = await response.text().catch(() => "");
  if (!response.ok) {
    throw parseErrorResponse(response.status, text, { method, url });
  }
  if (!text) {
    return undefined as T;
  }
  return JSON.parse(text) as T;
}
