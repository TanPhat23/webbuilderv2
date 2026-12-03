import { act, byLabel, byText, cleanup, click, flush, render, React, type, $q, $$q } from './support/sidebar-dom-harness';
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const { SliderField, SpacingGroup } = await import('../apps/editor/src/features/editor/components/sidebar/configurations/_shared/SliderField');
const { ToggleGroupField, ToggleGroupMultiField } = await import('../apps/editor/src/features/editor/components/sidebar/configurations/_shared/ToggleGroupField');
const { ColorPickerField } = await import('../apps/editor/src/features/editor/components/sidebar/configurations/_shared/ColorPickerField');
const { FontFamilyPicker } = await import('../apps/editor/src/features/editor/components/sidebar/configurations/_shared/FontFamilyPicker');
const { TypographySection } = await import('../apps/editor/src/features/editor/components/sidebar/style/TypographySection');

const h = React.createElement;
const clients: QueryClient[] = [];
afterEach(async () => {
  await cleanup();
  for (const client of clients.splice(0)) client.clear();
});

const win = globalThis.window as unknown as { KeyboardEvent: typeof KeyboardEvent; HTMLElement: typeof HTMLElement };
async function keydown(el: Element, key: string) {
  await act(() => { el.dispatchEvent(new win.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); });
}
/** A controlled-component spy: records every value handed to onChange. */
function spy<T = unknown>() {
  const calls: T[] = [];
  return { calls, fn: (v: T) => { calls.push(v); } };
}

// ------------------------------------------------------------ SliderField

test('SliderField shows the bare number and appends the unit to what you type', async () => {
  const s = spy();
  const { container } = await render(h(SliderField, { label: 'Size', id: 'size', value: '16px', onChange: s.fn }));
  const input = $q<HTMLInputElement>(container, 'input[type="number"]');
  assert.equal(input.value, '16');
  assert.match(container.textContent!, /Size/);
  assert.match(container.textContent!, /px/);
  await type(input, '24');
  await type(input, '');
  assert.deepEqual(s.calls, ['24px', '0px']);
});

test('SliderField arrow keys step the value and keep the unit', async () => {
  const s = spy();
  const { container } = await render(h(SliderField, { label: 'Size', value: '16px', step: 2, onChange: s.fn }));
  await keydown($q(container, '[role="slider"]'), 'ArrowRight');
  assert.deepEqual(s.calls, ['18px']);
});

test('rawNumber and unitless sliders report plain values', async () => {
  const raw = spy();
  const a = await render(h(SliderField, { label: 'Z', value: 5, rawNumber: true, onChange: raw.fn }));
  const input = $q<HTMLInputElement>(a.container, 'input');
  assert.equal(input.value, '5');
  assert.doesNotMatch(a.container.textContent!, /px/);
  await keydown($q(a.container, '[role="slider"]'), 'ArrowRight');
  await type(input, '9');
  await type(input, '');
  assert.deepEqual(raw.calls, [6, 9, 0]);

  const unitless = spy();
  const b = await render(h(SliderField, { label: 'LH', value: undefined, unit: '', onChange: unitless.fn }));
  assert.equal($q<HTMLInputElement>(b.container, 'input').value, '');
  await keydown($q(b.container, '[role="slider"]'), 'ArrowRight');
  assert.deepEqual(unitless.calls, ['1']);
});

test('text mode passes the raw string through, and the slider can be hidden', async () => {
  const s = spy();
  const { container } = await render(h(SliderField, {
    label: 'Width', id: 'w', value: 'auto', allowTextInput: true, showSlider: false, showUnit: false, onChange: s.fn,
  }));
  const input = $q<HTMLInputElement>(container, 'input[type="text"]');
  assert.equal(input.value, 'auto');
  assert.equal(input.id, 'w', 'the input takes the id when there is no slider');
  assert.equal(container.querySelector('[role="slider"]'), null);
  assert.doesNotMatch(container.textContent!, /px/);
  await type(input, '50%');
  assert.deepEqual(s.calls, ['50%']);
});

test('SpacingGroup edits each side independently', async () => {
  const calls: [string, string][] = [];
  const { container } = await render(h(SpacingGroup, {
    label: 'Padding',
    values: { top: '1px', right: '2px', bottom: 3, left: undefined },
    onChange: (side: string, value: string) => { calls.push([side, value]); },
  }));
  const inputs = $$q<HTMLInputElement>(container, 'input[type="text"]');
  assert.deepEqual(inputs.map((i) => i.value), ['1px', '2px', '3', '']);
  await type(inputs[3], '5px');
  await type(inputs[0], '2em');
  assert.deepEqual(calls, [['left', '5px'], ['top', '2em']]);
});

