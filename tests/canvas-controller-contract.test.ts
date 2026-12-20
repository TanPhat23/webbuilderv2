import { after, afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { QueryClient } from '@tanstack/react-query';
import { redirectModules } from './support/test-stub-modules';
import { act, cleanup, React, render } from './support/sidebar-dom-harness';
import type { FrameElement, HeadingElement } from '@webbuilder/site-runtime/types/elements/elements';

redirectModules({
  '@/features/auth/context/AuthContext': './test-auth-stub.ts',
  '@/features/auth/server/session': './test-auth-server-stub.ts',
  '@tanstack/react-start': './test-start-stub.ts',
  '@tanstack/react-router': './editor-router-stub.ts',
  sonner: './editor-logic-sonner-stub.ts',
});

const { toasts } = await import('./support/editor-logic-sonner-stub');
const { useCanvasController } = await import(
  '../apps/editor/src/features/editor/components/canvas/useCanvasController'
);
const { useElementStore } = await import('../apps/editor/src/features/editor/store/element-store');
const { useSelectionStore } = await import('../apps/editor/src/features/editor/store/selection-store');
const { useCanvasViewportStore, computeEffectiveZoom } = await import(
  '../apps/editor/src/features/editor/store/canvas-viewport-store'
);
const { usePickStore } = await import('../apps/editor/src/features/interactions/editing/pick-store');
const { PERMISSION_ERRORS } = await import('../apps/editor/src/utils/errors/errorToast');

type Options = Parameters<typeof useCanvasController>[0];
type Controller = ReturnType<typeof useCanvasController>;

const h = React.createElement;
const queryClient = new QueryClient();
const realRaf = globalThis.requestAnimationFrame;
const realCancelRaf = globalThis.cancelAnimationFrame;
const realElementsFromPoint = document.elementsFromPoint;

/** Animation frames run only when a test asks, so rAF loops cannot recurse. */
let frames = new Map<number, FrameRequestCallback>();
let nextFrame = 0;

async function runFrame(): Promise<void> {
  const due = [...frames.values()];
  frames = new Map();
  await act(() => {
    for (const callback of due) callback(0);
  });
}

beforeEach(() => {
  frames = new Map();
  globalThis.requestAnimationFrame = (callback) => {
    frames.set(++nextFrame, callback);
    return nextFrame;
  };
  globalThis.cancelAnimationFrame = (id) => void frames.delete(id);
  toasts.length = 0;
  useElementStore.getState().beginPage('proj-1', 'page-1', false);
  useElementStore.getState().setElements([], true);
  useSelectionStore.getState().clearSelection();
  useCanvasViewportStore.getState().resetViewport();
});

afterEach(async () => {
  await cleanup();
  usePickStore.getState().cancel();
  globalThis.requestAnimationFrame = realRaf;
  globalThis.cancelAnimationFrame = realCancelRaf;
  document.elementsFromPoint = realElementsFromPoint;
  useCanvasViewportStore.getState().resetViewport();
});

after(() => queryClient.clear());

function heading(id: string): HeadingElement {
  return { id, type: 'Heading', content: 'Title', pageId: 'page-1', styles: {}, tailwindStyles: '' };
}

function frame(id: string): FrameElement {
  return { id, type: 'Frame', content: '', pageId: 'page-1', styles: {}, tailwindStyles: '', elements: [] };
}

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) };
}

function addNode(parent: Element, attributes: Record<string, string>, box?: DOMRect): HTMLElement {
  const node = parent.ownerDocument.createElement('div');
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (box) node.getBoundingClientRect = () => box;
  parent.append(node);
  return node;
}

