import { test } from "node:test";
import assert from "node:assert/strict";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { confirmPlaced } from "../apps/editor/src/features/editor/components/wireframe/confirmPlaced";

const el = (id: string, elements: EditorElement[] = []) => ({ id, type: "Section", elements }) as unknown as EditorElement;

test("confirmPlaced returns the element only when it is in the tree", () => {
  const added = el("new");
  assert.equal(confirmPlaced([el("a"), added], added), added);
  assert.equal(confirmPlaced([el("a", [el("deep")])], el("deep"))?.id, "deep");
});

test("confirmPlaced returns undefined when the store rejected the placement", () => {
  assert.equal(confirmPlaced([el("a")], el("ghost")), undefined);
  assert.equal(confirmPlaced([], el("ghost")), undefined);
});
