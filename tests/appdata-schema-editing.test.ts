import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addColumn,
  addIndex,
  addTable,
  defaultColumn,
  hasSingleColumnIndex,
  isValidName,
  nameProblem,
  newId,
  removeColumn,
  removeIndex,
  removeTable,
  setAccess,
  toggleSingleColumnIndex,
  toName,
  updateColumn,
  updateIndex,
  validateSchema,
} from "../apps/editor/src/features/appdata/lib/schema-editing";
import type { AppSchema } from "../apps/editor/src/features/appdata/interfaces/appdata.interface";

const empty: AppSchema = { tables: [] };

test("ids are 32 lowercase hex characters and do not repeat", () => {
  const ids = new Set(Array.from({ length: 200 }, newId));
  assert.equal(ids.size, 200);
  for (const id of ids) assert.match(id, /^[a-f0-9]{32}$/);
});

test("labels become valid names", () => {
  assert.equal(toName("Product Name!"), "product_name");
  assert.equal(toName("  Café  Crème "), "cafe_creme");
  assert.equal(toName("2024 prices"), "t_2024_prices");
  assert.equal(toName("!!!"), "item");
  assert.ok(toName("x".repeat(100)).length <= 41);
  assert.equal(toName("日本語"), "item");
  for (const label of ["Order", "select", "Price (USD)", "日本語", "a-b-c", "user", "9", "_x_"]) {
    // A reserved word keeps its shape; the designer reports it, so only the shape is checked.
    assert.match(toName(label), /^[a-z][a-z0-9_]{0,40}$/, label);
  }
});

test("names follow the server's rules", () => {
  assert.equal(isValidName("products"), true);
  assert.equal(isValidName("Products"), false);
  assert.equal(isValidName("1st"), false);
  assert.equal(isValidName("select"), false);
  assert.equal(isValidName("pg_thing"), false);
  assert.equal(isValidName("a".repeat(42)), false);
  assert.equal(isValidName("ctid"), false);
  assert.equal(isValidName("current_timestamp"), false);
});

test("name problems explain themselves", () => {
  assert.match(nameProblem("", [], "table") ?? "", /name/);
  assert.match(nameProblem("Bad Name", [], "column") ?? "", /lowercase/);
  assert.match(nameProblem("select", [], "table") ?? "", /reserved/);
  assert.match(nameProblem("id", [], "column") ?? "", /every table/);
  assert.equal(nameProblem("id", [], "table"), undefined);
  assert.match(nameProblem("sku", ["sku"], "column") ?? "", /already/);
  assert.equal(nameProblem("sku", ["other"], "column"), undefined);
});

test("a new table starts closed to everyone", () => {
  const { schema, table } = addTable(empty, "products", "Products");
  assert.equal(schema.tables.length, 1);
  assert.equal(table.label, "Products");
  for (const op of ["read", "create", "update", "delete"] as const) {
    assert.equal(table.access[op].mode, "none");
  }
});

test("edits never mutate their input", () => {
  const { schema, table } = addTable(empty, "products");
  const frozen = structuredClone(schema);
  const col = defaultColumn("text", "title");
  const withCol = addColumn(schema, table.id, col);
  updateColumn(withCol, table.id, col.id, { name: "heading" });
  removeColumn(withCol, table.id, col.id);
  setAccess(withCol, table.id, "read", "public");
  assert.deepEqual(schema, frozen);
  assert.equal(withCol.tables[0]?.columns.length, 1);
});

test("columns get type-appropriate defaults", () => {
  assert.equal(defaultColumn("text", "a").config?.maxLength, 255);
  assert.deepEqual(defaultColumn("decimal", "a").config, { precision: 12, scale: 2 });
  assert.equal(defaultColumn("money", "a").config?.currency, "USD");
  assert.deepEqual(defaultColumn("enum", "a").config?.enumValues, ["option_1"]);
  assert.equal(defaultColumn("relation", "a").config?.onDelete, "set_null");
  assert.equal(defaultColumn("bool", "a").config, undefined);
  assert.equal(defaultColumn("int", "a").nullable, true);
});

