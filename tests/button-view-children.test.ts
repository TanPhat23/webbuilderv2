import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ButtonView from '../packages/site-runtime/src/elements/views/ButtonView';
import type { ButtonElement } from '../packages/site-runtime/src/types/elements';

const button = (content: string): ButtonElement =>
  ({ id: 'b', type: 'Button', content, pageId: 'p', settings: null, styles: {} }) as unknown as ButtonElement;

test('a button with child elements renders them instead of the "Button" placeholder', () => {
  const html = renderToStaticMarkup(
    createElement(ButtonView, { element: button(''), rootProps: {}, mode: 'edit' }, createElement('i', null, 'icon')),
  );
  assert.match(html, /<i>icon<\/i>/);
  assert.doesNotMatch(html, />Button</);
});

test('labelProps keep an editable label span next to the children', () => {
  const html = renderToStaticMarkup(
    createElement(
      ButtonView,
      { element: button('Buy'), rootProps: {}, mode: 'edit', labelProps: { contentEditable: true } },
      createElement('i', null, 'icon'),
    ),
  );
  assert.match(html, /<span contenteditable="true">Buy<\/span><i>icon<\/i>/i);
});
