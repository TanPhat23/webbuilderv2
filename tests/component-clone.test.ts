import assert from "node:assert/strict";
import { test } from "node:test";
import { cloneComponentTree } from "../packages/site-runtime/src/projects/components";
import type { EditorElement } from "../packages/site-runtime/src/types/global.type";

test("a cloned component keeps its prop bindings pointing at the copied nodes", () => {
  const source = {
    id: "old_root", type: "Article", pageId: "p", content: "", styles: {},
    settings: { componentProps: { title: { nodeId: "old_title", field: "text", defaultValue: "Fast" } } },
    elements: [{ id: "old_title", type: "Heading", pageId: "p", parentId: "old_root", content: "Fast", styles: {}, settings: null }],
  } as unknown as EditorElement;

  const copy = cloneComponentTree(source, "cp_page") as unknown as {
    settings: { componentProps: { title: { nodeId: string } } };
    elements: { id: string }[];
  };

  assert.notEqual(copy.elements[0]?.id, "old_title");
  assert.equal(copy.settings.componentProps.title.nodeId, copy.elements[0]?.id);
});
