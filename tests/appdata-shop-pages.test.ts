import assert from "node:assert/strict";
import { test } from "node:test";
import { shopPages, SHOP_PAGE_NOTES } from "../apps/editor/src/features/appdata/lib/shop-pages";
import { shopTemplate } from "../apps/editor/src/features/appdata/lib/templates";
import { parseCode } from "../apps/editor/src/features/editor/lib/code/parseCode";
import { compilePageRuntime } from "../apps/editor/src/features/editor/lib/code/compileRuntime";

const page = shopPages({ currency: "VND" })[0]!;

test("the storefront reads as page code and compiles to the runtime", () => {
  const parsed = parseCode(page.source, [], "p", {});
  assert.ok(parsed.ok, parsed.ok ? "" : `${parsed.diagnostic.message}`);
  if (!parsed.ok) return;
  const repeats: string[] = [];
  const types: string[] = [];
  const walk = (els: ReadonlyArray<{ type: string; settings?: unknown; elements?: unknown }>): void => {
    for (const e of els) {
      types.push(e.type);
      const repeat = (e.settings as { repeat?: { items?: string } } | undefined)?.repeat;
      if (repeat?.items) repeats.push(repeat.items);
      walk((e.elements ?? []) as typeof els);
    }
  };
  walk(parsed.elements as never);
  assert.deepEqual(repeats.sort(), ["cart", "products.rows"], "the catalogue and the cart are lists");
  assert.equal(types.filter((t) => t === "Input").length, 3, "search, name and email");
  assert.ok(types.includes("Textarea"), "shipping address");
  const compiled = compilePageRuntime(parsed.runtimePreamble, parsed.elements);
  assert.ok(compiled.ok, compiled.ok ? "" : compiled.error);
});

/** Pulls `useTable('x'` and the object keys written to `x.insert({...})` out of the source. */
function tablesRead(source: string): string[] {
  return [...source.matchAll(/useTable\('([a-z_]+)'/g)].map((m) => m[1]!);
}
function insertKeys(source: string, handle: string): string[] {
  const m = source.match(new RegExp(`${handle}\\.insert\\(\\{([^}]*)\\}`));
  return m ? [...m[1]!.matchAll(/([a-z_]+):/g)].map((k) => k[1]!) : [];
}

test("every table and column the storefront touches exists in the shop template", () => {
  const schema = shopTemplate({ currency: "VND" });
  const columns = (table: string) => new Set(schema.tables.find((t) => t.name === table)?.columns.map((c) => c.name));
  for (const table of tablesRead(page.source)) assert.ok(schema.tables.some((t) => t.name === table), `table ${table}`);
  for (const [handle, table] of [["orders", "orders"], ["lines", "order_items"]] as const) {
    const keys = insertKeys(page.source, handle);
    assert.ok(keys.length > 0, `${handle} insert is written`);
    for (const key of keys) assert.ok(columns(table).has(key), `${table}.${key}`);
  }
  for (const name of ["name", "price", "image", "stock"]) assert.ok(columns("products").has(name), `products.${name}`);
});

test("the storefront never writes what the server owns, and it uses the template's currency", () => {
  for (const owned of ["id:", "owner_id:", "created_at:", "updated_at:", "status:"]) {
    for (const handle of ["orders", "lines"]) assert.ok(!insertKeys(page.source, handle).includes(owned.slice(0, -1)), `${handle} ${owned}`);
  }
  assert.match(page.source, /currency: 'VND'/);
  assert.ok(SHOP_PAGE_NOTES.some((n) => /payment/i.test(n)) && SHOP_PAGE_NOTES.some((n) => /server does not check/i.test(n)));
});

test("an invalid currency falls back to USD instead of reaching the source", () => {
  assert.match(shopPages({ currency: "vnd'); alert(1" })[0]!.source, /currency: 'USD'/);
});