// ------------------------------------------------------------ ToggleGroupField

const options = [
  { value: 'row', label: 'Row' },
  { value: 'col', label: 'Column', icon: h('svg') },
];

test('ToggleGroupField selects, and deselects the active option', async () => {
  const s = spy();
  const { container } = await render(h(ToggleGroupField, { label: 'Dir', value: 'row', options, onChange: s.fn }));
  await click(byLabel(container, 'Column'));
  await click(byLabel(container, 'Row'));
  assert.deepEqual(s.calls, ['col', undefined]);
});

test('ToggleGroupField can require a selection', async () => {
  const s = spy();
  const { container } = await render(h(ToggleGroupField, { label: 'Dir', value: 'row', allowDeselect: false, options, onChange: s.fn }));
  await click(byLabel(container, 'Row'));
  assert.deepEqual(s.calls, []);
});

test('the optional default entry is selected when unset and clears the value', async () => {
  const s = spy();
  const a = await render(h(ToggleGroupField, { label: 'Dir', value: undefined, includeDefault: true, defaultLabel: 'Auto', options, onChange: s.fn }));
  assert.equal(byLabel(a.container, 'Auto').getAttribute('data-state'), 'on');
  await a.rerender(h(ToggleGroupField, { label: 'Dir', value: 'row', includeDefault: true, defaultLabel: 'Auto', options, onChange: s.fn }));
  await click(byLabel(a.container, 'Auto'));
  assert.deepEqual(s.calls, [undefined]);
});

test('ToggleGroupMultiField accumulates and removes values', async () => {
  const s = spy<string[]>();
  const { container } = await render(h(ToggleGroupMultiField, { label: 'Deco', value: ['row'], options, onChange: s.fn }));
  await click(byLabel(container, 'Column'));
  await click(byLabel(container, 'Row'));
  assert.deepEqual(s.calls, [['row', 'col'], []]);
});

// ------------------------------------------------------------ ColorPickerField

const hexInput = (c: ParentNode) => c.querySelector<HTMLInputElement>('input[placeholder="#000000"]');

test('ColorPickerField only shows the custom row for non-token colours', async () => {
  const s = spy();
  const a = await render(h(ColorPickerField, { label: 'Fill', value: undefined, onChange: s.fn }));
  assert.equal(hexInput(a.container), null);
  await a.rerender(h(ColorPickerField, { label: 'Fill', value: '#ff0000', onChange: s.fn }));
  assert.equal(hexInput(a.container)!.value, '#ff0000');
  await a.rerender(h(ColorPickerField, { label: 'Fill', value: 'var(--card)', onChange: s.fn }));
  assert.equal(hexInput(a.container), null);
  assert.deepEqual(s.calls, [], 'syncing from props never calls onChange');
});

test('typed hex colours are accepted only while they remain valid', async () => {
  const s = spy();
  const { container } = await render(h(ColorPickerField, { label: 'Fill', value: '#', onChange: s.fn }));
  await type(hexInput(container)!, '#a1b');
  await type(hexInput(container)!, 'red');
  await type(hexInput(container)!, '#zz');
  assert.deepEqual(s.calls, ['#a1b']);
  assert.equal(hexInput(container)!.value, '#a1b');
});

test('the native colour input updates the hex field', async () => {
  const s = spy();
  const { container } = await render(h(ColorPickerField, { label: 'Fill', value: '#000000', onChange: s.fn }));
  await type($q<HTMLInputElement>(container, 'input[type="color"]'), '#00ff00');
  assert.deepEqual(s.calls, ['#00ff00']);
  assert.equal(hexInput(container)!.value, '#00ff00');
});

test('choosing from the colour menu emits a token, an empty custom value, or nothing', async () => {
  const s = spy();
  const { container } = await render(h(ColorPickerField, { label: 'Fill', value: undefined, onChange: s.fn }));
  const choose = async (text: string) => {
    await keydown($q(container, '[role="combobox"]'), 'ArrowDown');
    await flush(5);
    const option = $$q(document, '[role="option"]').find((o) => o.textContent!.trim() === text);
    assert.ok(option, `no option ${text}`);
    await keydown(option, 'Enter');
    await flush(5);
  };
  await choose('Primary');
  await choose('Custom');
  assert.ok(hexInput(container), 'custom reveals the hex row');
  await choose('Default');
  assert.deepEqual(s.calls, ['var(--primary)', '', undefined]);
});

// ------------------------------------------------------------ FontFamilyPicker

