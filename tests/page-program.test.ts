import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parseCode } from '../apps/editor/src/features/editor/lib/code/parseCode';
import { compilePageRuntime } from '../apps/editor/src/features/editor/lib/code/compileRuntime';
import { resolveElementBindings, type RuntimeElementBindings } from '../packages/site-runtime/src/preview/codeRuntime';
import { createRuntimeRequire, runtimeCn } from '../packages/site-runtime/src/preview/codeRuntimeModules';
import { CollectionCacheProvider } from '../packages/site-runtime/src/preview/collectionCache';
import { collectionQueryKey, normalizeCollectionQuery, type CollectionQuery } from '../packages/site-runtime/src/preview/collectionQuery';
import { CodeBindingsProvider, useElementCodeBindings } from '../packages/site-runtime/src/preview/CodeBindingsContext';
import { evaluatePageProgram } from '../packages/site-runtime/src/program/pageProgram';
import { prefetchCollections } from '../packages/site-runtime/src/preview/prefetchCollections';
import type { PageProgram } from '../packages/site-runtime/src/program/types';
import type { EditorElement } from '../packages/site-runtime/src/types/global.type';
import PreviewElementLoader from '../packages/site-runtime/src/preview/PreviewElementLoader';
import { toElementBindings } from '../packages/site-runtime/src/preview/elementBindings';
import { scopeForItem } from '../packages/site-runtime/src/preview/cmsItemScope';

type Node = EditorElement & { elements?: Node[]; settings?: Record<string, unknown> };

function compile(code: string) {
  const parsed = parseCode(code, [], 'p', {});
  assert.ok(parsed.ok, parsed.ok ? '' : parsed.diagnostic.message);
  if (!parsed.ok) throw new Error('unreachable');
  const compiled = compilePageRuntime(parsed.runtimePreamble, parsed.elements);
  assert.ok(compiled.ok, compiled.ok ? '' : compiled.error);
  if (!compiled.ok) throw new Error('unreachable');
  assert.ok(compiled.program, 'a page with bindings has a program');
  return { elements: parsed.elements as Node[], compiledJs: compiled.compiledJs, program: compiled.program! };
}

function all(nodes: readonly Node[]): Node[] {
  return nodes.flatMap((node) => [node, ...all(node.elements ?? [])]);
}

const PHONES = [
  { id: '1', slug: 'iphone-17', title: 'iPhone 17', brand: 'Apple', price: 24990000, oldPrice: 27990000, badge: 'Mới' },
  { id: '2', slug: 'galaxy-s26', title: 'Galaxy S26', brand: 'Samsung', price: 21990000, oldPrice: 0 },
];

const HOME = `import { useState, useMemo } from 'react';
const BRANDS = ['Tất cả', 'Apple', 'Samsung'];
function percentOff(price: number, oldPrice?: number) {
  if (!oldPrice || oldPrice <= price) return 0;
  return Math.round((1 - price / oldPrice) * 100);
}
const formatPrice = (n: number) => n.toLocaleString('vi-VN') + 'đ';
export default function Page() {
  const [brands] = useState(BRANDS);
  const [activeBrand, setActiveBrand] = useState('Tất cả');
  const [q, setQ] = useState('');
  const [fav, setFav] = useState<Record<string, boolean>>({});
  const phones = useCollection('products', { where: { brand: activeBrand === 'Tất cả' ? undefined : activeBrand }, search: q, limit: 12 });
  const count = useMemo(() => phones.length, [phones]);
  const toggleFav = (slug: string) => setFav({ ...fav, [slug]: !fav[slug] });
  return (
    <div className="page">
      <h2>{\`\${count} điện thoại\`}</h2>
      <div className="chips">
        {brands.map((b) => (
          <button type="button" onClick={() => setActiveBrand(b)} className={cn('chip', activeBrand === b ? 'bg-primary text-primary-foreground' : 'bg-muted')}>{b}</button>
        ))}
      </div>
      <div className="grid">
        {phones.map((p, i) => (
          <a href={'/san-pham/' + p.slug} className="card">
            <span>{i + 1}</span>
            <span>{p.title?.toUpperCase()}</span>
            <span>{formatPrice(p.price)}</span>
            {percentOff(p.price, p.oldPrice) > 0 && (<span className="off">{'-' + percentOff(p.price, p.oldPrice) + '%'}</span>)}
            <button type="button" onClick={() => toggleFav(p.slug)} className={fav[p.slug] ? 'text-red-500' : 'text-muted-foreground'}>{fav[p.slug] ? 'Đã thích' : 'Thích'}</button>
          </a>
        ))}
      </div>
    </div>
  );
}`;