async function mountController(overrides: Partial<Options> = {}) {
  const siteRoot = addNode(document.body, { id: 'wb-site-root' }, rect(0, 0, 400, 600));
  const stageEl = addNode(document.body, { id: 'stage' }, rect(10, 20, 800, 600));
  let options: Options = {
    siteRoot,
    stageEl,
    iframeRef: { current: null },
    canEdit: true,
    canCreate: true,
    queryClient,
    projectId: 'proj-1',
    userId: 'user-1',
    ...overrides,
  };
  let current: Controller | undefined;
  function Host(props: Options): null {
    current = useCanvasController(props);
    return null;
  }
  const view = await render(h(Host, options));
  return {
    siteRoot,
    stageEl,
    controller: (): Controller => {
      assert.ok(current, 'controller not rendered');
      return current;
    },
    rerender: async (next: Partial<Options>) => {
      options = { ...options, ...next };
      await view.rerender(h(Host, options));
    },
    unmount: view.unmount,
  };
}

function press(target: EventTarget, init: Record<string, unknown> = {}) {
  const event = {
    button: 0,
    clientX: 5,
    clientY: 5,
    screenX: 100,
    screenY: 100,
    altKey: false,
    shiftKey: false,
    target,
    currentTarget: target,
    prevented: false,
    preventDefault() { event.prevented = true; },
    stopPropagation() {},
    ...init,
  };
  return event;
}

const asPointer = (event: object) => event as unknown as React.PointerEvent;
const asMouse = (event: object) => event as unknown as React.MouseEvent;
const asDrag = (event: object) => event as unknown as React.DragEvent;

function windowPointer(type: string, init: Record<string, number> = {}): void {
  const event = new Event(type, { bubbles: true, cancelable: true });
  for (const [name, value] of Object.entries({ button: 0, clientX: 0, clientY: 0, ...init })) {
    Object.defineProperty(event, name, { value });
  }
  window.dispatchEvent(event);
}

async function holdSpaceOverStage(stageEl: HTMLElement): Promise<void> {
  await act(() => {
    stageEl.dispatchEvent(new Event('pointerenter'));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }));
  });
}

const pan = () => {
  const { panX, panY } = useCanvasViewportStore.getState();
  return [panX, panY];
};

test('Space + press on the site pans by screen movement until release, without changing the selection', async () => {
  const canvas = await mountController();
  useSelectionStore.setState({ selectedElementId: 'kept' });
  await holdSpaceOverStage(canvas.stageEl);

  const down = press(canvas.siteRoot);
  await act(() => canvas.controller().siteHandlers.onPointerDown(asPointer(down)));
  assert.equal(down.prevented, true);
  await act(() => windowPointer('pointermove', { screenX: 130, screenY: 90 }));
  await act(() => windowPointer('pointermove', { screenX: 140, screenY: 95 }));
  assert.deepEqual(pan(), [40, -5]);

  await act(() => windowPointer('pointerup'));
  await act(() => windowPointer('pointermove', { screenX: 200, screenY: 200 }));
  assert.deepEqual(pan(), [40, -5]);
  assert.equal(useSelectionStore.getState().selectedElementId, 'kept');
});

test('Space + press on the stage pans, and key release or window blur ends Space mode', async () => {
  const canvas = await mountController();
  await holdSpaceOverStage(canvas.stageEl);

  await act(() => canvas.controller().stageHandlers.onPointerDown(asPointer(press(canvas.stageEl))));
  await act(() => windowPointer('pointermove', { screenX: 110, screenY: 120 }));
  await act(() => windowPointer('pointercancel'));
  assert.deepEqual(pan(), [10, 20]);

  for (const release of [
    () => document.body.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', code: 'Space', bubbles: true })),
    () => window.dispatchEvent(new Event('blur')),
  ]) {
    await holdSpaceOverStage(canvas.stageEl);
    await act(release);
    useSelectionStore.setState({ selectedElementId: 'selected' });
    await act(() => canvas.controller().stageHandlers.onPointerDown(asPointer(press(canvas.stageEl))));
    await act(() => windowPointer('pointermove', { screenX: 500, screenY: 500 }));
    assert.deepEqual(pan(), [10, 20], 'no pan after Space was released');
    assert.equal(useSelectionStore.getState().selectedElementId, undefined, 'the press deselects again');
  }
});

test('unmounting during a pan removes the pan listeners', async () => {
  const canvas = await mountController();
  await holdSpaceOverStage(canvas.stageEl);
  await act(() => canvas.controller().stageHandlers.onPointerDown(asPointer(press(canvas.stageEl))));
  await canvas.unmount();
  await act(() => windowPointer('pointermove', { screenX: 300, screenY: 300 }));
  assert.deepEqual(pan(), [0, 0]);
});

