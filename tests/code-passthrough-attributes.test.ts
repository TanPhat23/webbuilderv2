import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parseCode } from '../apps/editor/src/features/editor/lib/code/parseCode';
import { compilePageRuntime } from '../apps/editor/src/features/editor/lib/code/compileRuntime';
import ButtonView from '../packages/site-runtime/src/elements/views/ButtonView';
import type { ButtonElement } from '../packages/site-runtime/src/types/elements';
import type { EditorElement } from '../packages/site-runtime/src/types/global.type';

function parse(jsx: string) {
  const r = parseCode(`export default function Page() { return (<div>${jsx}</div>); }`, [], 'p', {});
  if (!r.ok) throw new Error(r.diagnostic.message);
  return r;
}

function firstChild(root: EditorElement): EditorElement {
  const child = (root as { elements?: EditorElement[] }).elements?.[0];
  if (!child) throw new Error('expected the parsed element to have a child');
  return child;
}

test('aria, data, role and title on a button become code props that reach the DOM', () => {
  const r = parse('<button type="button" aria-label="Next" data-track="cta" role="tab" title="Go">Go</button>');
  const btn = firstChild(r.elements[0]);
  const settings = btn.settings as Record<string, unknown>;
  for (const key of ['aria-label', 'data-track', 'role', 'title']) assert.equal(key in settings, false, key + ' left in settings');
  assert.deepEqual(settings.codeProps, ['aria-label="Next"', 'data-track="cta"', 'role="tab"', 'title="Go"']);
  const c = compilePageRuntime(r.runtimePreamble, r.elements);
  assert.ok(c.ok);
  assert.match(c.compiledJs, /"aria-label": \("Next"\)|"aria-label": "Next"/);
});

test('an image keeps alt as its content and passes aria-hidden through', () => {
  const r = parse('<img src="/a.png" alt="A" aria-hidden="true" />');
  const image = firstChild(r.elements[0]);
  assert.equal(image.content, 'A');
  assert.deepEqual((image.settings as Record<string, unknown>).codeProps, ['aria-hidden="true"']);
});

test('a Dialog title stays a setting, since the view uses it as the accessible name', () => {
  const r = parse('<Dialog title="Cart" open={false}><p>x</p></Dialog>');
  const settings = firstChild(r.elements[0]).settings as Record<string, unknown>;
  assert.equal(settings.title, 'Cart');
});

test('an empty button shows the "Button" placeholder in the editor only', () => {
  const element = { id: 'b', type: 'Button', content: '', pageId: 'p', settings: null, styles: {} } as unknown as ButtonElement;
  assert.match(renderToStaticMarkup(createElement(ButtonView, { element, rootProps: {}, mode: 'edit' })), />Button</);
  assert.doesNotMatch(renderToStaticMarkup(createElement(ButtonView, { element, rootProps: {}, mode: 'preview' })), />Button</);
});