/** Runs the compiled page code in a server render, with the cache holding `seed`, and returns its bindings. */
function liveBindings(compiledJs: string, seed: Record<string, readonly Record<string, unknown>[]>): Record<string, RuntimeElementBindings> {
  const hook = new Function('__require', '__cn', compiledJs)(createRuntimeRequire({}), runtimeCn) as () => Record<string, RuntimeElementBindings>;
  let out: Record<string, RuntimeElementBindings> = {};
  const Runner = () => { out = hook(); return null; };
  renderToStaticMarkup(createElement(CollectionCacheProvider, { seed }, createElement(Runner)));
  return out;
}

const withoutFunctions = (b: RuntimeElementBindings | undefined) =>
  b && JSON.parse(JSON.stringify(b, (_k, v: unknown) => (typeof v === 'function' ? undefined : v)));

const phonesQuery = normalizeCollectionQuery('products', { search: '', limit: 12 })!;

test('the program computes the same first frame as the page code', () => {
  const { elements, compiledJs, program } = compile(HOME);
  const seed = { [collectionQueryKey(phonesQuery)]: PHONES };
  const live = liveBindings(compiledJs, seed);
  const fromProgram = evaluatePageProgram(program, { collection: (q) => seed[collectionQueryKey(q)] ?? [] });
  const ids = Object.keys(live);
  assert.ok(ids.length >= 8);
  const lists = all(elements).filter((n) => n.settings?.repeat);
  const scopeFor = (id: string): Record<string, unknown>[] => {
    const inBrands = all([lists[0]!]).some((n) => n.id === id && n !== lists[0]);
    const inPhones = all([lists[1]!]).some((n) => n.id === id && n !== lists[1]);
    if (inBrands) return ['Tất cả', 'Apple'].map((b, i) => ({ b, i }));
    if (inPhones) return PHONES.map((p, i) => ({ p, i }));
    return [{}];
  };
  for (const id of ids) {
    assert.ok(fromProgram[id], `the program computes element ${id}`);
    for (const scope of scopeFor(id)) {
      assert.deepEqual(
        withoutFunctions(resolveElementBindings(fromProgram[id], {}, scope)),
        withoutFunctions(resolveElementBindings(live[id], {}, scope)),
        `element ${id} with ${JSON.stringify(scope)}`,
      );
    }
  }
  const heading = all(elements).find((n) => n.type === 'Heading')!;
  assert.equal(resolveElementBindings(fromProgram[heading.id], {})?.text, '2 điện thoại');
  const phonesList = lists[1]!;
  assert.deepEqual(fromProgram[phonesList.id]?.props?.items, PHONES);
});

test('event handlers are left to the page code', () => {
  const { program } = compile(HOME);
  const bindings = evaluatePageProgram(program, { collection: () => PHONES });
  for (const entry of Object.values(bindings)) {
    const resolved = resolveElementBindings(entry, {}, { b: 'Apple', p: PHONES[0], i: 0 });
    for (const value of Object.values(resolved?.props ?? {})) assert.notEqual(typeof value, 'function');
  }
});