test('only Ctrl/Cmd + wheel zooms, anchored at the pointer when the stage and frame exist', async () => {
  const frameEl = addNode(document.body, {}, rect(60, 80, 400, 300)) as unknown as HTMLIFrameElement;
  const wheel = (init: WheelEventInit) =>
    new (window as unknown as { WheelEvent: typeof WheelEvent }).WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      ...init,
    });
  const snapshot = () => {
    const { manualZoom, panX, panY } = useCanvasViewportStore.getState();
    return { manualZoom, panX, panY };
  };
  const expected = (anchor?: { x: number; y: number }) => {
    useCanvasViewportStore.getState().resetViewport();
    useCanvasViewportStore.getState().zoomByWheel(-100, anchor);
    const result = snapshot();
    useCanvasViewportStore.getState().resetViewport();
    return result;
  };
  const anchored = expected({ x: 200 - 10, y: 150 - 20 });
  const unanchored = expected();
  assert.notDeepEqual(anchored, unanchored);
  useCanvasViewportStore.getState().resetViewport();

  const previewDoc = document.implementation.createHTMLDocument('preview');
  const siteRoot = addNode(previewDoc.body, { id: 'wb-site-root' });
  const canvas = await mountController({ siteRoot, iframeRef: { current: frameEl } });
  const plain = wheel({ deltaY: -100 });
  await act(() => canvas.stageEl.dispatchEvent(plain));
  assert.equal(plain.defaultPrevented, false);
  assert.equal(useCanvasViewportStore.getState().zoomMode, 'fit');

  const zooming = wheel({ deltaY: -100, ctrlKey: true, clientX: 200, clientY: 150 });
  await act(() => canvas.stageEl.dispatchEvent(zooming));
  assert.equal(zooming.defaultPrevented, true);
  assert.deepEqual(snapshot(), anchored);

  // A wheel inside the preview document reports frame-local, unzoomed coordinates
  // and scrolls the iframe vertically instead of shifting panY off-screen.
  useCanvasViewportStore.getState().resetViewport();
  const fitZoom = computeEffectiveZoom(useCanvasViewportStore.getState());
  const fromPreview = expected({ x: 60 - 10 + 140 * fitZoom, y: 80 - 20 + 70 * fitZoom });
  const scroller = previewDoc.scrollingElement ?? previewDoc.documentElement;
  scroller.scrollTop = 0;
  await act(() => siteRoot.dispatchEvent(wheel({ deltaY: -100, ctrlKey: true, clientX: 140, clientY: 70 })));
  assert.deepEqual(snapshot(), fromPreview);
  assert.equal(useCanvasViewportStore.getState().panY, 0);
  const expectedScrollTop = 70 * fitZoom * (1 / fitZoom - 1 / fromPreview.manualZoom);
  assert.ok(Math.abs(scroller.scrollTop - expectedScrollTop) < 1e-6, 'scrollTop anchors vertical zoom');

  // Rapid wheel ticks before React commits a new transform stay aligned with the
  // pre-render scale reported by frameEl.offsetWidth instead of compounding drift.
  useCanvasViewportStore.getState().resetViewport();
  useCanvasViewportStore.getState().setManualZoom(1);
  scroller.scrollTop = 0;
  Object.defineProperty(frameEl, 'offsetWidth', { value: 400, configurable: true });
  await act(() => {
    siteRoot.dispatchEvent(wheel({ deltaY: -150, ctrlKey: true, clientX: 200, clientY: 400 }));
    siteRoot.dispatchEvent(wheel({ deltaY: -150, ctrlKey: true, clientX: 200, clientY: 400 }));
  });
  const afterBurst = snapshot();
  const expectedBurstScrollTop = 400 * (1 - 1 / afterBurst.manualZoom);
  assert.equal(afterBurst.panY, 0);
  assert.ok(Math.abs(scroller.scrollTop - expectedBurstScrollTop) < 1e-6, 'burst scrollTop matches single exact jump');
  Object.defineProperty(frameEl, 'offsetWidth', { value: 0, configurable: true });

  useCanvasViewportStore.getState().resetViewport();
  await canvas.rerender({ iframeRef: { current: null } });
  await act(() => canvas.stageEl.dispatchEvent(wheel({ deltaY: -100, metaKey: true, clientX: 200, clientY: 150 })));
  assert.deepEqual(snapshot(), unanchored);
});

