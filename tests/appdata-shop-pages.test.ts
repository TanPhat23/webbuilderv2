import assert from "node:assert/strict";
import { test } from "node:test";
import { shopPages, SHOP_PAGE_NOTES } from "../apps/editor/src/features/appdata/lib/shop-pages";
import { shopTemplate } from "../apps/editor/src/features/appdata/lib/templates";
import { parseCode } from "../apps/editor/src/features/editor/lib/code/parseCode";
import { compilePageRuntime } from "../apps/editor/src/features/editor/lib/code/compileRuntime";

const pages = shopPages({ currency: "VND" });
const storefront = pages.find((p) => p.id === "shop")!;
const detail = pages.find((p) => p.id === "product")!;

test("the storefront reads as page code and compiles to the runtime", () => {
  const parsed = parseCode(storefront.source, [], "p", {});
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
  if (compiled.ok) {
    assert.ok(compiled.compiledJs.includes('__require("@/data").useAction'));
    assert.ok(compiled.compiledJs.includes('__require("@/route").useRoute'));
  }
});

test("the product detail page reads route.params.slug, compiles, and uses place-order", () => {
  assert.equal(detail.suggestedPath, "/products/[slug]");
  const parsed = parseCode(detail.source, [], "p", {});
  assert.ok(parsed.ok, parsed.ok ? "" : `${parsed.diagnostic.message}`);
  if (!parsed.ok) return;
  const compiled = compilePageRuntime(parsed.runtimePreamble, parsed.elements);
  assert.ok(compiled.ok, compiled.ok ? "" : compiled.error);
  if (compiled.ok) {
    assert.ok(compiled.compiledJs.includes('__require("@/route").useRoute'));
    assert.ok(compiled.compiledJs.includes('__require("@/data").useAction'));
  }
  assert.match(detail.source, /route\.params\.slug/);
  assert.match(detail.source, /useAction\('place-order'\)/);
});

/** Pulls `useTable('x'` out of the source. */
function tablesRead(source: string): string[] {
  return [...source.matchAll(/useTable\('([a-z_]+)'/g)].map((m) => m[1]!);
}

test("every table and column the shop pages touch exists in the shop template", () => {
  const schema = shopTemplate({ currency: "VND" });
  const columns = (table: string) => new Set(schema.tables.find((t) => t.name === table)?.columns.map((c) => c.name));
  for (const page of pages) {
    for (const table of tablesRead(page.source)) {
      assert.ok(schema.tables.some((t) => t.name === table), `${page.id}: table ${table}`);
    }
  }
  for (const name of ["name", "slug", "price", "image", "stock", "description"]) {
    assert.ok(columns("products").has(name), `products.${name}`);
  }
});

test("the shop pages submit via place-order without client totals, and use the template's currency", () => {
  for (const page of pages) {
    assert.match(page.source, /useAction\('place-order'\)/);
    assert.doesNotMatch(page.source, /orders\.insert\(/);
    assert.match(page.source, /currency: 'VND'/);
  }
  assert.ok(SHOP_PAGE_NOTES.some((n) => /payOS/i.test(n)));
});

test("an invalid currency falls back to USD instead of reaching the source", () => {
  assert.match(shopPages({ currency: "vnd'); alert(1" })[0]!.source, /currency: 'USD'/);
});
