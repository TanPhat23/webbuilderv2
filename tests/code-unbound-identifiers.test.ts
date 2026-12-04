import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseExpression } from '@babel/parser';
import { parseCode } from '../apps/editor/src/features/editor/lib/code/parseCode';
import { findUnboundIdentifier } from '../apps/editor/src/features/editor/lib/code/normalize/unboundIdentifiers';

/** The name of the first reference in `source` that nothing binds, or null. */
function unbound(source: string, ...allowed: string[]): string | null {
  const node = parseExpression(source, {
    sourceType: 'module',
    plugins: ['typescript', 'jsx', 'decoratorAutoAccessors'],
  });
  return findUnboundIdentifier(node, new Set(allowed))?.name ?? null;
}

function expectAll(cases: ReadonlyArray<readonly [source: string, expected: string | null, ...allowed: string[]]>): void {
  for (const [source, expected, ...allowed] of cases) {
    assert.equal(unbound(source, ...allowed), expected, `${source}  [allowed: ${allowed.join(', ')}]`);
  }
}

test('references are reported in source order, and member names are not references', () => {
  expectAll([
    ['a', 'a'],
    ['a', null, 'a'],
    ['[x, y]', 'x'],
    ['[x, y]', 'y', 'x'],
    ['a.b.c', null, 'a'],
    ['a[b]', 'b', 'a'],
    ['a?.b', null, 'a'],
    ['a?.[b]', 'b', 'a'],
  ]);
});

test('types are ignored, and type wrappers are looked through', () => {
  expectAll([
    ['value as Missing', 'value'],
    ['value satisfies Missing', null, 'value'],
    ['value!', 'value'],
    ['make<Missing>', 'make'],
    ['(x: Missing): Gone => x', null],
    ['<T,>(x: T) => x as T', null],
    ['() => { interface Shape { a: Missing } type Alias = Gone; enum Kind { A } }', null],
    ['class { constructor(private p = q) {} }', 'q'],
    ['class { constructor(readonly p: Missing) { p } }', null],
  ]);
});

test('object and class keys are references only when computed', () => {
  expectAll([
    ['({ k: v })', 'v'],
    ['({ [k]: 1 })', 'k'],
    ['({ [k]: v })', 'v', 'k'],
    ['({ m(p) { return p } })', null],
    ['({ [k](p) { return p } })', 'k'],
    ['class { p = q }', 'q'],
    ['class { [r] = 1 }', 'r'],
    ['class { [r](p) { return p } }', 'r'],
    ['class { accessor p = q }', 'q'],
    ['class { p }', null],
    ['class { #x = 1; read() { return this.#x } }', null],
  ]);
});

test('functions bind their parameters, their own name and destructuring defaults left to right', () => {
  expectAll([
    ['(a, b = a) => b', null],
    ['(a = b, b) => a', 'b'],
    ['({ [k]: v }) => v', 'k'],
    ['({ [k]: v }) => v', null, 'k'],
    ['({ a: { b = c } = d }) => b', 'd'],
    ['([a, , ...rest]) => [a, rest]', null],
    ['({ a, ...others }) => others', null],
    ['(...args) => args', null],
    ['function self() { return self }', null],
    ['() => { function f(p) { return p } return p }', 'p'],
  ]);
});

test('classes check the superclass outside their own scope and bind their name inside', () => {
  expectAll([
    ['class A extends B {}', 'B'],
    ['class A extends A {}', 'A'],
    ['class A { make() { return A } }', null],
    ['() => { class Inner {} return Inner }', null],
  ]);
});

test('blocks hoist functions, classes and var, but not let or const', () => {
  expectAll([
    ['() => { g(); function g() {} }', null],
    ['() => { new C(); class C {} }', null],
    ['() => { x; var x }', null],
    ['() => { y; const y = 1 }', 'y'],
    ['() => { const a = 1, b = a; return b }', null],
    ['() => { const a = b, b = 1 }', 'b'],
    ['() => { const c = c }', 'c'],
    ['() => { const { [k]: v } = source }', 'source'],
    ['() => { const { [k]: v } = source }', 'k', 'source'],
    ['() => { { let z = 1 } return z }', 'z'],
  ]);
});

test('catch clauses bind their parameter', () => {
  expectAll([
    ['() => { try {} catch ({ message }) { return message } }', null],
    ['() => { try {} catch { return z } }', 'z'],
    ['() => { try {} catch (e) {} return e }', 'e'],
  ]);
});

test('for loops scope their declarations to the loop', () => {
  expectAll([
    ['() => { for (let i = 0; i < n; i++) {} }', 'n'],
    ['() => { for (let i = start; ; ) {} }', 'start'],
    ['() => { for (j = 0; ; ) {} }', 'j'],
    ['() => { for (; k; ) {} }', 'k'],
    ['() => { for (; ; m++) {} }', 'm'],
    ['() => { for (;;) { body } }', 'body'],
    ['() => { for (let i = 0; ; ) {} return i }', 'i'],
    ['() => { for (const x of xs) x }', 'xs'],
    ['() => { for (const x of x) {} }', 'x'],
    ['() => { for (const key in table) key }', 'table'],
    ['() => { for (item of list) {} }', 'item', 'list'],
    ['() => { for (const x of list) x; return x }', 'x', 'list'],
  ]);
});

test('labels, JSX names and meta properties are not references', () => {
  expectAll([
    ['() => { loop: for (;;) { if (1) break loop; continue loop } }', null],
    ['<Panel.Row data:kind="a">{v}</Panel.Row>', 'v'],
    ['<div title={y} />', 'y'],
    ['() => import.meta.url', null],
    ['function () { return new.target }', null],
  ]);
});

test('switch cases share one block scope, and only the discriminant is outside it', () => {
  expectAll([
    ['() => { switch (1) { case 1: const y = 2; return y } }', null],
    ['() => { switch (1) { case 1: const y = 2; break; case 2: return y } }', null],
    ['() => { switch (1) { case 1: log(); break; default: function log() {} } }', null],
    ['() => { switch (1) { case 1: new Row(); break; default: class Row {} } }', null],
    ['() => { switch (kind) {} }', 'kind'],
    ['() => { switch (y) { case 1: const y = 2 } }', 'y'],
    ['() => { switch (1) { case wanted: break } }', 'wanted'],
    ['() => { switch (1) { case 1: y; const y = 2 } }', 'y'],
    ['() => { switch (1) { case 1: const y = 2 } return y }', 'y'],
  ]);
});

test('class static blocks and private methods have scopes of their own', () => {
  expectAll([
    ['class { static { const s = 1; s } }', null],
    ['class { static { run(); function run() {} } }', null],
    ['class A { static { A.ready = init } }', 'init'],
    ['class { static { const s = 1 } read() { return s } }', 's'],
    ['class { #add(step) { return step } }', null],
    ['class { static #add(a, b = a) { return b } }', null],
    ['class { #add(step = fallback) { return step } }', 'fallback'],
    ['class { #add(step) {} read() { return step } }', 'step'],
  ]);
});

test('page code using those constructs is accepted by the code import', () => {
  const handlers = [
    '(e) => { switch (e.type) { case "click": const label = "go"; console.log(label) } }',
    '() => { class Counter { static { const start = 1; console.log(start) } } return Counter }',
    '() => { class Counter { #add(step) { return step } } return Counter }',
  ];
  for (const handler of handlers) {
    const result = parseCode(`const Page = () => (<><section data-x={${handler}}><div>Hi</div></section></>);`, [], 'page_1');
    assert.ok(result.ok, result.ok ? '' : result.diagnostic.message);
  }
});
