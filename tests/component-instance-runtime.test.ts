import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement as h, doc, fire, mount, win, type Mounted } from './support/app-dom-harness';
import { parseCode } from '../apps/editor/src/features/editor/lib/code/parseCode';
import { compilePageRuntime } from '../apps/editor/src/features/editor/lib/code/compileRuntime';
import { resolveComponents, cloneComponentTree, readComponentInstance } from '../packages/site-runtime/src/projects/components';
import PreviewElementLoader from '../packages/site-runtime/src/preview/PreviewElementLoader';
import { ComponentRuntimesProvider } from '../packages/site-runtime/src/preview/ComponentRuntimesContext';
import type { EditorElement } from '../packages/site-runtime/src/types/global.type';

const CP = 'cp-toggle';
const PAGE = 'page-1';

const componentCode = `import { useState } from 'react';
export function ToggleBox({ label = 'Menu' }: { label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="box">
      <button type="button" onClick={() => setOpen((o) => !o)}>{label}</button>
      {open && <p className="panel">{label} is open</p>}
    </div>
  );
}`;

function compileComponent(): { master: EditorElement; compiledJs: string } {
  const parsed = parseCode(componentCode, [], CP, { isComponentPage: true, componentName: 'ToggleBox' });
  assert.ok(parsed.ok, parsed.ok ? '' : parsed.diagnostic.message);
  if (!parsed.ok) throw new Error('unreachable');
  const compiled = compilePageRuntime(parsed.runtimePreamble, parsed.elements);
  assert.ok(compiled.ok, compiled.ok ? '' : compiled.error);
  if (!compiled.ok) throw new Error('unreachable');
  return { master: parsed.elements[0]!, compiledJs: compiled.compiledJs };
}

function labelNode(master: EditorElement): string {
  const button = (master as { elements?: EditorElement[] }).elements!.find((e) => e.type === 'Button')!;
  return button.id;
}

function instance(id: string, master: EditorElement, label?: string): EditorElement {
  return {
    id,
    pageId: PAGE,
    type: master.type,
    content: '',
    styles: {},
    settings: {
      component: {
        pageId: CP,
        rootId: master.id,
        ...(label ? { overrides: { [labelNode(master)]: { text: label } } } : {}),
      },
    },
  } as unknown as EditorElement;
}

let mounted: Mounted | undefined;
afterEach(async () => {
  await mounted?.unmount();
  mounted = undefined;
});

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const buttons = () => [...doc.querySelectorAll('button')];
const panels = () => [...doc.querySelectorAll('.panel')].map((p) => p.textContent);

async function renderInstances() {
  const { master, compiledJs } = compileComponent();
  const elements = resolveComponents([instance('i-1', master), instance('i-2', master, 'Cart')], [master], new Set([CP]));
  mounted = await mount(
    h(ComponentRuntimesProvider, { value: { compiled: { [CP]: compiledJs }, isPreview: true } },
      h(PreviewElementLoader, { elements })),
  );
  await settle();
}

test('a resolved instance carries its master and prop values', () => {
  const { master } = compileComponent();
  const [a, b] = resolveComponents([instance('i-1', master), instance('i-2', master, 'Cart')], [master], new Set([CP]));
  assert.deepEqual(readComponentInstance(a!), { pageId: CP, rootId: master.id, props: { label: 'Menu' } });
  assert.deepEqual(readComponentInstance(b!)?.props, { label: 'Cart' });
});

test("a component instance runs its master's state", async () => {
  await renderInstances();
  assert.deepEqual(panels(), []);
  await fire(buttons()[0]!, new win.MouseEvent('click', { bubbles: true }));
  await settle();
  assert.deepEqual(panels(), ['Menu is open']);
});

test('each instance keeps its own state and props', async () => {
  await renderInstances();
  await fire(buttons()[1]!, new win.MouseEvent('click', { bubbles: true }));
  await settle();
  assert.deepEqual(panels(), ['Cart is open']);
  await fire(buttons()[0]!, new win.MouseEvent('click', { bubbles: true }));
  await settle();
  assert.deepEqual(panels(), ['Menu is open', 'Cart is open']);
});

test('detaching an instance does not keep the runtime marker', () => {
  const { master } = compileComponent();
  const [resolved] = resolveComponents([instance('i-1', master)], [master], new Set([CP]));
  const copy = cloneComponentTree(resolved!, PAGE);
  assert.equal(readComponentInstance(copy), undefined);
});
