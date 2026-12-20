import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  customComps,
  sectionTemplateGroups,
} from "../apps/editor/src/features/editor/lib/customcomponents/customComponents";

describe("built-in custom component library", () => {
  test("includes ecommerce, dashboard, marketing, and account groups", () => {
    const groupIds = sectionTemplateGroups.map((g) => g.id);
    assert.ok(groupIds.includes("ecommerce"));
    assert.ok(groupIds.includes("dashboard"));
    assert.ok(groupIds.includes("marketing"));
    assert.ok(groupIds.includes("account"));
  });

  test("registers all 17 new product blocks with names and types", () => {
    const byGroup = new Map(sectionTemplateGroups.map((g) => [g.id, g.templates]));
    assert.equal(byGroup.get("ecommerce")?.length, 5);
    assert.equal(byGroup.get("dashboard")?.length, 4);
    assert.equal(byGroup.get("marketing")?.length, 5);
    assert.equal(byGroup.get("account")?.length, 3);

    for (const id of ["ecommerce", "dashboard", "marketing", "account"]) {
      for (const tpl of byGroup.get(id) ?? []) {
        assert.equal(typeof tpl.type, "string");
        assert.equal(typeof tpl.name, "string");
        assert.ok((tpl.name ?? "").length > 0);
      }
    }

    assert.equal(customComps.some((c) => c.name === "Product Card"), true);
    assert.equal(customComps.some((c) => c.name === "Cart Drawer" && c.type === "Drawer"), true);
    assert.equal(customComps.some((c) => c.name === "Order Detail Drawer" && c.type === "Drawer"), true);
    assert.equal(customComps.some((c) => c.name === "Pricing Table"), true);
    assert.equal(customComps.some((c) => c.name === "User Profile Card"), true);
  });
});
