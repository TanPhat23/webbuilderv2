import { after, afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement, doc, fire, mount, win, type Mounted } from './support/app-dom-harness';
import { useAltKey } from '../apps/editor/src/features/editor/hooks/useAltKey';
import { useCanvasCursorBroadcast } from '../apps/editor/src/features/collaboration/hooks/useCanvasCursorBroadcast';
import {
  HIDDEN_CURSOR,
  PRESENCE_SEND_THROTTLE_MS,
  TINY_CURSOR_DELTA_PX,
} from '../apps/editor/src/features/collaboration/lib/presenceSync';
import { useScrollReveal } from '../packages/site-runtime/src/preview/useScrollReveal';
import { CollectionCacheProvider, useCollectionQuery, type CollectionResult, type CollectionSeed } from '../packages/site-runtime/src/preview/collectionCache';
import { collectionQueryKey, normalizeCollectionQuery } from '../packages/site-runtime/src/preview/collectionQuery';
import { REVEALED_CLASS } from '../packages/site-runtime/src/preview/reveal';
import { useVisibleInteractions } from '../packages/site-runtime/src/interactions/hooks/useVisibleInteractions';
import { createVisibleTracker, indexInteractions } from '../packages/site-runtime/src/interactions/runtime/dispatch';
import { browserPlatform } from '../packages/site-runtime/src/interactions/runtime/executors';
import { createVariableStore } from '../packages/site-runtime/src/interactions/runtime/variables';

const mounted: Mounted[] = [];
async function run<T>(hook: () => T) {
  const sink: { value?: T } = {};
  const Probe = () => {
    sink.value = hook();
    return null;
  };
  const m = await mount(createElement(Probe));
  mounted.push(m);
  return { sink: sink as { value: T }, m };
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });

/** Records what a hook observes and lets the test say what scrolled into view. */
class FakeIntersectionObserver {
  static all: FakeIntersectionObserver[] = [];
  readonly observed = new Set<Element>();
  disconnected = false;
  constructor(readonly callback: (entries: unknown[]) => void) {
    FakeIntersectionObserver.all.push(this);
  }
  observe(node: Element) { this.observed.add(node); }
  unobserve(node: Element) { this.observed.delete(node); }
  disconnect() { this.disconnected = true; this.observed.clear(); }
  async enter(node: Element, isIntersecting = true) {
    await act(async () => { this.callback([{ target: node, isIntersecting }]); });
  }
}
const globals = globalThis as unknown as Record<string, unknown>;
const view = win as unknown as Record<string, unknown>;
const realFetch = globalThis.fetch;

beforeEach(() => {
  FakeIntersectionObserver.all = [];
  globals.IntersectionObserver = FakeIntersectionObserver;
  view.IntersectionObserver = FakeIntersectionObserver;
});
afterEach(async () => {
  for (const m of mounted.splice(0)) await m.unmount();
  doc.body.innerHTML = '';
  globalThis.fetch = realFetch;
});
after(() => {
  delete globals.IntersectionObserver;
  delete view.IntersectionObserver;
});

function element(id: string, parent: Element = doc.body): HTMLElement {
  const node = doc.createElement('div');
  node.setAttribute('data-element-id', id);
  parent.appendChild(node);
  return node;
}
const key = (type: string, name: string) => new win.KeyboardEvent(type, { key: name, bubbles: true });

// ------------------------------------------------------------ useAltKey

test('useAltKey follows the Alt key and resets when the window loses focus', async () => {
  const { sink } = await run(() => useAltKey());
  assert.equal(sink.value, false);
  await fire(doc, key('keydown', 'Shift'));
  assert.equal(sink.value, false);
  await fire(doc, key('keydown', 'Alt'));
  assert.equal(sink.value, true);
  await fire(doc, key('keyup', 'Shift'));
  assert.equal(sink.value, true);
  await fire(doc, key('keyup', 'Alt'));
  assert.equal(sink.value, false);
  await fire(doc, key('keydown', 'Alt'));
  await fire(win as unknown as Window, new win.Event('blur'));
  assert.equal(sink.value, false);
});

/** jsdom events can only be dispatched on jsdom's own EventTarget. */
const JsdomEventTarget = (win as unknown as { EventTarget: typeof EventTarget }).EventTarget;