/** The virtual list sizes itself from clientWidth/Height, which are always 0 without layout. */
async function withLayout(run: () => Promise<void>) {
  const proto = win.HTMLElement.prototype;
  const originals = (['clientHeight', 'clientWidth'] as const).map(
    (name) => [name, Object.getOwnPropertyDescriptor(proto, name)] as const,
  );
  for (const [name] of originals) Object.defineProperty(proto, name, { configurable: true, get: () => 240 });
  try {
    await run();
  } finally {
    for (const [name, original] of originals) {
      if (original) Object.defineProperty(proto, name, original);
      else delete (proto as unknown as Record<string, unknown>)[name];
    }
  }
}
const items = () => $$q(document, '[cmdk-item]').map((i) => i.textContent!.trim());
const fonts = ['Inter', 'Lora', 'JetBrains Mono'];

test('FontFamilyPicker lists the fonts and reports the pick, closing itself', async () => {
  await withLayout(async () => {
    const s = spy();
    const { container } = await render(h(FontFamilyPicker, { value: 'Lora', fonts, onChange: s.fn }));
    const trigger = $q(container, '[role="combobox"]');
    assert.match(trigger.textContent!, /Lora/);
    await click(trigger);
    await flush(5);
    assert.deepEqual(items(), ['Default', ...fonts]);
    await click($$q(document, '[cmdk-item]')[1]);
    assert.deepEqual(s.calls, ['Inter']);
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
    await click(trigger);
    await flush(5);
    await click($$q(document, '[cmdk-item]')[0]);
    assert.deepEqual(s.calls, ['Inter', undefined]);
  });
});

test('FontFamilyPicker filters by name and says when nothing matches', async () => {
  await withLayout(async () => {
    const { container } = await render(h(FontFamilyPicker, { value: undefined, fonts, onChange: () => {} }));
    assert.match($q(container, '[role="combobox"]').textContent!, /Default/);
    await click($q(container, '[role="combobox"]'));
    await flush(5);
    const search = $q<HTMLInputElement>(document, 'input[placeholder="Search fonts…"]');
    await type(search, ' mono ');
    assert.deepEqual(items(), ['Default', 'JetBrains Mono']);
    await type(search, 'zzz');
    assert.match(document.body.textContent!, /No fonts found\./);
    assert.deepEqual(items(), []);
  });
});

// ------------------------------------------------------------ TypographySection

function styleProps(over: Record<string, unknown> = {}) {
  const log: unknown[][] = [];
  return {
    log,
    sp: {
      element: undefined, breakpoint: 'default', values: {}, inherited: {}, disabled: false,
      replace: (...a: unknown[]) => { log.push(['replace', ...a]); },
      set: (...a: unknown[]) => { log.push(['set', ...a]); },
      setMany: (...a: unknown[]) => { log.push(['setMany', ...a]); },
      clear: (...a: unknown[]) => { log.push(['clear', ...a]); },
      ...over,
    } as never,
  };
}
async function typography(sp: never) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  const view = await render(h(QueryClientProvider, { client }, h(TypographySection, { sp })));
  await flush(5);
  return view;
}

test('TypographySection aligns text and hides the advanced controls until asked', async () => {
  const { sp, log } = styleProps({ values: { textAlign: 'left' } });
  const { container } = await typography(sp);
  assert.equal(byLabel(container, 'Align left').getAttribute('aria-checked'), 'true');
  await click(byLabel(container, 'Align centre'));
  await click(byLabel(container, 'Align left'));
  assert.deepEqual(log, [['set', 'textAlign', 'center']], 're-clicking the active alignment is a no-op');
  const count = () => container.querySelectorAll('[role="combobox"]').length;
  const before = count();
  await click(byLabel(container, 'More text options'));
  assert.equal(count(), before + 7);
});

test('a breakpoint font override can be cleared, and inherited values show through', async () => {
  const base = await typography(styleProps({ values: { fontFamily: 'Inter' } }).sp);
  assert.equal(base.container.querySelector('[aria-label="Clear Font family override"]'), null);
  await cleanup();

  const { sp, log } = styleProps({ breakpoint: 'sm', values: { fontFamily: 'Inter' } });
  const override = await typography(sp);
  await click(byLabel(override.container, 'Clear Font family override'));
  assert.deepEqual(log, [['clear', ['fontFamily']]]);
  await cleanup();

  const inherited = await typography(styleProps({ breakpoint: 'sm', inherited: { fontFamily: 'Lora' } }).sp);
  assert.match(inherited.container.querySelector('[role="combobox"]')!.textContent!, /Lora/);
});
