import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError } from "@webbuilder/site-runtime/api-error";
import { figmaErrorMessage } from "../apps/editor/src/features/editor/lib/figma/figmaErrors";
import { importSummary, insertIndexAfter } from "../apps/editor/src/features/editor/lib/figma/importResult";

const sections = [{ id: "a" }, { id: "b" }, { id: "c" }];
const none = { skippedNodes: 0, approximatedGradients: 0, missingAssets: 0, flattenedTextRuns: 0, rotatedNodes: 0 };

test("insertIndexAfter inserts after a selected section", () => {
  assert.equal(insertIndexAfter(sections, "b"), 2);
});

test("insertIndexAfter appends when nothing or a nested element is selected", () => {
  assert.equal(insertIndexAfter(sections, undefined), 3);
  assert.equal(insertIndexAfter(sections, "nested-child"), 3);
});

test("importSummary lists warnings and unloaded fonts, or null when clean", () => {
  assert.equal(importSummary(none, [], []), null);
  assert.equal(
    importSummary({ ...none, skippedNodes: 2, flattenedTextRuns: 1 }, ["1 image could not be imported"], ["Roboto"]),
    "1 image could not be imported\n2 unsupported layers skipped\n1 text style simplified\nFonts not loaded: Roboto. Add them with an @import in project CSS.",
  );
});

test("figmaErrorMessage maps codes and statuses", () => {
  assert.equal(figmaErrorMessage(new ApiError("figma_no_access", 403, "forbidden")), "This Figma file isn't shared with your Figma account.");
  assert.equal(figmaErrorMessage(new ApiError("Something went wrong on our side. Please try again.", 503, "server")), "Figma import isn't configured on this server.");
  assert.equal(figmaErrorMessage(new ApiError("The request took too long. Please try again.", 0, "timeout")), "Figma took too long to respond. Try again.");
  assert.equal(figmaErrorMessage(new Error("x")), "Figma import failed. Please try again.");
});

// Every code the Go API can send, as the client sees it: 4xx bodies carry the
// code as the message, 5xx bodies are replaced with a generic fallback.
test("figmaErrorMessage covers every server error code", () => {
  const cases: Array<[string, number, ApiError["kind"], string]> = [
    ["figma_bad_request", 400, "client", "That doesn't look like a Figma frame link."],
    ["figma_token_invalid", 400, "client", "Your Figma token is invalid or expired. Reconnect Figma."],
    ["figma_no_access", 403, "forbidden", "This Figma file isn't shared with your Figma account."],
    ["figma_node_not_found", 404, "not_found", "Couldn't find that frame. Copy the link again from Figma."],
    ["figma_not_connected", 409, "client", "Connect your Figma account first."],
    ["figma_too_large", 413, "client", "This frame is too large to import. Select a smaller frame."],
    ["figma_too_many_assets", 413, "client", "This frame is too large to import. Select a smaller frame."],
    ["figma_rate_limited", 429, "client", "Figma is rate-limiting requests. Try again in a minute."],
  ];
  for (const [code, status, kind, text] of cases) {
    assert.equal(figmaErrorMessage(new ApiError(code, status, kind)), text, code);
  }
  const generic = "Something went wrong on our side. Please try again.";
  assert.equal(figmaErrorMessage(new ApiError(generic, 503, "server")), "Figma import isn't configured on this server.");
  assert.equal(figmaErrorMessage(new ApiError(generic, 504, "server")), "Figma took too long to respond. Try again.");
  // figma_failed (500) has no mapping: fall back to the Figma-specific generic message.
  assert.equal(figmaErrorMessage(new ApiError(generic, 500, "server")), "Figma import failed. Please try again.");
});

test("figmaErrorMessage never surfaces raw server text for non-figma errors", () => {
  assert.equal(figmaErrorMessage(new ApiError("forbidden", 403, "forbidden")), "You don't have permission to import into this project.");
  assert.equal(figmaErrorMessage(new ApiError("not found", 404, "not_found")), "This project couldn't be found.");
  assert.equal(figmaErrorMessage(new ApiError("weird_code", 400, "client")), "Figma import failed. Please try again.");
  assert.equal(figmaErrorMessage(new ApiError("figma_no_access", 403, "forbidden")), "This Figma file isn't shared with your Figma account.");
});
