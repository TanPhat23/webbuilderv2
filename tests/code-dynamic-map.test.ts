import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parseCode } from '../apps/editor/src/features/editor/lib/code/parseCode';
import { compilePageRuntime } from '../apps/editor/src/features/editor/lib/code/compileRuntime';
import { codeGenerator } from '../apps/editor/src/features/editor/lib/code/generator';
import { resolveElementBindings, type RuntimeElementBindings } from '../packages/site-runtime/src/preview/codeRuntime';
import { createRuntimeRequire, runtimeCn } from '../packages/site-runtime/src/preview/codeRuntimeModules';
import { PreviewCMSCollection } from '../packages/site-runtime/src/preview/PreviewCMSContent';
import { useCmsItemScope } from '../packages/site-runtime/src/preview/cmsItemScope';
import type { EditorElement } from '../packages/site-runtime/src/types/global.type';
import type { CMSContentListElement, LinkElement } from '../packages/site-runtime/src/types/elements';
import LinkView from '../packages/site-runtime/src/elements/views/LinkView';

const page = (body: string, jsx: string) => `import { useState } from 'react';
export default function Page() {
  ${body}
  return (<div className="grid grid-cols-4 gap-3">${jsx}</div>);
}`;

function parse(code: string, before: EditorElement[] = []) {
  const r = parseCode(code, before, 'p', {});
  assert.ok(r.ok, r.ok ? '' : r.diagnostic.message);
  if (!r.ok) throw new Error('unreachable');
  return r;
}
type Node = EditorElement & { elements?: Node[]; settings?: Record<string, unknown> };
const root = (r: ReturnType<typeof parse>) => r.elements[0] as Node;

const PRODUCTS = `const [brand, setBrand] = useState('');
  const [query, setQuery] = useState('');
  const [liked, setLiked] = useState({});
  const products = useCollection('ct-1', { where: { brand }, search: query, limit: 8 });`;
const CARD = `{products.map((p, i) => (
  <div key={p.id} className="card">
    <span>{i + 1}</span>
    <a href={'/san-pham/' + p.slug}>{p.title}</a>
    {p.badge && (<span className="badge">{p.badge}</span>)}
    <button type="button" onClick={() => setLiked({ ...liked, [p.slug]: !liked[p.slug] })}>{liked[p.slug] ? 'Bỏ thích' : 'Thích'}</button>
  </div>
))}`;

test('a .map() over runtime data becomes one list holding the card once', () => {
  const grid = root(parse(page(PRODUCTS, CARD)));
  assert.equal(grid.elements?.length, 1);
  const list = grid.elements![0]!;
  assert.equal(list.type, 'CMSContentList');
  assert.deepEqual(list.settings?.repeat, { items: 'products', params: ['p', 'i'] });
  assert.equal(list.settings?.contentTypeId, 'ct-1', 'the collection behind useCollection is known for the canvas');
  const card = list.elements![0]!;
  assert.equal(card.tailwindStyles, 'card');
  assert.equal(card.elements?.length, 4);
  assert.ok(!JSON.stringify(card).includes('key='), 'the key attribute is dropped');
});

