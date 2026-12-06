import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeFigmaStatus } from "../apps/editor/src/features/editor/lib/figma/figmaStatus";

test("a missing available field counts as available", () => {
  assert.deepEqual(normalizeFigmaStatus({ connected: true, accountHandle: "ada" }), { connected: true, accountHandle: "ada", available: true });
  assert.equal(normalizeFigmaStatus({ connected: false }).available, true);
});

test("available:false is preserved and forces connected:false", () => {
  assert.deepEqual(normalizeFigmaStatus({ connected: true, available: false }), { connected: false, accountHandle: undefined, available: false });
});
