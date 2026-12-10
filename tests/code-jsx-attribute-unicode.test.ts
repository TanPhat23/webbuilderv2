import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCode } from '../apps/editor/src/features/editor/lib/code/parseCode';
import { codeGenerator } from '../apps/editor/src/features/editor/lib/code/generator';
import type { EditorElement } from '../packages/site-runtime/src/types/global.type';

const source = `export default function Page() {
  return (
    <div>
      <input type="text" placeholder="Bạn muốn mua gì hôm nay?" />
      <img src="/a.png" alt="Ảnh đẹp" />
      <input type="text" placeholder={'say "hi" \\\\ bye'} />
    </div>
  );
}`;

async function roundTrip(code: string, elements: EditorElement[]) {
  const parsed = parseCode(code, elements, 'p', {});
  assert.ok(parsed.ok, parsed.ok ? '' : parsed.diagnostic.message);
  if (!parsed.ok) throw new Error('unreachable');
  const next = await codeGenerator.generateToJSX(parsed.elements, undefined, { tagIds: true, preamble: parsed.preamble });
  return { elements: parsed.elements, code: next };
}

function values(elements: EditorElement[]) {
  const [first, image, last] = (elements[0] as { elements: EditorElement[] }).elements;
  const placeholder = (el: EditorElement) => (el.settings as { placeholder?: string }).placeholder;
  return { placeholder: placeholder(first!), alt: image!.content, quoted: placeholder(last!) };
}

test('a code-only attribute holding a quote or backslash keeps its value and stays valid code', async () => {
  const code = `export default function Page() {
  return (
    <div>
      <p title={'say "hi"'} data-path={'a\\\\b'}>x</p>
    </div>
  );
}`;
  let state = await roundTrip(code, []);
  for (let i = 0; i < 2; i++) state = await roundTrip(state.code, state.elements);
  const p = (state.elements[0] as { elements: EditorElement[] }).elements[0]!;
  assert.deepEqual((p.settings as { codeProps?: string[] }).codeProps, [`title={"say \\"hi\\""}`, `data-path={"a\\\\b"}`]);
  assert.match(state.code, /title=\{['"]say \\?"hi\\?"['"]\}/);
});

test('non-ASCII attribute text survives repeated code round trips', async () => {
  let state = await roundTrip(source, []);
  assert.match(state.code, /placeholder="Bạn muốn mua gì hôm nay\?"/);
  assert.match(state.code, /alt="Ảnh đẹp"/);
  for (let i = 0; i < 3; i++) state = await roundTrip(state.code, state.elements);
  assert.deepEqual(values(state.elements), {
    placeholder: 'Bạn muốn mua gì hôm nay?',
    alt: 'Ảnh đẹp',
    quoted: 'say "hi" \\ bye',
  });
});
