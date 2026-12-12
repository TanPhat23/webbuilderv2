import { describe, expect, test } from "bun:test";
import type { ButtonElement } from "@webbuilder/site-runtime/types/elements";
import {
  applyCanvasBindingText,
  formatFriendlyCodeText,
  hasDynamicCodeProp,
  humanizeCodeExpression,
} from "@/features/editor/components/elements/shared/canvasCodeBindings";

describe("canvasCodeBindings", () => {
  test("humanizeCodeExpression turns raw JS expressions into readable labels", () => {
    expect(humanizeCodeExpression('String(cat.name || "")')).toBe("Name");
    expect(humanizeCodeExpression('String(v.size || "")')).toBe("Size");
    expect(humanizeCodeExpression("Number(v.unit_price ?? 0).toFixed(2)")).toBe("Unit Price");
    expect(humanizeCodeExpression("filteredProducts.length")).toBe("Filtered Products");
    expect(humanizeCodeExpression("1 + 2")).toBe("Dynamic text");
  });

  test("formatFriendlyCodeText preserves static text while humanizing expressions", () => {
    expect(
      formatFriendlyCodeText({
        codeText: ["$", { expr: "Number(v.price || 0).toFixed(2)" }],
      }),
    ).toBe("$Price");
    expect(
      formatFriendlyCodeText({
        codeText: [{ expr: 'String(cat.name || "")' }],
      }),
    ).toBe("Name");
    expect(formatFriendlyCodeText({})).toBeUndefined();
  });

  test("hasDynamicCodeProp detects dynamic attribute bindings", () => {
    expect(
      hasDynamicCodeProp({ codeProps: ["src={p.image_url}", "alt={p.name}"] }, "src"),
    ).toBe(true);
    expect(hasDynamicCodeProp({ codeProps: ["alt={p.name}"] }, "src")).toBe(false);
    expect(hasDynamicCodeProp(undefined, "src")).toBe(false);
  });

  test("applyCanvasBindingText prefers resolved text and falls back to friendly label", () => {
    const button: ButtonElement = {
      id: "btn-1",
      type: "Button",
      content: '{String(v.size || "")}',
      settings: {
        codeText: [{ expr: 'String(v.size || "")' }],
      } as unknown as ButtonElement["settings"],
    };

    expect(applyCanvasBindingText(button, { text: "US 10" }, true).content).toBe("US 10");
    expect(applyCanvasBindingText(button, undefined, true).content).toBe("Size");
    expect(applyCanvasBindingText(button, undefined, false).content).toBe('{String(v.size || "")}');
  });
});
