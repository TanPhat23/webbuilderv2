import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  coerceRecord,
  collectionDeclarations,
  collectionTypeName,
  readCollectionSchema,
  type CollectionSchema,
} from '../packages/site-runtime/src/preview/collectionSchema';
import { filterCmsItems } from '../packages/site-runtime/src/preview/cmsFilter';
import { parseCode } from '../apps/editor/src/features/editor/lib/code/parseCode';
import { collectionTypesLib, unknownFieldWarnings } from '../apps/editor/src/features/editor/lib/code/collectionTypes';

const PRODUCTS: CollectionSchema = {
  id: 'ct-1',
  slug: 'san-pham',
  name: 'Sản phẩm',
  fields: [
    { name: 'price', type: 'number', required: true },
    { name: 'inStock', type: 'boolean', required: false },
    { name: 'tags', type: 'multiselect', required: false },
    { name: 'brand', type: 'text', required: false },
    { name: 'oldPrice', type: 'number', required: false },
    { name: 'screen-size', type: 'text', required: false },
  ],
};

test('stored text becomes the field type', () => {
  const raw = { id: '1', title: 'X', price: ' 24990000 ', inStock: 'true', tags: '["5G","Pro"]', brand: '42', oldPrice: '', note: '7' };
  assert.deepEqual(coerceRecord(raw, PRODUCTS), { ...raw, price: 24990000, inStock: true, tags: ['5G', 'Pro'], oldPrice: null });
  assert.deepEqual(coerceRecord({ price: '24.990.000đ', inStock: 'maybe', tags: 'a, b' }, PRODUCTS), { price: '24.990.000đ', inStock: 'maybe', tags: ['a', 'b'] });
  assert.equal(coerceRecord(raw, null), raw, 'no schema, no change');
  const typed = { price: 5 };
  assert.equal(coerceRecord(typed, PRODUCTS), typed, 'an item already typed is returned as is');
});

test('filters match typed values', () => {
  const items = [coerceRecord({ id: 'a', price: '10', inStock: 'true', tags: '["5G"]' }, PRODUCTS), coerceRecord({ id: 'b', price: '20', inStock: 'false', tags: '[]' }, PRODUCTS)];
  assert.deepEqual(filterCmsItems(items, { price: '10' }).map((i) => i.id), ['a']);
  assert.deepEqual(filterCmsItems(items, { price: 20 }).map((i) => i.id), ['b']);
  assert.deepEqual(filterCmsItems(items, { inStock: 'true' }).map((i) => i.id), ['a']);
  assert.deepEqual(filterCmsItems(items, { inStock: false }).map((i) => i.id), ['b']);
  assert.deepEqual(filterCmsItems(items, { tags: '5g' }).map((i) => i.id), ['a']);
});

test('a schema from the API is read defensively', () => {
  assert.equal(readCollectionSchema({ error: 'nope' }), null);
  assert.deepEqual(readCollectionSchema({ id: 'x', fields: [{ name: 'a', type: 'number' }, { name: 1 }] }), {
    id: 'x', slug: '', name: '', fields: [{ name: 'a', type: 'number', required: false }],
  });
});

test('page code gets an item type per collection, by id and slug', () => {
  assert.equal(collectionTypeName(PRODUCTS), 'SanPham');
  assert.equal(collectionTypeName({ ...PRODUCTS, slug: '', name: 'Điện thoại 2026' }), 'DienThoai2026');
  const decl = collectionDeclarations([PRODUCTS, { ...PRODUCTS, id: 'ct-2', slug: 'san_pham' }]);
  assert.match(decl, /interface SanPham \{[^}]*price: number \| null;[^}]*inStock\?: boolean;[^}]*tags\?: string\[\];[^}]*"screen-size"\?: string;/s);
  assert.match(decl, /interface SanPham_ \{/, 'names stay unique');
  assert.match(decl, /"ct-1": SanPham;\n  "san-pham": SanPham;/);
  const lib = collectionTypesLib([PRODUCTS]);
  assert.match(lib, /declare function __wbUseCollection<K extends keyof WebbuilderCollections>/);
  assert.match(lib, /declare module "@\/cms"/);
});

function parsed(code: string) {
  const r = parseCode(code, [], 'p', {});
  assert.ok(r.ok, r.ok ? '' : r.diagnostic.message);
  if (!r.ok) throw new Error('unreachable');
  return r.elements;
}

test('set_code names fields a collection does not have', () => {
  const elements = parsed(`import { useState } from 'react';
export default function Page() {
  const products = useCollection('san-pham', { limit: 4 });
  const [tags] = useState(['a']);
  return (<div className="grid">
    {products.map((p) => (
      <a href={'/san-pham/' + p.slug} className={p.inStock ? 'ok' : 'off'}>
        <span>{p.title}</span>
        <span>{p.pricee}</span>
        {p.badge && (<span>{p.badge}</span>)}
        {tags.map((p) => (<span>{p.length}</span>))}
      </a>
    ))}
  </div>);
}`);
  const warnings = unknownFieldWarnings(elements, [PRODUCTS]);
  assert.equal(warnings.length, 2, warnings.join('\n'));
  assert.match(warnings[0]!, /^p\.pricee: the collection "san-pham" has no field "pricee"; its fields are price, inStock/);
  assert.match(warnings[1]!, /^p\.badge:/);
  assert.deepEqual(unknownFieldWarnings(elements, []), [], 'unknown collections are not checked');
});
