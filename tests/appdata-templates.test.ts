import assert from "node:assert/strict";
import { test } from "node:test";
import { shopTemplate, TEMPLATES } from "../apps/editor/src/features/appdata/lib/templates";
import { setAccess, usesRoles, validateSchema } from "../apps/editor/src/features/appdata/lib/schema-editing";

test("the shop template is a valid schema with the tables a shop needs", () => {
  const schema = shopTemplate();
  assert.deepEqual(validateSchema(schema), []);
  assert.deepEqual(schema.tables.map((t) => t.name), ["categories", "products", "orders", "order_items"]);
});

test("every id is unique and every relation points at a table of the template", () => {
  const schema = shopTemplate();
  const ids = [...schema.tables.map((t) => t.id), ...schema.tables.flatMap((t) => t.columns.map((c) => c.id))];
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, /^[a-f0-9]{32}$/);
  const tableIds = new Set(schema.tables.map((t) => t.id));
  const links = schema.tables.flatMap((t) => t.columns.filter((c) => c.type === "relation"));
  assert.equal(links.length, 3);
  for (const link of links) assert.ok(tableIds.has(link.config?.target ?? ""), link.name);
});

test("two uses of the template never share ids", () => {
  const a = shopTemplate();
  const b = shopTemplate();
  assert.notEqual(a.tables[0]?.id, b.tables[0]?.id);
});

test("money columns use the chosen currency, and a bad code falls back to USD", () => {
  const money = (s: ReturnType<typeof shopTemplate>) =>
    s.tables.flatMap((t) => t.columns).filter((c) => c.type === "money").map((c) => c.config?.currency);
  assert.ok(money(shopTemplate({ currency: "VND" })).every((c) => c === "VND"));
  assert.ok(money(shopTemplate({ currency: "dong" })).every((c) => c === "USD"));
  assert.ok(money(shopTemplate()).length >= 4);
});

test("the catalogue is public to read and staff-only to change", () => {
  for (const name of ["categories", "products"]) {
    const t = shopTemplate().tables.find((x) => x.name === name)!;
    assert.equal(t.access.read.mode, "public");
    for (const op of ["create", "update", "delete"] as const) {
      assert.deepEqual(t.access[op], { mode: "roles", roles: ["admin"] }, `${name}.${op}`);
    }
  }
});

test("customers see their own orders, staff see all, nobody deletes, and only signed-in users order", () => {
  const orders = shopTemplate().tables.find((t) => t.name === "orders")!;
  assert.deepEqual(orders.access.read, { mode: "owner_or_roles", roles: ["admin"] });
  assert.deepEqual(orders.access.create, { mode: "authenticated" });
  assert.deepEqual(orders.access.update, { mode: "roles", roles: ["admin"] });
  assert.deepEqual(orders.access.delete, { mode: "none" });
  const items = shopTemplate().tables.find((t) => t.name === "order_items")!;
  assert.equal(items.access.update.mode, "none", "order lines are history and are not edited");
});

test("the template does not share access objects between uses", () => {
  const a = shopTemplate();
  a.tables[0]!.access.read.mode = "none";
  assert.equal(shopTemplate().tables[0]!.access.read.mode, "public");
});

test("order lines keep the name and price at purchase time", () => {
  const items = shopTemplate().tables.find((t) => t.name === "order_items")!;
  const names = items.columns.map((c) => c.name);
  assert.ok(names.includes("product_name") && names.includes("unit_price"));
  const product = items.columns.find((c) => c.name === "product_id")!;
  assert.equal(product.config?.onDelete, "set_null", "deleting a product must not delete past orders");
  assert.equal(items.columns.find((c) => c.name === "order_id")?.config?.onDelete, "cascade");
});

test("the template says what it leaves out", () => {
  const info = TEMPLATES.find((t) => t.id === "shop")!;
  assert.match(info.notIncluded, /Payments/i);
  assert.match(info.notIncluded, /prices/i);
});

test("a role mode without roles is a problem, and role modes keep their list", () => {
  const schema = shopTemplate();
  const id = schema.tables[2]!.id;
  const empty = setAccess(schema, id, "read", "owner_or_roles", []);
  assert.match(validateSchema(empty).join("\n"), /at least one role/);
  const fine = setAccess(schema, id, "read", "owner_or_roles", ["staff"]);
  assert.deepEqual(validateSchema(fine), []);
  assert.deepEqual(fine.tables[2]!.access.read, { mode: "owner_or_roles", roles: ["staff"] });
  assert.equal(usesRoles("roles") && usesRoles("owner_or_roles"), true);
  assert.equal(usesRoles("owner") || usesRoles("public") || usesRoles(undefined), false);
});
