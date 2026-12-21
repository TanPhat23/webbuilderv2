import assert from 'node:assert/strict';
import test from 'node:test';
import type { EditorElement } from '@webbuilder/site-runtime/types/global.type';
import {
  findElementSubtree,
  replaceElementSubtree,
} from '../apps/editor/src/features/editor/lib/code/scopedElement';

function makeEl(id: string, type: string, children?: EditorElement[]): EditorElement {
  return {
    id,
    type,
    pageId: 'page-1',
    name: id,
    ...(children ? { elements: children } : {}),
  } as EditorElement;
}

test('findElementSubtree finds top-level and deeply nested elements', () => {
  const leaf = makeEl('btn-1', 'Button');
  const hero = makeEl('hero', 'Frame', [leaf]);
  const tree = [makeEl('nav', 'Nav'), hero];

  assert.equal(findElementSubtree(tree, 'nav')?.id, 'nav');
  assert.equal(findElementSubtree(tree, 'btn-1')?.id, 'btn-1');
  assert.equal(findElementSubtree(tree, 'missing'), null);
});

test('replaceElementSubtree patches target immutably and preserves original identity metadata', () => {
  const leaf = makeEl('btn-1', 'Button');
  const nav = makeEl('nav', 'Nav');
  const hero = { ...makeEl('hero', 'Frame', [leaf]), parentId: 'root', order: 2 };
  const tree = [nav, hero];

  const replacement = { ...makeEl('new-id', 'Section', [makeEl('h1', 'Heading')]), order: 99 };
  const updated = replaceElementSubtree(tree, 'hero', replacement);

  assert.notEqual(updated, tree);
  assert.equal(updated[0], nav);
  assert.equal(updated[1]?.id, 'hero');
  assert.equal(updated[1]?.parentId, 'root');
  assert.equal(updated[1]?.order, 2);
  assert.equal(updated[1]?.type, 'Section');

  // Unchanged target returns the exact same array reference.
  assert.equal(replaceElementSubtree(tree, 'does-not-exist', replacement), tree);
});