test('a press deselects on the backdrop only, for the primary button, with edit rights and outside pick mode', async () => {
  const canvas = await mountController();
  const child = addNode(canvas.stageEl, {});
  const selected = () => useSelectionStore.getState().selectedElementId;
  const sitePress = async (init?: Record<string, unknown>) => {
    await act(() => canvas.controller().siteHandlers.onPointerDown(asPointer(press(canvas.siteRoot, init))));
  };
  const stagePress = async (init?: Record<string, unknown>) => {
    await act(() => canvas.controller().stageHandlers.onPointerDown(asPointer(press(canvas.stageEl, init))));
  };
  useSelectionStore.setState({ selectedElementId: 'kept' });

  await sitePress({ button: 2 });
  await stagePress({ button: 1 });
  await stagePress({ target: child });
  await act(() => usePickStore.getState().start(() => {}));
  await sitePress();
  await act(() => usePickStore.getState().cancel());
  await canvas.rerender({ canEdit: false });
  await sitePress();
  await stagePress();
  assert.equal(selected(), 'kept');

  await canvas.rerender({ canEdit: true });
  await sitePress();
  assert.equal(selected(), undefined);
  useSelectionStore.setState({ selectedElementId: 'kept' });
  await stagePress();
  assert.equal(selected(), undefined);
});

test('hover follows the pointer, and holds still while text is being edited in the canvas', async () => {
  const canvas = await mountController();
  const node = addNode(canvas.siteRoot, { 'data-element-id': 'h1' });
  const hovered = () => useSelectionStore.getState().hoveredElementId;

  await act(() => canvas.controller().siteHandlers.onMouseOver(asMouse({ target: node })));
  assert.equal(hovered(), 'h1');
  await act(() => canvas.controller().siteHandlers.onMouseLeave());
  assert.equal(hovered(), undefined);

  const editor = addNode(canvas.siteRoot, { tabindex: '0' });
  Object.defineProperty(editor, 'isContentEditable', { value: true });
  editor.focus();
  await act(() => canvas.controller().siteHandlers.onMouseOver(asMouse({ target: node })));
  assert.equal(hovered(), undefined);
  useSelectionStore.setState({ hoveredElementId: 'kept' });
  await act(() => canvas.controller().siteHandlers.onMouseLeave());
  assert.equal(hovered(), 'kept');
});

test('double click selects without editing a container, refuses read-only users and ignores the backdrop', async () => {
  useElementStore.getState().setElements([frame('box'), heading('h1')], true);
  const canvas = await mountController();
  const box = addNode(canvas.siteRoot, { 'data-element-id': 'box' });
  const title = addNode(canvas.siteRoot, { 'data-element-id': 'h1' });
  const doubleClick = async (target: Element) => {
    const event = press(target);
    await act(() => canvas.controller().siteHandlers.onDoubleClick(asMouse(event)));
    return event.prevented;
  };

  assert.equal(await doubleClick(canvas.siteRoot), false);
  assert.equal(await doubleClick(box), true);
  assert.equal(useSelectionStore.getState().selectedElementId, 'box');
  assert.equal(useSelectionStore.getState().editingElementId, undefined);

  useSelectionStore.setState({ editingElementId: 'h1' });
  assert.equal(await doubleClick(title), false, 'native word selection inside the edited element');

  await canvas.rerender({ canEdit: false });
  useSelectionStore.getState().clearSelection();
  assert.equal(await doubleClick(title), true);
  assert.equal(useSelectionStore.getState().selectedElementId, undefined);
  assert.deepEqual(toasts.map((t) => t.message), [PERMISSION_ERRORS.cannotEdit]);
});

