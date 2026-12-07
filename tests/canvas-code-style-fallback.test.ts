import assert from "node:assert/strict";
import { test } from "node:test";
import { staticStyleFromCodeProps } from "../apps/editor/src/features/editor/lib/code/codePropsStyle";

test("a static style object in codeProps reaches the canvas", () => {
  assert.deepStrictEqual(
    staticStyleFromCodeProps(["style={{ width: 1180, maxWidth: '96vw', padding: 0 }}"]),
    { width: 1180, maxWidth: "96vw", padding: 0 },
  );
});

test("a ternary keeps only the entries both branches agree on", () => {
  assert.deepStrictEqual(
    staticStyleFromCodeProps([
      "open={isOpen}",
      "style={isOpen ? { width: 1180, padding: 0, opacity: 1 } : { width: 1180, padding: 0, opacity: 0 }}",
    ]),
    { width: 1180, padding: 0 },
  );
});

test("the Popover from the bug report resolves its code width", () => {
  const prop =
    "style={isCategoryMenuOpen ? {\n  width: 1180,\n  maxWidth: '96vw',\n  padding: 0,\n  borderRadius: 16,\n  overflow: 'hidden'\n} : {\n  width: 1180,\n  maxWidth: '96vw',\n  padding: 0,\n  borderRadius: 16,\n  overflow: 'hidden'\n}}";
  assert.deepStrictEqual(staticStyleFromCodeProps([prop]), {
    width: 1180,
    maxWidth: "96vw",
    padding: 0,
    borderRadius: 16,
    overflow: "hidden",
  });
});

test("styles that depend on runtime values are left to Preview", () => {
  assert.equal(staticStyleFromCodeProps(["style={{ width: size }}"]), undefined);
  assert.equal(staticStyleFromCodeProps(["style={getStyle()}"]), undefined);
  assert.equal(staticStyleFromCodeProps(["style={a ? { color: 'red' } : { color: 'blue' }}"]), undefined);
  assert.equal(staticStyleFromCodeProps(["className={x}"]), undefined);
  assert.equal(staticStyleFromCodeProps(undefined), undefined);
  assert.equal(staticStyleFromCodeProps(["style={{ broken"]), undefined);
});
