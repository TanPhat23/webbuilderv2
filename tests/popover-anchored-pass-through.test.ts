import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { useState } from 'react';
import { act, createElement as h, doc, fire, mount, win, type Mounted } from './support/app-dom-harness';
import PopoverView from '../packages/site-runtime/src/elements/views/PopoverView';
import type { PopoverElement } from '../packages/site-runtime/src/types/elements';

const popover = {
  id: 'pop',
  type: 'Popover',
  pageId: 'page',
  content: '',
  styles: {},
  settings: { anchorId: 'sidebar', side: 'right', align: 'start' },
} as unknown as PopoverElement;

let mounted: Mounted | undefined;
afterEach(async () => {
  await mounted?.unmount();
  mounted = undefined;
});

function Page() {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState('phone');
  const openCategory = (next: string) => {
    setCategory(next);
    setOpen(true);
  };
  return h('div', null,
    h('button', { id: 'toggle', onClick: () => setOpen((prev) => !prev) }, 'Menu'),
    h('aside', { 'data-element-id': 'sidebar' },
      h('button', { id: 'cat-phone', onClick: () => openCategory('phone') }, 'Phone'),
      h('button', { id: 'cat-laptop', onClick: () => openCategory('laptop') }, 'Laptop'),
    ),
    h('p', { id: 'outside' }, 'Elsewhere'),
    h('output', { id: 'state' }, `${open ? 'open' : 'closed'}:${category}`),
    h(PopoverView, {
      element: popover,
      mode: 'preview',
      rootProps: { open, onOpenChange: setOpen },
      children: h('span', { id: 'panel-text' }, 'Panel'),
    }),
  );
}

const click = (id: string) => fire(doc.getElementById(id)!, new win.MouseEvent('click', { bubbles: true }));
const state = () => doc.getElementById('state')!.textContent;
const backdrop = () => doc.querySelector<HTMLElement>('[data-overlay-backdrop="pop"]');

async function openOnPhone() {
  mounted = await mount(h(Page));
  await click('cat-phone');
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  assert.equal(state(), 'open:phone');
}

test('an anchored popover lets clicks reach the page behind it', async () => {
  await openOnPhone();
  assert.equal(backdrop()?.style.pointerEvents, 'none');
});

test('clicking another trigger inside the anchor switches without closing', async () => {
  await openOnPhone();
  await click('cat-laptop');
  assert.equal(state(), 'open:laptop');
});

test('clicking inside the panel keeps it open', async () => {
  await openOnPhone();
  await click('panel-text');
  assert.equal(state(), 'open:phone');
});

test('clicking elsewhere on the page closes it', async () => {
  await openOnPhone();
  await click('outside');
  assert.equal(state(), 'closed:phone');
});

test('a toggle outside the anchor still closes it', async () => {
  await openOnPhone();
  await click('toggle');
  assert.equal(state(), 'closed:phone');
});
