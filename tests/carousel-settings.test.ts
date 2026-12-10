import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { prerenderToNodeStream } from 'react-dom/static';
import {
  autoplayDelay,
  carouselBreakpoints,
  carouselSlidesCss,
  emblaOptions,
  slideCount,
  startAutoplay,
} from '../packages/site-runtime/src/elements/views/carouselSettings';
import CarouselView from '../packages/site-runtime/src/elements/views/CarouselView';
import type { CarouselElement } from '../packages/site-runtime/src/types/elements';
import { mergeRuntimeElementProps } from '../packages/site-runtime/src/preview/runtimeElementProps';

test('slide counts are whole numbers from 1 to 12', () => {
  assert.equal(slideCount(3), 3);
  assert.equal(slideCount('2'), 2);
  assert.equal(slideCount(2.6), 3);
  assert.equal(slideCount(0), 1);
  assert.equal(slideCount(99), 12);
  assert.equal(slideCount('x'), undefined);
  assert.equal(slideCount(undefined), undefined);
});

test('autoplay delay defaults to 3s and stays between 1s and 60s', () => {
  assert.equal(autoplayDelay(undefined), 3000);
  assert.equal(autoplayDelay(4000), 4000);
  assert.equal(autoplayDelay(50), 1000);
  assert.equal(autoplayDelay(1e9), 60000);
});

test('breakpoints accept bare widths and media queries, most specific last', () => {
  const order = carouselBreakpoints({
    '(max-width: 768px)': { slidesToShow: 1 },
    '(max-width: 1024px)': { slidesToShow: 2 },
    '1280': { slidesToShow: 5 },
    '640': { slidesToShow: 3 },
    'bad}{': { slidesToShow: 4 },
  }).map((bp) => bp.query);
  assert.deepEqual(order, ['(min-width: 640px)', '(min-width: 1280px)', '(max-width: 1024px)', '(max-width: 768px)']);
});

test('embla gets only its own options, with slidesToScroll and breakpoints mapped', () => {
  const options = emblaOptions({
    autoplay: true, autoplaySpeed: 4000, slidesToShow: 3, withNavigation: false, slidesToScroll: 2, loop: false,
    breakpoints: { '(max-width: 768px)': { slidesToShow: 1, slidesToScroll: 1 }, '1024': { slidesToShow: 4 } },
  });
  assert.deepEqual(options, {
    align: 'start', loop: false, slidesToScroll: 2,
    breakpoints: { '(max-width: 768px)': { slidesToScroll: 1 } },
  });
  assert.deepEqual(emblaOptions(undefined), { align: 'start', loop: true });
});

test('per-breakpoint slide counts become scoped media rules', () => {
  const css = carouselSlidesCss('c~1', { breakpoints: { '(max-width: 768px)': { slidesToShow: 1 }, '1024': { slidesToShow: 4, loop: true } } });
  assert.equal(css,
    '@media (min-width: 1024px){[data-wb-carousel="c~1"]{--wb-carousel-slides:4}}' +
    '@media (max-width: 768px){[data-wb-carousel="c~1"]{--wb-carousel-slides:1}}');
  assert.equal(carouselSlidesCss('c', { slidesToShow: 3 }), '');
  assert.doesNotMatch(carouselSlidesCss('</style><script>', { breakpoints: { '640': { slidesToShow: 2 } } }), /<\//);
});

test('autoplay advances, wraps to the first slide, and skips paused ticks', () => {
  mock.timers.enable({ apis: ['setInterval'] });
  try {
    const calls: string[] = [];
    let atEnd = false;
    let paused = false;
    const stop = startAutoplay({
      canScrollNext: () => !atEnd,
      scrollNext: () => calls.push('next'),
      scrollTo: (i) => calls.push(`to:${i}`),
    }, 4000, () => paused);
    mock.timers.tick(4000);
    atEnd = true;
    mock.timers.tick(4000);
    paused = true;
    mock.timers.tick(4000);
    stop();
    paused = false;
    mock.timers.tick(8000);
    assert.deepEqual(calls, ['next', 'to:0']);
  } finally {
    mock.timers.reset();
  }
});

function carousel(settings: CarouselElement['settings']): CarouselElement {
  return { id: 'car-1', type: 'Carousel', pageId: 'p', content: '', styles: {}, settings, elements: [] } as unknown as CarouselElement;
}

async function render(settings: CarouselElement['settings']): Promise<string> {
  const view = createElement(CarouselView, {
    element: carousel(settings),
    rootProps: { id: 'car-1', className: 'px-12', style: { color: 'red' } },
    mode: 'preview',
    children: [createElement('span', { key: 'a' }, 'A'), createElement('span', { key: 'b' }, 'B')],
  });
  const { prelude } = await prerenderToNodeStream(view);
  for await (const chunk of prelude) void chunk;
  return renderToStaticMarkup(view);
}

test('the server markup sizes slides by slidesToShow and scopes breakpoint rules', async () => {
  const html = await render({ slidesToShow: 3, breakpoints: { '(max-width: 768px)': { slidesToShow: 1 } } });
  // An inline value on the root would beat the media rules, so the base count lives in the var() fallback.
  assert.match(html, /^<div id="car-1" class="px-12" style="color:red" data-wb-carousel="car-1">/);
  assert.match(html, /<style>@media \(max-width: 768px\)\{\[data-wb-carousel="car-1"\]\{--wb-carousel-slides:1\}\}<\/style>/);
  assert.equal(html.match(/style="flex:0 0 calc\(100% \/ var\(--wb-carousel-slides, 3\)\)"/g)?.length, 2);
});

test('page code can control the slide: index and onIndexChange reach the view, not the DOM', async () => {
  const onIndexChange = () => {};
  const merged = mergeRuntimeElementProps({ id: 'car-1' }, { index: 2, onIndexChange });
  assert.equal(merged.index, 2);
  assert.equal(merged.onIndexChange, onIndexChange);
  const view = createElement(CarouselView, {
    element: carousel({}),
    rootProps: merged,
    mode: 'preview',
    children: [createElement('span', { key: 'a' }, 'A')],
  });
  const { prelude } = await prerenderToNodeStream(view);
  for await (const chunk of prelude) void chunk;
  assert.doesNotMatch(renderToStaticMarkup(view), /\bindex=|onindexchange/i);
});

test('a carousel without slidesToShow shows one slide and no style tag', async () => {
  const html = await render({});
  assert.match(html, /var\(--wb-carousel-slides, 1\)/);
  assert.doesNotMatch(html, /<style>/);
});