function single(body: string, jsx: string, preface = ''): { value: (scope?: Record<string, unknown>) => RuntimeElementBindings | undefined; program: PageProgram } {
  const { elements, program } = compile(`${preface}
export default function Page() {
  ${body}
  return (<div className="wrap">${jsx}</div>);
}`);
  const target = all(elements).find((n) => n.settings?.codeText || n.settings?.codeProps || n.settings?.codeVisible)!;
  const bindings = evaluatePageProgram(program, { collection: () => [] });
  return { value: (scope) => resolveElementBindings(bindings[target.id], {}, scope ?? {}), program };
}

test('code that escapes to the host fails closed', () => {
  for (const expr of [
    "''.constructor.constructor('return process')()",
    "[].map.constructor('return this')()",
    "({}).__proto__",
    "Object.keys.call",
    "items.constructor",
  ]) {
    const { value } = single('const items = [1];', `<span>{String(${expr})}</span>`);
    const text = value()?.text;
    assert.ok(text === undefined || text === 'undefined', `${expr} gave ${text}`);
  }
});

test('runaway work and huge values stop the binding, not the page', () => {
  const recursion = single('function f(n: number): number { return f(n + 1); }', '<span>{f(0)}</span>');
  assert.equal(recursion.value(), undefined);
  const doubling = single(
    "const a = 'xxxxxxxxxx'; const b = a + a + a + a + a + a + a + a + a + a; const c = b + b + b + b + b + b + b + b + b + b; const d = c + c + c + c + c + c + c + c + c + c; const e = d + d + d + d + d + d + d + d + d + d; const f = e + e;",
    '<span>{f.length}</span>',
  );
  assert.equal(doubling.value(), undefined);
  const padded = single('', "<span>{'x'.padStart(1e9)}</span>");
  assert.equal(padded.value(), undefined);
  const sorted = single('const items = useCollection("c");', '<span>{items.sort().length}</span>');
  assert.equal(sorted.value(), undefined, 'data from the cache cannot be sorted in place');
  const copy = single('const items = [3, 1, 2];', "<span>{[...items].sort().join(',')}</span>");
  assert.equal(copy.value()?.text, '1,2,3');
});

test('code the program cannot express drops only what reads it', () => {
  const { elements, program } = compile(`import { useState } from 'react';
export default function Page() {
  const now = new Date();
  const [n] = useState(2);
  return (<div className="wrap"><span>{now.getFullYear()}</span><span>{n * 2}</span><span>{n > 1 ? 'many' : 'one'}</span></div>);
}`);
  const spans = all(elements).filter((e) => e.type === 'Text' || e.type === 'Span' || e.settings?.codeText);
  const bindings = evaluatePageProgram(program, { collection: () => [] });
  const texts = spans.map((s) => resolveElementBindings(bindings[s.id], {})?.text);
  assert.deepEqual(texts.filter((t) => t !== undefined), ['4', 'many']);
});

test('a dynamic page reads its record as item', () => {
  const { value } = single('', "<span>{item.title + ' - ' + (item.price ?? 0)}</span>");
  assert.equal(value({ item: { title: 'iPhone', price: 5 } })?.text, 'iPhone - 5');
});

test('the server loads the queries the first frame makes, in rounds', async () => {
  const { elements, program } = compile(`import { useState } from 'react';
export default function Page() {
  const categories = useCollection('categories', { limit: 1 });
  const first = categories[0]?.slug;
  const products = useCollection('products', { where: { category: first }, limit: 4 });
  return (<div className="wrap">{products.map((p) => (<span>{p.title}</span>))}</div>);
}`);
  const listed = { id: 'list', type: 'CMSContentGrid', settings: { contentTypeId: 'posts', limit: 3 }, elements: [] } as unknown as EditorElement;
  const ran: CollectionQuery[] = [];
  const seed = await prefetchCollections({ program, elements: [...elements, listed] }, async (query) => {
    ran.push(query);
    if (query.collection === 'categories') return [{ slug: 'phones' }];
    if (query.collection === 'products') return [{ title: 'P' + String(query.where?.category) }];
    return [{ title: 'post' }];
  });
  assert.deepEqual(ran.map((q) => q.collection + JSON.stringify(q.where ?? {})).sort(), [
    'categories{}', 'posts{}', 'products{"category":"phones"}', 'products{}',
  ]);
  const productsKey = collectionQueryKey(normalizeCollectionQuery('products', { where: { category: 'phones' }, limit: 4 })!);
  assert.deepEqual(seed[productsKey], [{ title: 'Pphones' }]);
  assert.deepEqual(seed[collectionQueryKey(normalizeCollectionQuery('posts', { limit: 3 }, 3)!)], [{ title: 'post' }]);
});

