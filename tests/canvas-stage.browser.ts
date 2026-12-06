import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type ViteDevServer } from 'vite';
import { chromium, type Browser, type Page } from '@playwright/test';
import { createHarnessConfig } from './harness/harness.config';
import './harness/api';

let server: ViteDevServer;
let browser: Browser;
let baseUrl: string;
const errors: string[] = [];

before(async () => {
  server = await createServer(createHarnessConfig({ port: 0 }));
  await server.listen();
  baseUrl = server.resolvedUrls!.local[0]!;
  browser = await chromium.launch({ headless: true });
});

after(async () => {
  await browser?.close();
  await server?.close();
});

interface OpenOptions { readonly width?: number; readonly height?: number; readonly scenario?: 'canvas' | 'context-menu' | 'edge-card' }

async function openStage(options: OpenOptions = {}): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.on('pageerror', (error) => { errors.push(String(error)); console.error('PAGE ERROR', error); });
  page.on('console', (msg) => { if (msg.type() === 'error') console.error('CONSOLE ERROR', msg.text()); });
  page.setDefaultTimeout(8000);
  const query = new URLSearchParams({ scenario: options.scenario ?? 'canvas', w: String(options.width ?? 800), h: String(options.height ?? 700) });
  await page.goto(`${baseUrl}?${query}`);
  await page.locator('#preview-iframe').waitFor();
  await page.frameLocator('#preview-iframe').locator(options.scenario === 'edge-card' ? '[data-element-id="caption"]' : '[data-element-id="text-1"]').waitFor();
  return page;
}

const setPreset = (page: Page, preset: 'mobile' | 'tablet' | 'desktop'): Promise<void> =>
  page.evaluate((p) => window.__harness!.stores.viewport.getState().setPreset(p), preset);
const viewportState = (page: Page) =>
  page.evaluate(() => {
    const { frameWidthPx, preset, zoomMode } = window.__harness!.stores.viewport.getState();
    return { frameWidthPx, preset, zoomMode };
  });
const selectedId = (page: Page): Promise<string | undefined> =>
  page.evaluate(() => window.__harness!.stores.selection.getState().selectedElementId);
const editingId = (page: Page): Promise<string | undefined> =>
  page.evaluate(() => window.__harness!.stores.selection.getState().editingElementId);
const textColor = (page: Page, id: string): Promise<string> =>
  text(page, id).evaluate((el) => getComputedStyle(el).color);
const text = (page: Page, id: string) => page.frameLocator('#preview-iframe').locator(`[data-element-id="${id}"]`);
const frameWidth = (page: Page): Promise<number> =>
  page.locator('#preview-iframe').evaluate((el) => (el as HTMLIFrameElement).contentWindow!.innerWidth);

const STAGE_GUTTER_PX = 64;
const fitZoom = (frame: number, stage: number): number => Math.min(1, (stage - STAGE_GUTTER_PX) / frame);

test('1. iframe hosts #wb-site-root with portaled elements and its own style elements, no host stylesheets', async () => {
  const page = await openStage();
  const report = await page.locator('#preview-iframe').evaluate((el) => {
    const doc = (el as HTMLIFrameElement).contentDocument!;
    const head = doc.head;
    return {
      root: !!doc.getElementById('wb-site-root'),
      portaled: ['section', 'frame', 'text-1', 'text-2'].map((id) => !!doc.getElementById('wb-site-root')!.querySelector(`[data-element-id="${id}"]`)),
      styleIds: Array.from(head.querySelectorAll('style:not([data-element-style-id])')).map((s) => s.id),
      elementStyleIds: Array.from(head.querySelectorAll('style[data-element-style-id]')).map((s) => s.getAttribute('data-element-style-id')),
      links: head.querySelectorAll('link').length,
      hostMarkedStyles: head.querySelectorAll('style[data-vite-dev-id]').length,
      elementCss: Array.from(head.querySelectorAll('style[data-element-style-id]')).map((s) => s.textContent ?? '').join('\n'),
      themeCss: doc.getElementById('wb-theme-css')!.textContent ?? '',
      projectCss: doc.getElementById('wb-project-css')!.textContent ?? '',
    };
  });
  assert.equal(report.root, true);
  assert.deepEqual(report.portaled, [true, true, true, true]);
  for (const id of ['wb-tailwind-css', 'wb-element-styles', 'wb-theme-css', 'wb-project-css', 'wb-canvas-interaction-css']) assert.ok(report.styleIds.includes(id), `#${id} present`);
  assert.equal(report.styleIds.length, 6, 'only the inline reset plus the five managed base style elements');
  assert.match(report.themeCss, /--primary:/);
  assert.ok(report.elementStyleIds.length > 0, 'styled elements receive split per-element style tags');
  assert.equal(report.links, 0, 'no <link> stylesheets copied');
  assert.equal(report.hostMarkedStyles, 0, 'no host (vite-injected) styles copied');
  assert.match(report.elementCss, /@media \(min-width: 768px\)/);
  assert.match(report.projectCss, /frame-marker/);
  assert.equal(await page.evaluate(() => document.querySelector('[data-element-id="text-1"]') === null), true, 'site elements are not in the parent DOM');
  await page.close();
});