function fakeFrame(readyState: string) {
  const frameDoc = new JsdomEventTarget() as unknown as Record<string, unknown> & EventTarget;
  frameDoc.readyState = readyState;
  frameDoc.defaultView = new JsdomEventTarget();
  const frame = new JsdomEventTarget() as unknown as Record<string, unknown> & EventTarget;
  frame.contentDocument = frameDoc;
  return { frame, frameDoc };
}

test('useAltKey also listens inside a loaded canvas iframe, and detaches on unmount', async () => {
  const { frame, frameDoc } = fakeFrame('complete');
  const ref = { current: frame as unknown as HTMLIFrameElement };
  const { sink, m } = await run(() => useAltKey(ref));
  await fire(frameDoc as unknown as Document, key('keydown', 'Alt'));
  assert.equal(sink.value, true);
  await fire(frameDoc as unknown as Document, key('keyup', 'Alt'));
  assert.equal(sink.value, false);
  await fire(frameDoc as unknown as Document, key('keydown', 'Alt'));
  await fire(frameDoc.defaultView as Window, new win.Event('blur'));
  assert.equal(sink.value, false);

  const removed: string[] = [];
  const view_ = frameDoc.defaultView as EventTarget;
  for (const [label, target] of [['frame', frame], ['doc', frameDoc], ['view', view_]] as const) {
    const original = target.removeEventListener.bind(target);
    target.removeEventListener = (type: string, ...rest: unknown[]) => {
      removed.push(`${label}:${type}`);
      (original as (...a: unknown[]) => void)(type, ...rest);
    };
  }
  await m.unmount();
  mounted.splice(mounted.indexOf(m), 1);
  assert.deepEqual(removed.sort(), ['doc:keydown', 'doc:keyup', 'frame:load', 'view:blur']);
});

test('useAltKey waits for the iframe load event, and tolerates an unreadable document', async () => {
  const { frame, frameDoc } = fakeFrame('loading');
  const ref = { current: frame as unknown as HTMLIFrameElement };
  const { sink } = await run(() => useAltKey(ref));
  await fire(frameDoc as unknown as Document, key('keydown', 'Alt'));
  assert.equal(sink.value, false, 'not attached yet');
  frame.contentDocument = null;
  await fire(frame as unknown as Window, new win.Event('load'));
  frame.contentDocument = frameDoc;
  await fire(frame as unknown as Window, new win.Event('load'));
  await fire(frameDoc as unknown as Document, key('keydown', 'Alt'));
  assert.equal(sink.value, true);
});

// ------------------------------------------------------------ useCanvasCursorBroadcast

async function broadcaster(connected = { value: true }) {
  const canvas = element('canvas');
  const scroller = doc.scrollingElement ?? doc.documentElement;
  Object.defineProperty(scroller, 'scrollLeft', { value: 100, configurable: true });
  Object.defineProperty(scroller, 'scrollTop', { value: 50, configurable: true });
  const sent: [number, number][] = [];
  const ref = {
    current: {
      isConnected: () => connected.value,
      sendPresence: (x: number, y: number) => { sent.push([x, y]); },
    } as never,
  };
  const { m } = await run(() => useCanvasCursorBroadcast(canvas, ref, 'connected'));
  const move = (x: number, y: number) =>
    fire(canvas, new win.MouseEvent('mousemove', { clientX: x, clientY: y }));
  const leave = () => fire(canvas, new win.MouseEvent('mouseleave'));
  return { sent, move, leave, m, connected };
}

test('cursor positions are sent in document coordinates, throttled and de-jittered', async () => {
  const realNow = Date.now;
  let now = 1_000_000;
  Date.now = () => now;
  try {
    const b = await broadcaster();
    await b.move(10, 20);
    assert.deepEqual(b.sent, [[110, 70]]);
    await b.move(500, 500);
    assert.equal(b.sent.length, 1, 'inside the throttle window');
    now += PRESENCE_SEND_THROTTLE_MS;
    await b.move(10 + TINY_CURSOR_DELTA_PX - 1, 20);
    assert.equal(b.sent.length, 1, 'jitter is ignored');
    await b.move(10 + TINY_CURSOR_DELTA_PX, 20);
    assert.deepEqual(b.sent[1], [110 + TINY_CURSOR_DELTA_PX, 70]);
    await b.leave();
    assert.deepEqual(b.sent[2], [HIDDEN_CURSOR.x, HIDDEN_CURSOR.y]);
  } finally {
    Date.now = realNow;
  }
});

