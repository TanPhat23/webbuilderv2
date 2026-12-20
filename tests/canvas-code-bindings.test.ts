import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { ButtonElement } from "@webbuilder/site-runtime/types/elements";
import {
  applyCanvasBindingText,
  formatFriendlyCodeText,
  hasDynamicCodeProp,
  humanizeCodeExpression,
} from "@/features/editor/components/elements/shared/canvasCodeBindings";

describe("canvasCodeBindings", () => {
  test("humanizeCodeExpression turns raw JS expressions into readable labels", () => {
    assert.equal(humanizeCodeExpression('String(cat.name || "")'), "Name");
    assert.equal(humanizeCodeExpression('String(v.size || "")'), "Size");
    assert.equal(humanizeCodeExpression("Number(v.unit_price ?? 0).toFixed(2)"), "Unit Price");
    assert.equal(humanizeCodeExpression("filteredProducts.length"), "Filtered Products");
    assert.equal(humanizeCodeExpression("1 + 2"), "Dynamic text");
  });

  test("formatFriendlyCodeText preserves static text while humanizing expressions", () => {
    assert.equal(
      formatFriendlyCodeText({
        codeText: ["$", { expr: "Number(v.price || 0).toFixed(2)" }],
      }),
      "$Price",
    );
    assert.equal(
      formatFriendlyCodeText({
        codeText: [{ expr: 'String(cat.name || "")' }],
      }),
      "Name",
    );
    assert.equal(formatFriendlyCodeText({}), undefined);
  });

  test("hasDynamicCodeProp detects dynamic attribute bindings", () => {
    assert.equal(
      hasDynamicCodeProp({ codeProps: ["src={p.image_url}", "alt={p.name}"] }, "src"),
      true,
    );
    assert.equal(hasDynamicCodeProp({ codeProps: ["alt={p.name}"] }, "src"), false);
    assert.equal(hasDynamicCodeProp(undefined, "src"), false);
  });

  test("applyCanvasBindingText prefers resolved text and falls back to friendly label", () => {
    const button: ButtonElement = {
      id: "btn-1",
      pageId: "page-1",
      type: "Button",
      content: '{String(v.size || "")}',
      settings: {
        codeText: [{ expr: 'String(v.size || "")' }],
      } as unknown as ButtonElement["settings"],
    };

    assert.equal(applyCanvasBindingText(button, { text: "US 10" }, true).content, "US 10");
    assert.equal(applyCanvasBindingText(button, undefined, true).content, "Size");
    assert.equal(applyCanvasBindingText(button, undefined, false).content, '{String(v.size || "")}');
  });
});