test('2. presets keep one iframe element and the md @media rule follows the iframe width', async () => {
  const page = await openStage();
  await page.locator('#preview-iframe').evaluate((el) => { (el as unknown as Record<string, unknown>).__mark = 'same-iframe'; });
  const sameIframe = (): Promise<unknown> => page.locator('#preview-iframe').evaluate((el) => (el as unknown as Record<string, unknown>).__mark);
  const observed: Record<string, { width: number; color: string; columns: number }> = {};
  for (const preset of ['desktop', 'mobile', 'tablet'] as const) {
    await setPreset(page, preset);
    await page.waitForFunction((expected) => document.querySelector<HTMLIFrameElement>('#preview-iframe')!.contentWindow!.innerWidth === expected, { mobile: 375, tablet: 768, desktop: 1440 }[preset]);
    assert.equal(await sameIframe(), 'same-iframe', `iframe survives the ${preset} preset`);
    assert.equal(await page.locator('iframe').count(), 1);
    const columns = await page.frameLocator('#preview-iframe').locator('[data-element-id="frame"]').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
    observed[preset] = { width: await frameWidth(page), color: await textColor(page, 'text-1'), columns };
  }
  // Responsive styles are mobile-first (min-width), so md applies from 768px up.
  assert.equal(observed.mobile!.color, 'rgb(255, 0, 0)');
  assert.equal(observed.mobile!.columns, 1);
  assert.equal(observed.tablet!.color, 'rgb(0, 0, 255)');
  assert.equal(observed.tablet!.columns, 2);
  assert.equal(observed.desktop!.color, 'rgb(0, 0, 255)', 'min-width rules also apply above tablet');
  assert.equal(await sameIframe(), 'same-iframe');
  await page.close();
});

test('3. fit zoom scales the 1440 frame into a narrower stage', async (t) => {
  const page = await openStage({ width: 800 });
  const expectedZoom = fitZoom(1440, 800);
  assert.ok(expectedZoom < 1);
  const box = await page.locator('#preview-iframe').boundingBox();
  assert.ok(box);
  assert.ok(Math.abs(box.width - 1440 * expectedZoom) <= 1, `iframe width ${box.width} vs ${1440 * expectedZoom}`);
  t.diagnostic(`zoom ${expectedZoom.toFixed(4)} iframe width ${box.width.toFixed(2)}`);
  assert.equal(await frameWidth(page), 1440, 'inner viewport stays at the preset width');
  await page.close();
});

