import { isApiError } from "@webbuilder/site-runtime/api-error";

const MESSAGES: Record<string, string> = {
  figma_not_connected: "Connect your Figma account first.",
  figma_token_invalid: "Your Figma token is invalid or expired. Reconnect Figma.",
  figma_bad_request: "That doesn't look like a Figma frame link.",
  figma_no_access: "This Figma file isn't shared with your Figma account.",
  figma_node_not_found: "Couldn't find that frame. Copy the link again from Figma.",
  figma_too_large: "This frame is too large to import. Select a smaller frame.",
  figma_too_many_assets: "This frame is too large to import. Select a smaller frame.",
  figma_rate_limited: "Figma is rate-limiting requests. Try again in a minute.",
};
const UNAVAILABLE = "Figma import isn't configured on this server.";
const FALLBACK = "Figma import failed. Please try again.";
const FORBIDDEN = "You don't have permission to import into this project.";
const NOT_FOUND = "This project couldn't be found.";
const TIMEOUT = "Figma took too long to respond. Try again.";

/** 4xx bodies carry the code as the message; 5xx bodies are hidden, so map by status. */
export function figmaErrorMessage(error: unknown): string {
  if (!isApiError(error)) return FALLBACK;
  if (error.kind === "timeout" || error.status === 504) return TIMEOUT;
  if (error.status === 503) return UNAVAILABLE;
  const mapped = Object.hasOwn(MESSAGES, error.message) ? MESSAGES[error.message] : undefined;
  if (mapped) return mapped;
  if (error.status === 403) return FORBIDDEN;
  if (error.status === 404) return NOT_FOUND;
  return FALLBACK;
}