test("removing a column also removes the indexes that used it", () => {
  let { schema, table } = addTable(empty, "products");
  const a = defaultColumn("int", "a");
  const b = defaultColumn("int", "b");
  schema = addColumn(addColumn(schema, table.id, a), table.id, b);
  schema = {
    tables: [{ ...schema.tables[0]!, indexes: [{ id: newId(), columns: [a.id, b.id] }, { id: newId(), columns: [b.id] }] }],
  };
  const after = removeColumn(schema, table.id, a.id);
  assert.deepEqual(after.tables[0]?.indexes?.map((i) => i.columns), [[b.id]]);
});

test("removing a table removes relations that pointed at it", () => {
  let { schema, table: categories } = addTable(empty, "categories");
  const products = addTable(schema, "products");
  schema = products.schema;
  const link = { ...defaultColumn("relation", "category"), config: { target: categories.id, onDelete: "set_null" as const } };
  schema = addColumn(schema, products.table.id, link);
  schema = addColumn(schema, products.table.id, defaultColumn("text", "title"));
  const after = removeTable(schema, categories.id);
  assert.deepEqual(after.tables.map((t) => t.name), ["products"]);
  assert.deepEqual(after.tables[0]?.columns.map((c) => c.name), ["title"]);
  assert.deepEqual(validateSchema(after), []);
});

test("access can be set per operation, with roles only for the roles mode", () => {
  const { schema, table } = addTable(empty, "orders");
  let s = setAccess(schema, table.id, "read", "owner");
  s = setAccess(s, table.id, "update", "roles", ["admin", "editor"]);
  s = setAccess(s, table.id, "create", "authenticated", ["ignored"]);
  const a = s.tables[0]!.access;
  assert.deepEqual(a.read, { mode: "owner" });
  assert.deepEqual(a.update, { mode: "roles", roles: ["admin", "editor"] });
  assert.deepEqual(a.create, { mode: "authenticated" });
  assert.deepEqual(a.delete, { mode: "none" });
});

test("validation finds what the server would reject", () => {
  let { schema, table } = addTable(empty, "products");
  assert.deepEqual(validateSchema(schema), []);
  schema = addColumn(schema, table.id, defaultColumn("text", "Bad Name"));
  schema = addColumn(schema, table.id, defaultColumn("text", "id"));
  schema = addColumn(schema, table.id, defaultColumn("text", "dup"));
  schema = addColumn(schema, table.id, defaultColumn("text", "dup"));
  schema = addColumn(schema, table.id, defaultColumn("relation", "orphan"));
  schema = addColumn(schema, table.id, { ...defaultColumn("enum", "state"), config: { enumValues: [] } });
  schema = addColumn(schema, table.id, { ...defaultColumn("money", "price"), config: { currency: "dollars" } });
  const problems = validateSchema(schema).join("\n");
  for (const fragment of ["lowercase", "every table", "already", "points to", "at least one option", "currency"]) {
    assert.match(problems, new RegExp(fragment), fragment);
  }
  const twin = addTable(schema, "products").schema;
  assert.match(validateSchema(twin).join("\n"), /already a table/);
});

test("indexes can be toggled per column, composed, marked unique, and removed", () => {
  let { schema, table } = addTable(empty, "variants");
  const prod = defaultColumn("text", "product_id");
  const size = defaultColumn("text", "size");
  schema = addColumn(addColumn(schema, table.id, prod), table.id, size);

  assert.equal(hasSingleColumnIndex(schema.tables[0]!, prod.id), false);
  schema = toggleSingleColumnIndex(schema, table.id, prod.id, true);
  assert.equal(hasSingleColumnIndex(schema.tables[0]!, prod.id), true);

  schema = addIndex(schema, table.id, [prod.id, size.id, prod.id], true);
  const composite = schema.tables[0]!.indexes![1]!;
  assert.deepEqual(composite.columns, [prod.id, size.id]);
  assert.equal(composite.unique, true);

  schema = updateIndex(schema, table.id, composite.id, { unique: false });
  assert.equal(schema.tables[0]!.indexes![1]!.unique, false);

  // Toggling off the single-column index keeps the composite index intact.
  schema = toggleSingleColumnIndex(schema, table.id, prod.id, false);
  assert.equal(hasSingleColumnIndex(schema.tables[0]!, prod.id), false);
  assert.equal(schema.tables[0]!.indexes!.length, 1);

  schema = removeIndex(schema, table.id, composite.id);
  assert.equal(schema.tables[0]!.indexes!.length, 0);
  assert.deepEqual(validateSchema(schema), []);
});
