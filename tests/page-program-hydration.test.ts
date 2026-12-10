import { test } from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement, doc } from './support/app-dom-harness';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { parseCode } from '../apps/editor/src/features/editor/lib/code/parseCode';
import { compilePageRuntime } from '../apps/editor/src/features/editor/lib/code/compileRuntime';
import { CollectionCacheProvider } from '../packages/site-runtime/src/preview/collectionCache';
import { collectionQueryKey, normalizeCollectionQuery } from '../packages/site-runtime/src/preview/collectionQuery';
import { CodeBindingsProvider } from '../packages/site-runtime/src/preview/CodeBindingsContext';
import PreviewElementLoader from '../packages/site-runtime/src/preview/PreviewElementLoader';
import type { EditorElement } from '../packages/site-runtime/src/types/global.type';

const CODE = `import { useState } from 'react';
const label = (n: number) => n === 1 ? '1 product' : n + ' products';
export default function Page() {
  const [brand, setBrand] = useState('All');
  const products = useCollection('products', { where: { brand: brand === 'All' ? undefined : brand }, limit: 6 });
  return (
    <div className="page">
      <h2>{label(products.length)}</h2>
      <div className="grid">
        {products.map((p, i) => (
          <a href={'/p/' + p.slug} className={cn('card', i === 0 ? 'first' : 'rest')}>
            <span>{p.title}</span>
            {p.price > 20 && (<span className="hot">{'$' + p.price.toFixed(2)}</span>)}
          </a>
        ))}
      </div>
    </div>
  );
}`;

const ITEMS = [
  { id: '1', slug: 'a', title: 'Alpha', price: 25 },
  { id: '2', slug: 'b', title: 'Beta', price: 10 },
];

test('the browser hydrates the server frame without mismatches, then the code takes over', async () => {
  const parsed = parseCode(CODE, [], 'p', {});
  assert.ok(parsed.ok);
  if (!parsed.ok) return;
  const compiled = compilePageRuntime(parsed.runtimePreamble, parsed.elements);
  assert.ok(compiled.ok && compiled.program);
  if (!compiled.ok) return;
  const seed = { [collectionQueryKey(normalizeCollectionQuery('products', { limit: 6 })!)]: ITEMS };
  const tree = () => createElement(CollectionCacheProvider, { seed },
    createElement(CodeBindingsProvider, { pageId: 'p', compiledJs: compiled.compiledJs, program: compiled.program, isPreview: false },
      createElement(PreviewElementLoader, { elements: parsed.elements as EditorElement[] })));

  const html = renderToString(tree());
  assert.match(html, /2 products/);
  assert.match(html, /Alpha/);
  assert.match(html, /\$25\.00/);
  assert.doesNotMatch(html, /\$10\.00/);
  assert.match(html, /href="\/p\/b"/);

  const container = doc.createElement('div');
  container.innerHTML = html;
  doc.body.append(container);
  const recoverable: unknown[] = [];
  await act(async () => {
    hydrateRoot(container, tree(), { onRecoverableError: (error) => recoverable.push(error) });
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  assert.deepEqual(recoverable.map(String), [], 'no hydration mismatch');
  assert.match(container.textContent ?? '', /2 products.*Alpha\$25\.00Beta/);
  assert.ok(container.querySelector('a.card.first'), 'classes from cn() survive the live code');
  container.remove();
});
