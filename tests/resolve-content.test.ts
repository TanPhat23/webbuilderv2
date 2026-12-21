import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { resolveContent, resolveViewContent } from "@webbuilder/site-runtime/elements/lib/resolveContent";

test('content resolution keeps preview substitution and raw editing content', () => {
  assert.equal(resolveContent({ content: 'Hello {{name}}' }, { name: 'Ada' }, false), 'Hello Ada');
  assert.equal(resolveContent({ content: 'Hello {{name}}' }, { name: 'Ada' }, true), 'Hello {{name}}');
  assert.equal(resolveContent({ content: '' }, 'supplied text', false), 'supplied text');
  assert.equal(resolveContent({}, { content: 'supplied content' }, false), 'supplied content');
  assert.equal(resolveContent({}, undefined, false), '');
  assert.equal(
    resolveContent({ content: 'By {{ author }}' }, { fieldValues: [{ field: { name: 'author' }, value: 'Grace' }] }, false),
    'By Grace',
  );
});

test('resolveViewContent prevents data.content from leaking into containers or codeText elements', () => {
  const post = { title: 'Hello', content: 'Full essay body that must not leak into card links.' };
  // Container link/button with children and no explicit content
  assert.equal(resolveViewContent({ content: '' }, post, true), '');
  assert.equal(resolveViewContent({}, post, true), '');
  // Container link/button with explicit placeholder still resolves
  assert.equal(resolveViewContent({ content: '{{title}}' }, post, true), 'Hello');
  // Leaf element bound via settings.codeText with empty resolved content must not fall back to data.content
  assert.equal(
    resolveViewContent({ content: '', settings: { codeText: [{ expr: 'post.excerpt' }] } }, post, false),
    '',
  );
  // Explicit content on codeText element still renders
  assert.equal(
    resolveViewContent({ content: 'Short excerpt', settings: { codeText: [{ expr: 'post.excerpt' }] } }, post, false),
    'Short excerpt',
  );
  // Standalone leaf element without codeText preserves legacy fallback
  assert.equal(resolveViewContent({}, post, false), post.content);
});
