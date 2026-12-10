import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parseCode } from '../apps/editor/src/features/editor/lib/code/parseCode';
import { codeGenerator } from '../apps/editor/src/features/editor/lib/code/generator';
import SelectView from '../packages/site-runtime/src/elements/views/SelectView';
import type { EditorElement } from '../packages/site-runtime/src/types/global.type';
import type { SelectElement } from '../packages/site-runtime/src/types/elements';

const page = (jsx: string, head = '') => `${head}
import { useState } from 'react';
export default function Page() {
  const [n, setN] = useState(16);
  const [d, setD] = useState('');
  return (<div>${jsx}</div>);
}`;

function parse(code: string, before: EditorElement[] = []) {
  const r = parseCode(code, before, 'p', {});
  assert.ok(r.ok, r.ok ? '' : r.diagnostic.message);
  if (!r.ok) throw new Error('unreachable');
  return r;
}
const first = (r: ReturnType<typeof parse>) => (r.elements[0] as { elements: EditorElement[] }).elements[0]!;
const kids = (el: EditorElement) => ((el as { elements?: EditorElement[] }).elements ?? []).map((c) => `${c.type}:${c.content ?? ''}`);

test('text next to an element keeps its place as a span instead of vanishing', () => {
  const div = first(parse(page('<div className="row">Giảm 500K <a href="#">Xem chi tiết</a> mỗi đơn</div>')));
  assert.equal(div.content, '');
  assert.deepEqual(kids(div), ['Span:Giảm 500K ', 'Link:Xem chi tiết', 'Span: mỗi đơn']);
});

test('a button label after its icon stays after it', () => {
  const btn = first(parse(page('<button type="button"><Heart size={16} /> Yêu thích</button>', "import { Heart } from 'lucide-react';")));
  assert.deepEqual(kids(btn), ['Icon:', 'Span: Yêu thích']);
});

test('a link whose text comes before its icon keeps the text as its label', () => {
  const link = first(parse(page('<a href="#">Xem tất cả <ChevronRight size={14} /></a>', "import { ChevronRight } from 'lucide-react';")));
  assert.equal(link.content, 'Xem tất cả ');
  assert.deepEqual(kids(link), ['Icon:']);
});

test('a code expression next to an element becomes a bound span', () => {
  const div = first(parse(page("<div>{'Có ' + n}<span>x</span></div>")));
  const [span] = (div as { elements: EditorElement[] }).elements;
  assert.equal(span!.type, 'Span');
  assert.deepEqual((span!.settings as { codeText?: unknown }).codeText, [{ expr: "'Có ' + n" }]);
});

test('whitespace between elements adds no spans', () => {
  const div = first(parse(page(`<div>
      <span>a</span>
      <span>b</span>
    </div>`)));
  assert.deepEqual(kids(div), ['Span:a', 'Span:b']);
});

test('the round trip of mixed text is stable', async () => {
  const r = parse(page('<div className="row">Giảm 500K <a href="#">Xem chi tiết</a></div>'));
  const code = await codeGenerator.generateToJSX(r.elements, undefined, { tagIds: true, preamble: r.preamble });
  const again = parse(code, r.elements);
  assert.deepEqual(kids(first(again)), ['Span:Giảm 500K ', 'Link:Xem chi tiết']);
});

const selectCode = page(`<select value={d} onChange={(e) => setD(e.target.value)}>
  <option value="">Quận/Huyện</option>
  <option value="q1">Quận 1</option>
  <option>Thủ Đức</option>
</select>`);

test('select options keep a value that differs from their label', () => {
  const select = first(parse(selectCode));
  assert.deepEqual(
    (select.settings as { selectOptions?: { value: string; label: string }[] }).selectOptions?.map(({ value, label }) => [value, label]),
    [['', 'Quận/Huyện'], ['q1', 'Quận 1'], ['Thủ Đức', 'Thủ Đức']],
  );
});

test('a select from code renders only its own options, with no "Select an option" entry', () => {
  const select = first(parse(selectCode)) as SelectElement;
  const html = renderToStaticMarkup(createElement(SelectView, { element: select, rootProps: {}, mode: 'preview' }));
  assert.doesNotMatch(html, /Select an option/);
  assert.match(html, /<option value="">Quận\/Huyện<\/option><option value="q1">Quận 1<\/option>/);
});

test('a plain select gets no "Select an option" entry and no selectOptions', () => {
  const select = first(parse(page('<select><option value="Hà Nội">Hà Nội</option><option>Đà Nẵng</option></select>'))) as SelectElement;
  assert.equal((select.settings as { selectOptions?: unknown } | null)?.selectOptions, undefined);
  const html = renderToStaticMarkup(createElement(SelectView, { element: select, rootProps: {}, mode: 'preview' }));
  assert.equal(html, '<select><option value="Hà Nội">Hà Nội</option><option value="Đà Nẵng">Đà Nẵng</option></select>');
});

test('select options print back with their own values and no selectOptions attribute', async () => {
  const r = parse(selectCode);
  const code = await codeGenerator.generateToJSX(r.elements, undefined, { tagIds: true, preamble: r.preamble });
  assert.doesNotMatch(code, /selectOptions=/);
  assert.match(code, /<option value="">Quận\/Huyện<\/option>/);
  assert.match(code, /<option value="q1">Quận 1<\/option>/);
  const again = first(parse(code, r.elements));
  assert.deepEqual((again.settings as { selectOptions?: { value: string }[] }).selectOptions?.map((o) => o.value), ['', 'q1', 'Thủ Đức']);
});