test('nothing is broadcast while disconnected or after unmount', async () => {
  const b = await broadcaster({ value: false });
  await b.move(1, 1);
  await b.leave();
  assert.deepEqual(b.sent, []);
  b.connected.value = true;
  await b.m.unmount();
  mounted.splice(mounted.indexOf(b.m), 1);
  await b.leave();
  assert.deepEqual(b.sent, []);
});

test('no listeners are attached without a canvas or provider', async () => {
  const canvas = element('c');
  let added = 0;
  canvas.addEventListener = () => { added++; };
  await run(() => useCanvasCursorBroadcast(canvas, { current: null }, 'connected'));
  await run(() => useCanvasCursorBroadcast(null, { current: {} as never }, 'connected'));
  assert.equal(added, 0);
});

// ------------------------------------------------------------ useScrollReveal

const reveal = (ids: string[]) => ids.map((id) => ({ id })) as never;

test('each target is revealed once when it scrolls into view', async () => {
  const a = element('a');
  element('ignored');
  await run(() => useScrollReveal(reveal(['a', 'b']), true));
  const [observer] = FakeIntersectionObserver.all;
  assert.deepEqual([...observer.observed], [a]);
  await observer.enter(a, false);
  assert.equal(a.classList.contains(REVEALED_CLASS), false);
  await observer.enter(a);
  assert.equal(a.classList.contains(REVEALED_CLASS), true);
  assert.equal(observer.observed.size, 0);
});

test('targets mounted later are observed and removed ones are released', async () => {
  await run(() => useScrollReveal(reveal(['late']), true));
  const [observer] = FakeIntersectionObserver.all;
  assert.equal(observer.observed.size, 0);
  const late = element('late');
  await settle();
  assert.deepEqual([...observer.observed], [late]);
  late.remove();
  await settle();
  assert.equal(observer.observed.size, 0);
  doc.body.appendChild(late);
  await settle();
  assert.deepEqual([...observer.observed], [late], 're-attached nodes are watched again');
});

test('without IntersectionObserver targets are shown immediately', async () => {
  delete globals.IntersectionObserver;
  const a = element('a');
  await run(() => useScrollReveal(reveal(['a']), true));
  assert.equal(a.classList.contains(REVEALED_CLASS), true);
});

test('scroll reveal does nothing when disabled or without targets', async () => {
  element('a');
  await run(() => useScrollReveal(reveal(['a']), false));
  await run(() => useScrollReveal(reveal([]), true));
  assert.equal(FakeIntersectionObserver.all.length, 0);
});

// ------------------------------------------------------------ useCollectionQuery

const query = normalizeCollectionQuery('blog posts', { limit: 3, sortBy: 'title', sortOrder: 'asc', where: { tag: 'news' }, search: ' hà nội ' });

/** Mounts hooks under one page cache, optionally seeded as the server would. */
async function runInCache<T>(hooks: (() => T)[], seed?: CollectionSeed) {
  const sinks = hooks.map(() => ({} as { value: T }));
  const probes = hooks.map((hook, i) => createElement(() => { sinks[i]!.value = hook(); return null; }, { key: i }));
  const m = await mount(createElement(CollectionCacheProvider, { seed }, ...probes));
  mounted.push(m);
  return sinks;
}

test('useCollectionQuery requests the data route with the whole query and exposes the items', async () => {
  const urls: string[] = [];
  globalThis.fetch = (async (url: string) => { urls.push(url); return Response.json([{ id: 1 }]); }) as never;
  const [sink] = await runInCache([() => useCollectionQuery(query)]);
  await settle();
  assert.deepEqual(urls, ['/api/data/blog%20posts?limit=3&sortBy=title&sortOrder=asc&where=%7B%22tag%22%3A%22news%22%7D&search=h%C3%A0+n%E1%BB%99i']);
  assert.deepEqual(sink!.value, { data: [{ id: 1 }], loading: false, error: null });
});