test('4. click selects, double click edits, Escape leaves editing, Backspace never deletes the element', async () => {
  const page = await openStage();
  const target = text(page, 'text-1');
  await target.click();
  assert.equal(await selectedId(page), 'text-1');
  assert.equal(await page.locator('[data-selection-outline]').count(), 1, 'selection box is drawn in the parent DOM');
  assert.equal(await page.locator('#preview-iframe').evaluate((el) => (el as HTMLIFrameElement).contentDocument!.querySelectorAll('[data-selection-outline]').length), 0, 'and not inside the iframe');
  assert.equal(await editingId(page), undefined);

  await target.dblclick();
  assert.equal(await editingId(page), 'text-1');
  await page.waitForFunction(() => document.querySelector<HTMLIFrameElement>('#preview-iframe')!.contentDocument!.querySelector('[data-element-id="text-1"]')!.getAttribute('contenteditable') === 'true');

  await page.keyboard.press('Escape');
  assert.equal(await editingId(page), undefined, 'Escape leaves editing');
  assert.equal(await selectedId(page), 'text-1', 'the element stays selected');
  assert.notEqual(await target.getAttribute('contenteditable'), 'true');

  await target.dblclick();
  assert.equal(await editingId(page), 'text-1');
  for (let i = 0; i < 3; i += 1) await page.keyboard.press('Backspace');
  assert.equal(await text(page, 'text-1').count(), 1, 'element is still rendered');
  const stillStored = await page.evaluate(() => {
    const ids: string[] = [];
    const queue = [...window.__harness!.getElements()] as Array<{ id: string; elements?: unknown[] }>;
    for (let node = queue.shift(); node; node = queue.shift()) {
      ids.push(node.id);
      queue.push(...((node.elements ?? []) as typeof queue));
    }
    return ids;
  });
  assert.ok(stillStored.includes('text-1'), 'element is still in the store');
  assert.equal(await editingId(page), 'text-1', 'still editing after Backspace');
  await page.close();
});

test('5. the parent-DOM selection box matches the projected element rect at the fit zoom', async (t) => {
  const page = await openStage({ width: 800 });
  await text(page, 'text-2').click();
  assert.equal(await selectedId(page), 'text-2');
  const outline = page.locator('[data-selection-outline]');
  await outline.waitFor();
  const projected = await page.locator('#preview-iframe').evaluate((el, id) => {
    const iframe = el as HTMLIFrameElement;
    const frameBox = iframe.getBoundingClientRect();
    const zoom = frameBox.width / iframe.contentWindow!.innerWidth;
    const r = iframe.contentDocument!.querySelector(`[data-element-id="${id}"]`)!.getBoundingClientRect();
    return { left: frameBox.left + r.left * zoom, top: frameBox.top + r.top * zoom, width: r.width * zoom, height: r.height * zoom };
  }, 'text-2');
  const box = await outline.boundingBox();
  assert.ok(box);
  t.diagnostic(`outline ${JSON.stringify(box)} projected ${JSON.stringify(projected)}`);
  for (const key of ['left', 'top', 'width', 'height'] as const) {
    const actual = key === 'left' ? box.x : key === 'top' ? box.y : box[key];
    assert.ok(Math.abs(actual - projected[key]) <= 2, `${key}: outline ${actual} vs projected ${projected[key]}`);
  }
  await page.close();
});

test('6. dragging a width scrub handle changes the frame width', async (t) => {
  const page = await openStage({ width: 800 });
  const before = (await viewportState(page)).frameWidthPx;
  const handle = page.locator('[data-width-handle="right"]');
  const box = await handle.boundingBox();
  assert.ok(box);
  const startX = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const zoom = fitZoom(1440, 800);
  await page.mouse.move(startX, y);
  await page.mouse.down();
  await page.mouse.move(startX - 60, y, { steps: 6 });
  await page.mouse.up();
  const after = await viewportState(page);
  t.diagnostic(`frame width ${before} -> ${after.frameWidthPx}`);
  assert.ok(after.frameWidthPx < before, `width shrank: ${before} -> ${after.frameWidthPx}`);
  assert.ok(Math.abs(after.frameWidthPx - (before - Math.round((60 * 2) / zoom))) <= 4, `width ${after.frameWidthPx} tracks the pointer`);
  assert.equal(after.preset, 'custom');
  assert.equal(await frameWidth(page), after.frameWidthPx, 'iframe viewport follows');
  await page.close();
});