test('the server renders the first frame from the program and the loaded items', () => {
  const { elements, compiledJs, program } = compile(HOME);
  const heading = all(elements).find((n) => n.type === 'Heading')!;
  const Probe = (): ReactNode => useElementCodeBindings(heading.id)?.text ?? 'static';
  const html = renderToStaticMarkup(createElement(CollectionCacheProvider, { seed: { [collectionQueryKey(phonesQuery)]: PHONES } },
    createElement(CodeBindingsProvider, { pageId: 'p', compiledJs, program, isPreview: false }, createElement(Probe))));
  assert.equal(html, '2 điện thoại');
  const without = renderToStaticMarkup(createElement(CodeBindingsProvider, { pageId: 'p', compiledJs, isPreview: false }, createElement(Probe)));
  assert.equal(without, 'static', 'pages saved before programs render as before');
});

test('before its value is known, code text shows nothing and code-shown elements wait', () => {
  const elements = [
    { id: 't', type: 'Text', content: "{'Giảm ' + off + '%'}", settings: { codeText: [{ expr: "'Giảm ' + off + '%'" }] } },
    { id: 'v', type: 'Text', content: 'Sale', settings: { codeVisible: 'off > 0' } },
    { id: 's', type: 'Text', content: 'Static', settings: {} },
  ] as unknown as EditorElement[];
  const html = renderToStaticMarkup(createElement(PreviewElementLoader, { elements }));
  assert.doesNotMatch(html, /Giảm|\{/, 'no source text');
  assert.doesNotMatch(html, /Sale/);
  assert.match(html, /Static/);
});

test('pages compiled before named scopes still read their list values', () => {
  // The shape the compiler emitted before: item: (__wbItem, __wbItems) => ...
  const legacy = toElementBindings({
    item: (item: Record<string, unknown>, items: { value: { slug: string }; index: number }[]) => ({
      text: String(item.title) + '#' + items[0]!.index + '/' + items[1]!.value.slug,
    }),
  });
  const outer = scopeForItem({}, { slug: 'group' }, 3, { title: 'G' }, ['g']);
  const inner = scopeForItem(outer, { slug: 'phone' }, 1, { title: 'Phone' }, ['p', 'i']);
  assert.equal(resolveElementBindings(legacy ?? undefined, {}, inner)?.text, 'Phone#3/phone');
});

test('useTable in the data-only program is empty and inert, so the page still builds', () => {
  const { value, program } = single(
    "const orders = useTable('orders', { where: { status: 'open' } }); const count = orders.rows.length;",
    "<span>{orders.loading ? 'loading' : count + ' orders'}{orders.error ?? ''}</span>",
    "import { useTable } from '@/data';",
  );
  assert.ok(program, 'a page that reads a table must still produce a program');
  assert.equal(value()?.text, '0 orders');
});

test('useTable can be used without importing it, like useCollection', () => {
  const { value } = single("const t = useTable('orders');", "<span>{t.rows.length}</span>");
  assert.equal(value()?.text, '0');
});

test('useRoute in the data-only program returns pathname and params cleanly', () => {
  const { value, program } = single(
    "const route = useRoute(); const slug = route.params.slug ?? 'missing';",
    "<span>{route.pathname}:{slug}</span>",
    "import { useRoute } from '@/route';",
  );
  assert.ok(program, 'a page that reads useRoute must produce a program');
  assert.equal(value()?.text, '/:missing');
});

test('useRoute can be used without importing it', () => {
  const { value } = single("const route = useRoute();", "<span>{route.pathname}</span>");
  assert.equal(value()?.text, '/');
});
