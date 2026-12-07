import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCode } from '../apps/editor/src/features/editor/lib/code/parseCode';
import { compilePageRuntime } from '../apps/editor/src/features/editor/lib/code/compileRuntime';
import { filterCmsItems } from '../packages/site-runtime/src/preview/cmsFilter';
import { resolveElementBindings } from '../packages/site-runtime/src/preview/codeRuntime';

const items = [
  { slug: 'a', title: 'iPhone 18 Pro', brand: 'Apple', category: 'Điện thoại', price: '38.690.000đ' },
  { slug: 'b', title: 'Galaxy S26 Ultra', brand: 'Samsung', category: 'Điện thoại', price: '30.490.000đ' },
  { slug: 'c', title: 'AirPods 4', brand: 'Apple', category: 'Âm thanh', price: '3.990.000đ' },
];

test('where keeps items whose fields match, ignoring case and empty values', () => {
  assert.deepEqual(filterCmsItems(items, { brand: 'apple' }).map((i) => i.slug), ['a', 'c']);
  assert.deepEqual(filterCmsItems(items, { brand: 'Apple', category: 'Điện thoại' }).map((i) => i.slug), ['a']);
  assert.deepEqual(filterCmsItems(items, { brand: '', category: undefined }).map((i) => i.slug), ['a', 'b', 'c']);
  assert.deepEqual(filterCmsItems(items, { brand: ['Samsung', 'Apple'], category: 'Điện thoại' }).map((i) => i.slug), ['a', 'b']);
});

test('search matches any text field and ignores Vietnamese accents', () => {
  assert.deepEqual(filterCmsItems(items, undefined, 'galaxy').map((i) => i.slug), ['b']);
  assert.deepEqual(filterCmsItems(items, undefined, 'dien thoai').map((i) => i.slug), ['a', 'b']);
  assert.deepEqual(filterCmsItems(items, undefined, '  ').map((i) => i.slug), ['a', 'b', 'c']);
});

function compile(jsx: string, body = '') {
  const parsed = parseCode(`import { useState } from 'react';
export default function Page() {
  ${body}
  return (<div>${jsx}</div>);
}`, [], 'p', {});
  assert.ok(parsed.ok, parsed.ok ? '' : parsed.diagnostic.message);
  if (!parsed.ok) throw new Error('unreachable');
  const compiled = compilePageRuntime(parsed.runtimePreamble, parsed.elements);
  assert.ok(compiled.ok, compiled.ok ? '' : compiled.error);
  if (!compiled.ok) throw new Error('unreachable');
  return compiled.compiledJs;
}

test('code that reads item compiles to a binding computed per CMS item', () => {
  const js = compile(`<CMSContentList contentTypeId="ct">
    <div className="card">
      {item.studentDiscount && (<div>{'S-Student giảm thêm ' + item.studentDiscount}</div>)}
      <button type="button" onClick={() => setWished({ ...wished, [item.slug]: !wished[item.slug] })}>{wished[item.slug] ? 'Đã thích' : 'Thích'}</button>
      <span>{'{{title}}'}</span>
    </div>
  </CMSContentList>`, 'const [wished, setWished] = useState({});');
  assert.equal((js.match(/scoped: \(__wbScope\) =>/g) ?? []).length, 2);
  assert.equal((js.match(/const item = __wbScope\["item"\];/g) ?? []).length, 2);
});

test('a page that declares its own item keeps ordinary bindings', () => {
  const js = compile("<div>{item.name}</div>", "const [item, setItem] = useState({ name: 'x' });");
  assert.doesNotMatch(js, /__wbScope/);
});

test('item bindings run with the item data, and a failing one is skipped', () => {
  const raw = { scoped: (scope: Readonly<Record<string, unknown>>) => {
    const item = scope.item as Record<string, unknown>;
    return { visible: Boolean(item.flag), text: String(item.title) };
  } };
  assert.deepEqual(resolveElementBindings(raw, { flag: 1, title: 'T' }), { visible: true, text: 'T' });
  assert.deepEqual(resolveElementBindings(raw, { flag: 1, title: 'page' }, { item: { flag: 0, title: 'list' } }), { visible: false, text: 'list' }, 'a list record hides the page record');
  const broken = { scoped: () => { throw new Error('boom'); } };
  assert.equal(resolveElementBindings(broken, {}), undefined);
  const plain = { text: 'x' };
  assert.equal(resolveElementBindings(plain, undefined), plain);
});
