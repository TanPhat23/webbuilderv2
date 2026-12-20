import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { ButtonElement } from "@webbuilder/site-runtime/types/elements";
import {
  applyCanvasBindingText,
  describeDataBinding,
  formatFriendlyCodeText,
  hasCodeTextBinding,
  hasDynamicCodeProp,
  humanizeCodeExpression,
  isInsideRepeatingElement,
  stripCodeTextSetting,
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

  test("hasCodeTextBinding and stripCodeTextSetting manage dynamic text bindings cleanly", () => {
    const settings = {
      codeText: [{ expr: 'getSelectedVariant(String(product.id))?.sku || ""' }],
      codeProps: ["className={cls}"],
    };
    assert.equal(hasCodeTextBinding(settings), true);
    assert.equal(hasCodeTextBinding({}), false);
    assert.equal(hasCodeTextBinding(undefined), false);
    assert.deepEqual(stripCodeTextSetting(settings), { codeProps: ["className={cls}"] });
    assert.equal(stripCodeTextSetting({ codeText: [{ expr: "a" }] }), undefined);
    assert.equal(stripCodeTextSetting(undefined), undefined);
  });

  test("isInsideRepeatingElement detects CMS lists, grids, and repeat loops", () => {
    const leaf = { id: "leaf-1", pageId: "page-1", type: "Text", content: "" };
    const repeated = {
      id: "list-1",
      pageId: "page-1",
      type: "Frame",
      settings: { repeat: { items: "products", params: ["product"] } },
      elements: [leaf],
    };
    const plain = {
      id: "box-1",
      pageId: "page-1",
      type: "Frame",
      elements: [{ id: "leaf-2", pageId: "page-1", type: "Text", content: "Hi" }],
    };
    const tree = [repeated, plain] as unknown as Parameters<typeof isInsideRepeatingElement>[0];
    assert.equal(isInsideRepeatingElement(tree, "leaf-1"), true);
    assert.equal(isInsideRepeatingElement(tree, "leaf-2"), false);
  });

  test("describeDataBinding identifies cms, appData, api, code, and plain elements", () => {
    const dynText = {
      id: "dyn-title",
      pageId: "page-1",
      type: "Text",
      content: "{item.title}",
      settings: { codeText: [{ expr: "item.title" }] },
    };
    const staticLabel = {
      id: "static-lbl",
      pageId: "page-1",
      type: "Text",
      content: "US Size",
    };
    const cmsList = {
      id: "cms-list",
      pageId: "page-1",
      type: "CMSContentList",
      settings: { contentTypeId: "ct-products" },
      elements: [dynText, staticLabel],
    };
    const appText = {
      id: "app-price",
      pageId: "page-1",
      type: "Text",
      content: "{p.price}",
      settings: { codeText: [{ expr: "p.price" }] },
    };
    const appList = {
      id: "app-list",
      pageId: "page-1",
      type: "Frame",
      settings: { repeat: { items: "products", params: ["p"] }, appTable: "products" },
      elements: [appText],
    };
    const apiText = {
      id: "api-title",
      pageId: "page-1",
      type: "Text",
      content: "{item.name}",
      settings: { codeText: [{ expr: "item.name" }] },
    };
    const apiList = {
      id: "api-list",
      pageId: "page-1",
      type: "CMSContentGrid",
      settings: { sourceType: "api", apiUrl: "https://example.com/items" },
      elements: [apiText],
    };
    const standaloneDyn = {
      id: "solo-dyn",
      pageId: "page-1",
      type: "Text",
      content: "{count}",
      settings: { codeText: [{ expr: "count" }] },
    };
    const plain = {
      id: "plain-text",
      pageId: "page-1",
      type: "Text",
      content: "Hello",
    };

    const tree = [cmsList, appList, apiList, standaloneDyn, plain] as unknown as Parameters<
      typeof describeDataBinding
    >[0];
    const [cmsNode, appNode, apiNode, soloNode, plainNode] = tree;
    assert.ok(cmsNode && appNode && apiNode && soloNode && plainNode);

    assert.deepEqual(describeDataBinding(tree, dynText as typeof plainNode), {
      isDynamicText: true,
      isInsideRepeat: true,
      sourceKind: "cms",
      sourceLabel: "CMS collection",
      friendlyText: "Title",
      repeatAncestorId: "cms-list",
      contentTypeId: "ct-products",
      appTable: undefined,
    });
    assert.deepEqual(describeDataBinding(tree, staticLabel as typeof plainNode), {
      isDynamicText: false,
      isInsideRepeat: true,
      sourceKind: "cms",
      sourceLabel: "CMS collection",
      friendlyText: undefined,
      repeatAncestorId: "cms-list",
      contentTypeId: "ct-products",
      appTable: undefined,
    });
    assert.equal(describeDataBinding(tree, appText as typeof plainNode).sourceKind, "appData");
    assert.equal(
      describeDataBinding(tree, appText as typeof plainNode).sourceLabel,
      'Table "products"',
    );
    assert.equal(describeDataBinding(tree, apiText as typeof plainNode).sourceKind, "api");
    assert.equal(describeDataBinding(tree, soloNode).sourceKind, "code");
    assert.equal(describeDataBinding(tree, soloNode).isInsideRepeat, false);
    assert.equal(describeDataBinding(tree, plainNode).sourceKind, "none");
  });
});