test('the code prints back as the same .map()', async () => {
  const r = parse(page(PRODUCTS, CARD));
  const code = await codeGenerator.generateToJSX(r.elements, undefined, { tagIds: true, preamble: r.preamble });
  assert.match(code, /\{products\.map\(\(p, i\) =>/);
  assert.doesNotMatch(code, /<CMSContentList/);
  assert.match(code, /\{p\.badge &&/);
  const again = parse(code, r.elements);
  assert.deepEqual(root(again).elements![0]!.settings?.repeat, { items: 'products', params: ['p', 'i'] });
  assert.equal(root(again).elements![0]!.elements![0]!.id, root(r).elements![0]!.elements![0]!.id, 'the card keeps its id');
});

test('a conditional .map(), a fragment body and a state array all parse', () => {
  const grid = root(parse(page("const [tags, setTags] = useState(['a', 'b']); const [open, setOpen] = useState(true);",
    "{open && tags.map((tag) => (<><span>{tag}</span>{tag === 'a' && (<span>first</span>)}</>))}")));
  const list = grid.elements![0]!;
  assert.equal(list.settings?.codeVisible, 'open');
  assert.deepEqual(list.settings?.repeat, { items: 'tags', params: ['tag'] });
  assert.equal(list.settings?.contentTypeId, undefined);
  assert.equal(list.elements?.length, 2);
  assert.equal(list.elements![1]!.settings?.codeVisible, "tag === 'a'");
});

test('a .map() parameter used outside its callback is still an error', () => {
  const r = parseCode(page(PRODUCTS, CARD + '<span>{p.title}</span>'), [], 'p', {});
  assert.equal(r.ok, false);
});

test('a .map() inside a <ul> says to use a <div>', () => {
  const r = parseCode(page("const [tags, setTags] = useState(['a']);", '<ul>{tags.map((t) => (<li>{t}</li>))}</ul>'), [], 'p', {});
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.diagnostic.message, /<ul>.*<div>/);
});

/** Runs the compiled page code once, in a server render, and returns its bindings. */
function runBindings(compiledJs: string): Record<string, RuntimeElementBindings> {
  const hook = new Function('__require', '__cn', compiledJs)(createRuntimeRequire({}), runtimeCn) as () => Record<string, RuntimeElementBindings>;
  let out: Record<string, RuntimeElementBindings> = {};
  const Runner = () => { out = hook(); return null; };
  renderToStaticMarkup(createElement(Runner));
  return out;
}

test('bindings inside the card are computed from each value and index', () => {
  const r = parse(page(PRODUCTS, CARD));
  const compiled = compilePageRuntime(r.runtimePreamble, r.elements);
  assert.ok(compiled.ok, compiled.ok ? '' : compiled.error);
  if (!compiled.ok) return;
  assert.match(compiled.compiledJs, /const useCollection = __require\("@\/cms"\)\.useCollection;/);
  const bindings = runBindings(compiled.compiledJs);
  const list = root(r).elements![0]!;
  const [indexSpan, link, badge, button] = list.elements![0]!.elements!;
  assert.deepEqual(bindings[list.id]?.props?.items, [], 'records are empty until they load');
  const scope = [{ value: { id: '1', slug: 'x', title: 'Phone X', badge: 'Hot' }, index: 2 }];
  assert.equal(resolveElementBindings(bindings[indexSpan!.id], {}, scope)?.text, '3');
  const linkBinding = resolveElementBindings(bindings[link!.id], {}, scope);
  assert.equal(linkBinding?.text, 'Phone X');
  assert.equal(linkBinding?.props?.href, '/san-pham/x');
  assert.equal(resolveElementBindings(bindings[badge!.id], {}, scope)?.visible, true);
  assert.equal(resolveElementBindings(bindings[badge!.id], {}, [{ value: { slug: 'y' }, index: 0 }])?.visible, false);
  assert.equal(resolveElementBindings(bindings[button!.id], {}, scope)?.text, 'Thích');
  assert.equal(typeof resolveElementBindings(bindings[button!.id], {}, scope)?.props?.onClick, 'function');
});

test('nested .map()s read the outer value too', () => {
  const r = parse(page("const [groups, setGroups] = useState([]);",
    '{groups.map((g) => (<section>{g.items.map((x) => (<span>{g.name + ": " + x}</span>))}</section>))}'));
  const compiled = compilePageRuntime(r.runtimePreamble, r.elements);
  assert.ok(compiled.ok, compiled.ok ? '' : compiled.error);
  if (!compiled.ok) return;
  const bindings = runBindings(compiled.compiledJs);
  const outer = root(r).elements![0]!;
  const inner = outer.elements![0]!.elements![0]!;
  const span = inner.elements![0]!;
  const outerScope = [{ value: { name: 'A', items: ['p', 'q'] }, index: 0 }];
  assert.deepEqual(resolveElementBindings(bindings[inner.id], {}, outerScope)?.props?.items, ['p', 'q']);
  assert.equal(resolveElementBindings(bindings[span.id], {}, [...outerScope, { value: 'q', index: 1 }])?.text, 'A: q');
});

test('a .map() list renders its children once per value, with no element of its own', () => {
  const list = { id: 'l', type: 'CMSContentList', settings: { repeat: { items: 'xs', params: ['x'] } }, elements: [] } as unknown as CMSContentListElement;
  const Item = () => {
    const scope = useCmsItemScope();
    const last = scope[scope.length - 1];
    return createElement('i', null, `${String(last?.value)}#${last?.index}`);
  };
  const html = renderToStaticMarkup(createElement(PreviewCMSCollection, {
    element: list,
    rootProps: { id: 'l', 'data-element-id': 'l', className: '' },
    mode: 'preview',
    items: ['a', 'b'],
    renderElements: (): ReactNode => createElement(Item),
  }));
  assert.equal(html, '<i>a#0</i><i>b#1</i>');
});

test('a link whose href comes from page code renders as a link', () => {
  const link = { id: 'a', type: 'Link', content: 'Phone X', settings: {} } as unknown as LinkElement;
  const html = renderToStaticMarkup(createElement(LinkView, {
    element: link,
    rootProps: { id: 'a', 'data-element-id': 'a', className: '', href: '/san-pham/x' },
    mode: 'preview',
  }));
  assert.match(html, /^<a [^>]*href="\/san-pham\/x"[^>]*>Phone X<\/a>$/);
  const unsafe = renderToStaticMarkup(createElement(LinkView, {
    element: { ...link, href: '/static' } as LinkElement,
    rootProps: { id: 'a', 'data-element-id': 'a', className: '', href: '/bound' },
    mode: 'preview',
  }));
  assert.match(unsafe, /href="\/bound"/, 'the bound href wins over the written one');
});