test('the context menu selects the shared section or element, and is suppressed over the backdrop', async () => {
  const canvas = await mountController();
  const section = addNode(canvas.siteRoot, { 'data-shared-section-id': 'shared-1' });
  const inside = addNode(section, { 'data-element-id': 'inner' });
  const contextMenu = async (target: Element) => {
    const event = press(target);
    await act(() => canvas.controller().siteHandlers.onContextMenu(asMouse(event)));
    return event.prevented;
  };

  assert.equal(await contextMenu(inside), false);
  assert.equal(useSelectionStore.getState().selectedElementId, 'shared-1');
  assert.equal(await contextMenu(canvas.siteRoot), true);
  assert.equal(useSelectionStore.getState().selectedElementId, 'shared-1');
});

function dataTransfer(entries: Record<string, string>): DataTransfer {
  return {
    types: Object.keys(entries),
    dropEffect: 'none',
    getData: (key: string) => entries[key.toLowerCase()] ?? '',
  } as unknown as DataTransfer;
}

test('drag over and leave track the drop target', async () => {
  const canvas = await mountController();
  document.elementsFromPoint = () => [canvas.siteRoot];
  const palette = dataTransfer({ elementtype: 'Text' });
  const over = async (transfer: DataTransfer) => {
    const event = press(canvas.siteRoot, { dataTransfer: transfer });
    await act(() => canvas.controller().siteHandlers.onDragOver(asDrag(event)));
    return event.prevented;
  };

  assert.equal(await over(palette), true);
  assert.deepEqual(canvas.controller().drop, { kind: 'root' });
  assert.equal(palette.dropEffect, 'copy');

  await act(() => canvas.controller().siteHandlers.onDragLeave(asDrag({ relatedTarget: canvas.siteRoot })));
  assert.deepEqual(canvas.controller().drop, { kind: 'root' }, 'moving within the site keeps the target');
  await act(() => canvas.controller().siteHandlers.onDragLeave(asDrag({ relatedTarget: document.body })));
  assert.equal(canvas.controller().drop, null);

  await over(palette);
  assert.equal(await over(dataTransfer({ 'text/uri-list': 'x' })), false);
  assert.equal(canvas.controller().drop, null);

  await canvas.rerender({ canCreate: false });
  assert.equal(await over(palette), false);
  assert.equal(canvas.controller().drop, null);
});

test('a root drop adds to the context page, and refuses a move payload or revoked create rights', async () => {
  useElementStore.setState({ activePage: undefined });
  const canvas = await mountController({ pageId: 'context-page' });
  document.elementsFromPoint = () => [canvas.siteRoot];
  const dragThenDrop = async (transfer: DataTransfer, between?: () => Promise<void>) => {
    await act(() => canvas.controller().siteHandlers.onDragOver(asDrag(press(canvas.siteRoot, { dataTransfer: transfer }))));
    await between?.();
    const event = press(canvas.siteRoot, { dataTransfer: transfer });
    await act(() => canvas.controller().siteHandlers.onDrop(asDrag(event)));
    assert.equal(canvas.controller().drop, null);
    return event.prevented;
  };

  assert.equal(await dragThenDrop(dataTransfer({ elementtype: 'Text' })), true);
  const [added] = useElementStore.getState().elements;
  assert.equal(added?.type, 'Text');
  assert.equal(added?.pageId, 'context-page');
  assert.equal(useSelectionStore.getState().selectedElementId, added?.id);

  await dragThenDrop(dataTransfer({ elementid: 'moved' }));
  assert.equal(useElementStore.getState().elements.length, 1);
  assert.equal(toasts.length, 0);

  useElementStore.getState().setElements([], true);
  await dragThenDrop(dataTransfer({ elementtype: 'Text' }), () => canvas.rerender({ canCreate: false }));
  assert.equal(useElementStore.getState().elements.length, 0);
  assert.deepEqual(toasts.map((t) => t.message), [PERMISSION_ERRORS.cannotAdd]);
});

