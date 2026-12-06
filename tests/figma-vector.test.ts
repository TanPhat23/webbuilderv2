import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isVectorLike } from "../apps/editor/src/features/editor/lib/figma/isVectorLike";
import type { FigmaNode } from "../apps/editor/src/features/editor/lib/figma/figmaTypes";

const icons = JSON.parse(readFileSync(new URL("./fixtures/figma/icons.json", import.meta.url), "utf8")) as FigmaNode;

// Mirrors TestWalkIconsFixture in webbuilder.api.go/internal/figma/walker_test.go.
test("isVectorLike matches the Go walker on the shared fixture", () => {
  const vectorChildren = (icons.children ?? []).filter((c) => c.visible !== false && isVectorLike(c)).map((c) => c.id);
  assert.deepEqual(vectorChildren, ["2:1", "2:3"]);
  const row = icons.children!.find((c) => c.id === "2:6")!;
  assert.equal(isVectorLike(row), false);
  assert.equal(isVectorLike(row.children![0]), true);
});

test("a frame whose children are all hidden is not vector-like", () => {
  const empty = icons.children!.find((c) => c.id === "2:8")!;
  assert.equal(isVectorLike(empty), false);
});

test("text and auto-layout frames are never vector-like", () => {
  assert.equal(isVectorLike({ id: "1", name: "t", type: "TEXT" }), false);
  assert.equal(
    isVectorLike({ id: "1", name: "f", type: "FRAME", layoutMode: "VERTICAL", children: [{ id: "2", name: "v", type: "VECTOR" }] }),
    false,
  );
});
