import { describe, expect, test } from "bun:test";
import {
  customComps,
  sectionTemplateGroups,
} from "../apps/editor/src/features/editor/lib/customcomponents/customComponents";

describe("built-in custom component library", () => {
  test("includes ecommerce, dashboard, marketing, and account groups", () => {
    const groupIds = sectionTemplateGroups.map((g) => g.id);
    expect(groupIds).toContain("ecommerce");
    expect(groupIds).toContain("dashboard");
    expect(groupIds).toContain("marketing");
    expect(groupIds).toContain("account");
  });

  test("registers all 17 new product blocks with names and types", () => {
    const byGroup = new Map(sectionTemplateGroups.map((g) => [g.id, g.templates]));
    expect(byGroup.get("ecommerce")?.length).toBe(5);
    expect(byGroup.get("dashboard")?.length).toBe(4);
    expect(byGroup.get("marketing")?.length).toBe(5);
    expect(byGroup.get("account")?.length).toBe(3);

    for (const id of ["ecommerce", "dashboard", "marketing", "account"]) {
      for (const tpl of byGroup.get(id) ?? []) {
        expect(typeof tpl.type).toBe("string");
        expect(typeof tpl.name).toBe("string");
        expect((tpl.name ?? "").length).toBeGreaterThan(0);
      }
    }

    expect(customComps.some((c) => c.name === "Product Card")).toBe(true);
    expect(customComps.some((c) => c.name === "Cart Drawer" && c.type === "Drawer")).toBe(true);
    expect(customComps.some((c) => c.name === "Order Detail Drawer" && c.type === "Drawer")).toBe(true);
    expect(customComps.some((c) => c.name === "Pricing Table")).toBe(true);
    expect(customComps.some((c) => c.name === "User Profile Card")).toBe(true);
  });
});