test('7. right-clicking a Text shows the machine-readable menu and Shift+F10 reopens it at the element', async (t) => {
  const page = await openStage({ scenario: 'context-menu' });
  const menu = page.locator('[role="menu"]');
  const target = text(page, 'text-1');

  await target.click({ button: 'right' });
  await menu.waitFor();
  assert.equal(await selectedId(page), 'text-1', 'right-click selects the element');
  assert.equal(await menu.getAttribute('aria-label'), 'Actions for Text');
  for (const action of ['copy', 'cut', 'paste', 'ask-ai', 'copy-for-agent', 'delete']) {
    assert.equal(await menu.locator(`[data-action="${action}"]`).count(), 1, `data-action=${action}`);
  }
  assert.equal(await menu.locator('[data-action="delete"]').getAttribute('aria-keyshortcuts'), 'Delete');
  assert.match((await menu.locator('[data-action="copy"]').getAttribute('aria-keyshortcuts')) ?? '', /^(Control|Meta)\+C$/);
  assert.equal(await page.evaluate(() => document.querySelector('[role="menu"]')!.ownerDocument === document), true, 'menu is in the editor document, not the iframe');

  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'detached' });
  await target.click();
  assert.equal(await selectedId(page), 'text-1');
  await page.keyboard.press('Shift+F10');
  await menu.waitFor();
  const centre = await page.locator('#preview-iframe').evaluate((el, id) => {
    const iframe = el as HTMLIFrameElement;
    const frameBox = iframe.getBoundingClientRect();
    const zoom = frameBox.width / iframe.contentWindow!.innerWidth;
    const r = iframe.contentDocument!.querySelector(`[data-element-id="${id}"]`)!.getBoundingClientRect();
    return { x: frameBox.left + (r.left + r.width / 2) * zoom, y: frameBox.top + (r.top + r.height / 2) * zoom };
  }, 'text-1');
  const box = await menu.boundingBox();
  assert.ok(box);
  t.diagnostic(`menu ${JSON.stringify(box)} element centre ${JSON.stringify(centre)}`);
  assert.ok(Math.abs(box.x - centre.x) <= 8 && Math.abs(box.y - centre.y) <= 8, 'menu opens at the element centre');
  await page.close();
});

const hoveredId = (page: Page): Promise<string | undefined> =>
  page.evaluate(() => window.__harness!.stores.selection.getState().hoveredElementId);
const SELECT_PARENT = '[data-action="select-parent"]';

test('8. edge-to-edge card: the label Select parent button climbs to each ancestor and is gone at the root', async () => {
  const page = await openStage({ scenario: 'edge-card' });
  const caption = text(page, 'caption');
  const [captionBox, cardBox] = await Promise.all([caption.boundingBox(), text(page, 'card').boundingBox()]);
  assert.ok(captionBox && cardBox);
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    assert.ok(Math.abs(captionBox[key] - cardBox[key]) <= 1, `the child fills its parent (${key}: ${captionBox[key]} vs ${cardBox[key]})`);
  }

  await caption.click();
  assert.equal(await selectedId(page), 'caption', 'clicking only ever reaches the innermost element');
  const button = page.locator(SELECT_PARENT);
  assert.equal(await button.count(), 1);
  assert.equal(await button.getAttribute('aria-label'), 'Select parent');
  assert.equal(await button.getAttribute('title'), 'Select parent (Esc)');
  const before = JSON.stringify(await page.evaluate(() => window.__harness!.getElements()));

  for (const expected of ['cover', 'card', 'section']) {
    await button.click();
    assert.equal(await selectedId(page), expected);
    await page.waitForFunction((id) => document.querySelector('[data-selection-outline]') !== null && window.__harness!.getSelection().selectedElementId === id, expected);
  }
  assert.equal(await page.locator(SELECT_PARENT).count(), 0, 'a page root has no parent to select');
  assert.equal(JSON.stringify(await page.evaluate(() => window.__harness!.getElements())), before, 'no drag or edit happened');
  await page.close();
});

