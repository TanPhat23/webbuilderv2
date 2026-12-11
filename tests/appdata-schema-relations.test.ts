import assert from "node:assert/strict";
import test from "node:test";

import type { AppSchema, AppTable } from "../apps/editor/src/features/appdata/interfaces/appdata.interface";
import {
  formatOptionLabel,
  formatRowLabel,
  incomingRelations,
  listSchemaRelations,
  suggestRelationColumnName,
  summarizeSchemaDiff,
} from "../apps/editor/src/features/appdata/lib/schema-relations";

const ACCESS = {
  read: { mode: "public" as const },
  create: { mode: "none" as const },
  update: { mode: "none" as const },
  delete: { mode: "none" as const },
};

const PRODUCTS: AppTable = {
  id: "00000000000000000000000000000001",
  name: "products",
  columns: [
    { id: "00000000000000000000000000000010", name: "title", type: "text", nullable: false },
    { id: "00000000000000000000000000000011", name: "price", type: "money", nullable: false },
  ],
  access: ACCESS,
};

const ORDER_ITEMS: AppTable = {
  id: "00000000000000000000000000000002",
  name: "order_items",
  columns: [
    {
      id: "00000000000000000000000000000020",
      name: "product_id",
      type: "relation",
      nullable: false,
      config: { target: PRODUCTS.id, onDelete: "restrict" },
    },
  ],
  access: ACCESS,
};

test("listSchemaRelations and incomingRelations resolve foreign keys", () => {
  const schema: AppSchema = { tables: [PRODUCTS, ORDER_ITEMS] };
  const edges = listSchemaRelations(schema);
  assert.equal(edges.length, 1);
  assert.equal(edges[0]?.fromTableName, "order_items");
  assert.equal(edges[0]?.toTableName, "products");
  assert.equal(edges[0]?.onDelete, "restrict");

  const incoming = incomingRelations(schema, PRODUCTS.id);
  assert.equal(incoming.length, 1);
  assert.equal(incoming[0]?.columnName, "product_id");
  assert.equal(incomingRelations(schema, ORDER_ITEMS.id).length, 0);
});

test("suggestRelationColumnName singularizes plural names and avoids collisions", () => {
  assert.equal(suggestRelationColumnName("products", []), "product_id");
  assert.equal(suggestRelationColumnName("categories", []), "category_id");
  assert.equal(suggestRelationColumnName("products", ["product_id"]), "product_2_id");
});

test("summarizeSchemaDiff counts added/removed/changed tables and columns", () => {
  const saved: AppSchema = { tables: [PRODUCTS] };
  const draft: AppSchema = {
    tables: [
      {
        ...PRODUCTS,
        columns: [
          PRODUCTS.columns[0]!,
          { id: "00000000000000000000000000000012", name: "sku", type: "text", nullable: true },
        ],
      },
      ORDER_ITEMS,
    ],
  };
  const diff = summarizeSchemaDiff(saved, draft);
  assert.equal(diff.tablesAdded, 1);
  assert.equal(diff.columnsAdded, 1);
  assert.equal(diff.columnsRemoved, 1);
  assert.equal(diff.summaryText, "+1 table · +1 column · -1 column");
});

test("formatRowLabel and formatOptionLabel extract readable labels from rows", () => {
  assert.equal(
    formatRowLabel({ id: "12345678-1234-1234-1234-1234567890ab", title: "Espresso" }, PRODUCTS),
    "Espresso",
  );
  assert.equal(
    formatOptionLabel({ id: "12345678-1234-1234-1234-1234567890ab", title: "Espresso" }, PRODUCTS),
    "Espresso (12345678…)",
  );
  assert.equal(formatRowLabel("12345678-1234-1234-1234-1234567890ab", PRODUCTS), "12345678…");
});
