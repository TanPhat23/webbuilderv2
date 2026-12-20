import {
  type ChatErrorCode,
  type ChatStreamEvent,
  parseChatStreamEvent,
  parseErrorMessageFromBody,
} from "./types";

export interface SseStreamOptions {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: unknown;
  readonly signal: AbortSignal;
  readonly onEvent: (event: ChatStreamEvent) => void;
  readonly fetchImpl?: typeof fetch;
}

function mapHttpStatusToCode(status: number): ChatErrorCode {
  if (status === 401 || status === 403) return "unauthorized";
  if (status === 429) return "rate_limited";
  if (status === 400 || status === 413) return "invalid_request";
  if (status === 422) return "cli_missing";
  return "provider_error";
}

function dispatchBlock(
  block: string,
  onEvent: (event: ChatStreamEvent) => void,
): void {
  const lines = block.split(/\r?\n/);
  let eventType = "";
  const dataLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith(":")) continue;
    if (line.startsWith("event:")) {
      eventType = line.slice("event:".length).trim();
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice("data:".length).trimStart());
    }
  }

  if (!eventType || dataLines.length === 0) return;
  const raw = dataLines.join("\n");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return;
  }
  const event = parseChatStreamEvent(eventType, parsed);
  if (event) {
    onEvent(event);
  }
}

export async function streamSSE(options: SseStreamOptions): Promise<void> {
  const fetchFn = options.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await fetchFn(options.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        ...options.headers,
      },
      body: JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (error: unknown) {
    if (options.signal.aborted) {
      options.onEvent({
        type: "error",
        code: "cancelled",
        message: "Generation stopped.",
      });
      return;
    }
    options.onEvent({
      type: "error",
      code: "bridge_offline",
      message:
        error instanceof Error && error.message
          ? error.message
          : "Unable to connect to the selected provider.",
    });
    return;
  }

  if (!response.ok) {
    const bodyText = await response.text().catch(() => "");
    options.onEvent({
      type: "error",
      code: mapHttpStatusToCode(response.status),
      message: parseErrorMessageFromBody(
        bodyText,
        `Request failed (${response.status})`,
      ),
    });
    return;
  }

  if (!response.body) {
    options.onEvent({
      type: "error",
      code: "provider_error",
      message: "Streaming response body was empty.",
    });
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });

      let boundary = buffer.search(/\r?\n\r?\n/);
      while (boundary !== -1) {
        const block = buffer.slice(0, boundary);
        const sepLength = buffer[boundary] === "\r" ? 4 : 2;
        buffer = buffer.slice(boundary + sepLength);
        dispatchBlock(block, options.onEvent);
        boundary = buffer.search(/\r?\n\r?\n/);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim().length > 0) {
      dispatchBlock(buffer, options.onEvent);
    }
  } catch (error: unknown) {
    if (options.signal.aborted) {
      options.onEvent({
        type: "error",
        code: "cancelled",
        message: "Generation stopped.",
      });
      return;
    }
    options.onEvent({
      type: "error",
      code: "provider_error",
      message:
        error instanceof Error ? error.message : "Stream interrupted unexpectedly.",
    });
  } finally {
    reader.releaseLock();
  }
}