test('a drop that throws is logged and still clears the drop target', async (t) => {
  const canvas = await mountController();
  document.elementsFromPoint = () => [canvas.siteRoot];
  const warn = t.mock.method(console, 'warn', () => {});
  const realAdd = useElementStore.getState().addElement;
  useElementStore.setState({ addElement: () => { throw new Error('rejected'); } });
  try {
    const transfer = dataTransfer({ elementtype: 'Text' });
    await act(() => canvas.controller().siteHandlers.onDragOver(asDrag(press(canvas.siteRoot, { dataTransfer: transfer }))));
    await act(() => canvas.controller().siteHandlers.onDrop(asDrag(press(canvas.siteRoot, { dataTransfer: transfer }))));
  } finally {
    useElementStore.setState({ addElement: realAdd });
  }
  assert.equal(warn.mock.calls[0]?.arguments[0], 'Failed to handle canvas drop');
  assert.equal(canvas.controller().drop, null);
});

/** An iframe stand-in whose 300px viewport sits over a 1000px document. */
function scrollingFrame() {
  const scroller = { scrollTop: 0, scrollHeight: 1000, clientHeight: 300 };
  const element = {
    contentDocument: { scrollingElement: scroller },
    getBoundingClientRect: () => rect(0, 0, 400, 300),
  } as unknown as HTMLIFrameElement;
  return { scroller, iframeRef: { current: element } };
}

test('a sidebar drag near the frame edge scrolls it and re-resolves the drop under the pointer', async () => {
  const { scroller, iframeRef } = scrollingFrame();
  useCanvasViewportStore.getState().setManualZoom(1);
  const canvas = await mountController({ iframeRef });
  let stack: Element[] = [canvas.siteRoot];
  document.elementsFromPoint = () => stack;
  const transfer = dataTransfer({ elementtype: 'Text' });

  await act(() => canvas.controller().siteHandlers.onDragOver(
    asDrag(press(canvas.siteRoot, { dataTransfer: transfer, clientX: 20, clientY: 295 })),
  ));
  assert.deepEqual(canvas.controller().drop, { kind: 'root' });

  // Scrolling brings an element under the stationary pointer.
  useElementStore.getState().setElements([heading('h1')], true);
  const node = addNode(canvas.siteRoot, { 'data-element-id': 'h1', 'data-element-type': 'Heading' }, rect(0, 280, 400, 40));
  stack = [node, canvas.siteRoot];
  await runFrame();
  await runFrame();
  assert.ok(scroller.scrollTop > 0);
  assert.equal(canvas.controller().drop?.kind, 'relative');

  await act(() => canvas.controller().siteHandlers.onDragEnd());
  const stopped = scroller.scrollTop;
  await runFrame();
  await runFrame();
  assert.equal(scroller.scrollTop, stopped);
});

test('moving an element near the frame edge scrolls it until the move ends', async () => {
  const { scroller, iframeRef } = scrollingFrame();
  useCanvasViewportStore.getState().setManualZoom(1);
  useElementStore.getState().setElements([heading('h1')], true);
  const canvas = await mountController({ iframeRef });
  const node = addNode(canvas.siteRoot, { 'data-element-id': 'h1', 'data-element-type': 'Heading' }, rect(0, 100, 400, 40));
  document.elementsFromPoint = () => [node, canvas.siteRoot];

  await act(() => canvas.controller().siteHandlers.onPointerDown(asPointer(press(node, { clientX: 20, clientY: 110 }))));
  await act(() => windowPointer('pointermove', { clientX: 60, clientY: 200 }));
  await runFrame();
  assert.equal(canvas.controller().session.kind, 'moving');
  await act(() => windowPointer('pointermove', { clientX: 60, clientY: 295 }));
  await runFrame();
  await runFrame();
  await runFrame();
  assert.ok(scroller.scrollTop > 0);

  await act(() => windowPointer('pointerup', { clientX: 60, clientY: 295 }));
  assert.equal(canvas.controller().session.kind, 'idle');
  const stopped = scroller.scrollTop;
  await runFrame();
  await runFrame();
  assert.equal(scroller.scrollTop, stopped);
});