test('9. edge-to-edge card: right-click > Select layer lists the ancestors and picking one selects it, with a hover preview', async () => {
  const page = await openStage({ scenario: 'edge-card' });
  const menu = page.locator('[role="menu"]').first();
  await text(page, 'caption').click({ button: 'right' });
  await menu.waitFor();
  assert.equal(await selectedId(page), 'caption');
  const trigger = menu.locator('[data-action="select-layer"]');
  assert.equal(await trigger.count(), 1);
  assert.equal(await menu.locator('[role="menuitem"]').first().getAttribute('data-action'), 'select-layer', 'first entry of the menu');

  await trigger.click();
  const items = page.locator('[data-action^="select-layer-"]');
  await items.first().waitFor();
  assert.deepEqual(await items.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-action'))), [
    'select-layer-caption', 'select-layer-cover', 'select-layer-card', 'select-layer-section',
  ]);
  assert.deepEqual(await items.evaluateAll((nodes) => nodes.map((n) => (n.textContent ?? '').trim())), [
    'Text "Cardamom Kouign-Amann"', 'Frame', 'Frame', 'Section "Menu"',
  ]);
  assert.equal(await page.locator('[data-action="select-layer-caption"]').getAttribute('data-current'), 'true');

  await page.locator('[data-action="select-layer-card"]').hover();
  await page.waitForFunction(() => window.__harness!.getSelection().hoveredElementId === 'card');
  assert.equal(await selectedId(page), 'caption', 'hovering previews without selecting');
  await page.locator('[data-action="select-layer-cover"]').hover();
  await page.waitForFunction(() => window.__harness!.getSelection().hoveredElementId === 'cover');
  assert.equal(await hoveredId(page), 'cover');

  await page.locator('[data-action="select-layer-card"]').click();
  await menu.waitFor({ state: 'detached' });
  assert.equal(await selectedId(page), 'card');
  await page.close();
});

test('10. edge-to-edge card: Ctrl+click climbs one level per click and never starts a drag', async () => {
  const page = await openStage({ scenario: 'edge-card' });
  const caption = text(page, 'caption');
  await caption.click({ modifiers: ['Control'] });
  assert.equal(await selectedId(page), 'caption', 'nothing selected yet: a plain click');
  const before = JSON.stringify(await page.evaluate(() => window.__harness!.getElements()));
  for (const expected of ['cover', 'card', 'section', 'section']) {
    await caption.click({ modifiers: ['Control'] });
    assert.equal(await selectedId(page), expected);
  }
  assert.equal(JSON.stringify(await page.evaluate(() => window.__harness!.getElements())), before, 'no element moved');

  await caption.click();
  assert.equal(await selectedId(page), 'caption', 'a plain click goes back to the innermost element');
  await caption.click({ modifiers: ['Alt'] });
  assert.equal(await selectedId(page), 'cover', 'Alt+click still selects the parent of the clicked element');
  await page.close();
});

test('11. inspector highlight draws overlay, badge, and scrolls element into view on locate', async () => {
  const page = await openStage({ width: 800, height: 500 });
  // Push text-2 below the fold inside the iframe to verify scroll-into-view on locate.
  await page.evaluate(() => {
    const iframe = document.getElementById('preview-iframe') as HTMLIFrameElement;
    const spacer = iframe.contentDocument!.createElement('div');
    spacer.style.height = '1800px';
    iframe.contentDocument!.getElementById('wb-site-root')!.prepend(spacer);
    window.__harness!.stores.selection.getState().setHighlightedElement({
      id: 'text-2',
      label: 'Nav Work',
      mode: 'locate',
      scrollNonce: Date.now(),
    });
  });

  const outline = page.locator('[data-inspector-highlight-outline]');
  const badge = page.locator('[data-inspector-highlight-badge]');
  await outline.waitFor({ timeout: 5000 });
  await badge.waitFor({ timeout: 5000 });
  assert.equal(await badge.textContent(), 'Nav Work');

  const box = await outline.boundingBox();
  assert.ok(box && box.width > 0 && box.height > 0, 'highlight outline has non-zero geometry');
  const scrolledY = await page.evaluate(() => {
    const iframe = document.getElementById('preview-iframe') as HTMLIFrameElement;
    return iframe.contentWindow!.scrollY;
  });
  assert.ok(scrolledY > 0, `expected iframe to scroll down (scrollY=${scrolledY})`);
  await page.close();
});
