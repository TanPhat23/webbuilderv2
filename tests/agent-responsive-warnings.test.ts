import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { collectResponsiveWarnings } from "../apps/editor/src/features/agent/responsiveWarnings";

function makeEl(overrides: Partial<EditorElement> & { elements?: EditorElement[] }): EditorElement {
  return {
    id: "el-1",
    type: "Frame",
    name: "Section",
    tailwindStyles: "",
    ...overrides,
  } as EditorElement;
}

describe("collectResponsiveWarnings", () => {
  it("flags bare multi-column grids without a mobile base", () => {
    const warnings = collectResponsiveWarnings([
      makeEl({ name: "Products Grid", tailwindStyles: "grid grid-cols-4 gap-6" }),
    ]);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0] ?? "", /grid-cols-4/);
    assert.match(warnings[0] ?? "", /grid-cols-1/);
  });

  it("allows responsive grids with mobile base and breakpoint overrides", () => {
    const warnings = collectResponsiveWarnings([
      makeEl({ name: "Products Grid", tailwindStyles: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6" }),
    ]);
    assert.equal(warnings.length, 0);
  });

  it("flags fixed wide pixel widths that overflow 375px phones", () => {
    const warnings = collectResponsiveWarnings([
      makeEl({ name: "Hero Container", tailwindStyles: "mx-auto w-[1200px] px-4" }),
      makeEl({ id: "el-2", name: "Sidebar", tailwindStyles: "min-w-[500px]" }),
    ]);
    assert.equal(warnings.length, 2);
    assert.match(warnings[0] ?? "", /w-\[1200px\]/);
    assert.match(warnings[1] ?? "", /min-w-\[500px\]/);
  });

  it("allows fluid max-w-* or breakpoint-prefixed widths", () => {
    const warnings = collectResponsiveWarnings([
      makeEl({ name: "Hero Container", tailwindStyles: "w-full max-w-[1200px] mx-auto px-4" }),
      makeEl({ id: "el-2", name: "Desktop Panel", tailwindStyles: "w-full lg:w-[480px]" }),
      makeEl({ id: "el-3", name: "Card", tailwindStyles: "w-[500px] max-w-full" }),
      makeEl({ id: "el-4", name: "Badge", tailwindStyles: "w-[120px]" }),
    ]);
    assert.equal(warnings.length, 0);
  });
});