test('lists reading the same query share one request', async () => {
  let calls = 0;
  globalThis.fetch = (async () => { calls++; return Response.json([{ id: 1 }]); }) as never;
  const sinks = await runInCache([() => useCollectionQuery(query), () => useCollectionQuery(normalizeCollectionQuery('blog posts', { limit: 3, sortBy: 'title', sortOrder: 'asc', search: 'hà nội', where: { tag: 'news', empty: '' } }))]);
  await settle();
  assert.equal(calls, 1, 'equal queries (empty filters dropped, search trimmed) are one request');
  assert.deepEqual(sinks.map((s) => s.value.data), [[{ id: 1 }], [{ id: 1 }]]);
});

test('items the server loaded render at once, without a request', async () => {
  let calls = 0;
  globalThis.fetch = (async () => { calls++; return Response.json([]); }) as never;
  const [sink] = await runInCache([() => useCollectionQuery(query)], { [collectionQueryKey(query!)]: [{ id: 'seeded' }] });
  assert.deepEqual(sink!.value, { data: [{ id: 'seeded' }], loading: false, error: null });
  await settle();
  assert.equal(calls, 0);
});

test('useCollectionQuery does not fetch without a collection', async () => {
  let calls = 0;
  globalThis.fetch = (async () => { calls++; return Response.json([]); }) as never;
  const [sink] = await runInCache([() => useCollectionQuery(normalizeCollectionQuery(undefined))]);
  await settle();
  assert.equal(calls, 0);
  assert.deepEqual(sink!.value, { data: [], loading: false, error: null });
});

test('useCollectionQuery turns bad bodies into an empty list and failures into messages', async () => {
  const outcome = async (impl: () => Promise<Response>): Promise<CollectionResult> => {
    globalThis.fetch = impl as never;
    const [sink] = await runInCache([() => useCollectionQuery(query)]);
    await settle();
    return sink!.value;
  };
  assert.deepEqual((await outcome(async () => Response.json({ not: 'a list' }))).data, []);
  assert.equal((await outcome(async () => new Response('', { status: 503 }))).error, 'HTTP error! status: 503');
  assert.equal((await outcome(async () => { throw 'offline'; })).error, 'An error occurred');
});

// ------------------------------------------------------------ useVisibleInteractions

async function visible(options: { enabled?: boolean; on?: string } = {}) {
  const root = element('root');
  const hero = element('hero', root);
  const ran: string[] = [];
  const index = indexInteractions([
    { id: 'hero', settings: { interactions: { ix_once0001: { on: options.on ?? 'visible', do: [{ code: 'seen' }] } } } },
  ]);
  const props = {
    rootRef: { current: root as HTMLDivElement },
    tracker: createVisibleTracker(),
    enabled: options.enabled ?? true,
    index,
    idsRef: { current: new Set(['hero']) },
    platform: ((d: Document, host: Element, is: (id: string) => boolean) => ({
      ...browserPlatform(d, host, is),
      runCode: (code: string) => { ran.push(code); },
    })) as never,
    flows: {},
    vars: createVariableStore({}, { namespace: 'visible-test' }),
  };
  const { m } = await run(() => useVisibleInteractions(props));
  return { root, hero, ran, props, m };
}

test('a visible interaction runs once when its element enters the viewport', async () => {
  const v = await visible();
  const [observer] = FakeIntersectionObserver.all;
  assert.deepEqual([...observer.observed], [v.hero]);
  await observer.enter(v.hero, false);
  await observer.enter(v.root);
  assert.deepEqual(v.ran, []);
  await observer.enter(v.hero);
  await settle();
  await observer.enter(v.hero);
  await settle();
  assert.deepEqual(v.ran, ['seen']);
});

test('observed nodes follow the DOM and are released on unmount', async () => {
  const v = await visible();
  const [observer] = FakeIntersectionObserver.all;
  v.hero.remove();
  await settle();
  assert.equal(observer.observed.size, 0);
  const again = element('hero', v.root);
  await settle();
  assert.deepEqual([...observer.observed], [again]);
  await v.m.unmount();
  mounted.splice(mounted.indexOf(v.m), 1);
  assert.equal(observer.disconnected, true);
});

test('no observer is created when disabled or when nothing waits for visibility', async () => {
  await visible({ enabled: false });
  await visible({ on: 'click' });
  assert.equal(FakeIntersectionObserver.all.length, 0);
});
