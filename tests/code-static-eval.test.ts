import assert from "node:assert/strict";
import { test } from "node:test";
import { parseExpression } from "@babel/parser";
import * as t from "@babel/types";
import {
  evaluateStaticExpression,
  type StaticValue,
} from "../apps/editor/src/features/editor/lib/code/normalize/staticScope";

const CONSTS: ReadonlyMap<string, StaticValue> = new Map<string, StaticValue>([
  ["n", 3],
  ["word", "hi"],
  ["off", false],
  ["nothing", null],
  ["list", ["a", "b", "c"]],
  ["table", { a: 1, "2": "two", hi: "there" }],
]);

const evaluate = (source: string) =>
  evaluateStaticExpression(parseExpression(source, { plugins: ["typescript", "jsx"] }), CONSTS);

/** Asserts that each source evaluates to the value beside it. */
function expectValues(cases: ReadonlyArray<readonly [source: string, value: unknown]>): void {
  for (const [source, value] of cases) {
    assert.deepStrictEqual(evaluate(source), { ok: true, value }, source);
  }
}

/** Asserts that none of the sources can be evaluated at compile time. */
function expectDynamic(...sources: string[]): void {
  for (const source of sources) assert.deepStrictEqual(evaluate(source), { ok: false }, source);
}

test("literals, constants and undefined evaluate to themselves", () => {
  expectValues([
    ['"a"', "a"],
    ["4.5", 4.5],
    ["true", true],
    ["null", null],
    ["n", 3],
    ["nothing", null],
    ["undefined", undefined],
  ]);
  expectDynamic("missing", "/re/", "10n", "this", "() => 1", "a ? 1 : 2", "<div />");
  const shadowed = evaluateStaticExpression(t.identifier("undefined"), new Map([["undefined", 7]]));
  assert.deepStrictEqual(shadowed, { ok: true, value: 7 });
});

test("type wrappers and parentheses are transparent", () => {
  expectValues([['(("a" as const)!) satisfies string', "a"]]);
  const cast = parseExpression("<number>n", { plugins: ["typescript"] });
  assert.deepStrictEqual(evaluateStaticExpression(cast, CONSTS), { ok: true, value: 3 });
  const parenthesized = parseExpression("(n)", { createParenthesizedExpressions: true });
  assert.deepStrictEqual(evaluateStaticExpression(parenthesized, CONSTS), { ok: true, value: 3 });
});

test("template literals join their parts as strings", () => {
  expectValues([
    ["`plain`", "plain"],
    ["`${word}-${n}!`", "hi-3!"],
    ["`${nothing} ${undefined} ${list}`", "null undefined a,b,c"],
  ]);
  expectDynamic("`a ${missing} b`");
});

test("unary not, plus and minus", () => {
  expectValues([
    ["!off", true],
    ["!list", false],
    ['+"12"', 12],
    ["-n", -3],
    ["-true", -1],
    ["+nothing", 0],
    ['+"x"', Number.NaN],
    ["-0", -0],
  ]);
  expectDynamic("-list", "+table", "+undefined", "typeof n", "~n", "void 0", "!missing", "-missing");
});

test("arrays keep their order and splice spread arrays", () => {
  expectValues([
    ["[]", []],
    ['[n, "x", [off]]', [3, "x", [false]]],
    ['["z", ...list, n]', ["z", "a", "b", "c", 3]],
  ]);
  expectDynamic("[1, , 2]", "[missing]", "[...missing]", "[...word]", "[...table]");
});

test("objects read plain and computed keys and merge spread objects", () => {
  expectValues([
    ["({})", {}],
    ['({ a: n, "b c": word, 4: off })', { a: 3, "b c": "hi", "4": false }],
    ["({ [word]: 1, [n]: 2 })", { hi: 1, "3": 2 }],
    ['({ ...table, a: "last" })', { a: "last", "2": "two", hi: "there" }],
  ]);
  expectDynamic(
    "({ m() {} })",
    "({ a: missing })",
    "({ [missing]: 1 })",
    "({ [off]: 1 })",
    "({ [list]: 1 })",
    "({ 1n: 1 })",
    "({ ...missing })",
    "({ ...list })",
    "({ ...nothing })",
  );
});

test("comparison, subtraction and addition", () => {
  expectValues([
    ["n === 3", true],
    ['n === "3"', false],
    ["n !== 3", false],
    ["list === list", true],
    ["n - 1", 2],
    ["n + 1", 4],
    ['word + "!"', "hi!"],
    ["n + word", "3hi"],
    ['"is " + nothing', "is null"],
    ['"is " + off', "is false"],
  ]);
  expectDynamic(
    'word - 1',
    "n - word",
    "n + off",
    "nothing + nothing",
    'word + list',
    'list + word',
    'word + table',
    'table + word',
    "n * 2",
    "n == 3",
    "missing === 1",
    "1 === missing",
  );
  const privateIn = t.binaryExpression("in", t.privateName(t.identifier("x")), t.identifier("table"));
  assert.deepStrictEqual(evaluateStaticExpression(privateIn, CONSTS), { ok: false });
});

test("logical operators short-circuit without needing the other side", () => {
  expectValues([
    ["off && missing", false],
    ["n && word", "hi"],
    ["n || missing", 3],
    ["off || word", "hi"],
    ["off ?? missing", false],
    ["nothing ?? word", "hi"],
    ["undefined ?? n", 3],
  ]);
  expectDynamic("n && missing", "off || missing", "nothing ?? missing", "missing || n");
});

test("member access reads only what the static value really holds", () => {
  expectValues([
    ["list.length", 3],
    ["list[0]", "a"],
    ["list[n - 1]", "c"],
    ["table.a", 1],
    ['table["a"]', 1],
    ["table[2]", "two"],
    ["table[word]", "there"],
  ]);
  expectDynamic(
    "list.first",
    "list[3]",
    "list[-1]",
    "list[0.5]",
    'list["0"]',
    'list["length"]',
    "table.length",
    "table.toString",
    'table["missing"]',
    "table[off]",
    "word.length",
    "word[0]",
    "nothing.a",
    "missing.a",
    "list[missing]",
    "table?.a",
  );
});

test("cn and clsx collect the truthy class tokens", () => {
  expectValues([
    ['cn("a", off, nothing, undefined, 0, 5, "")', "a 5"],
    ['clsx(["b", ["c", off]], { d: true, e: 0, f: n })', "b c d f"],
    ['cn("x", ...list, ...[["y"]])', "x a b c y"],
    ["cn(true)", ""],
    ["cn()", ""],
  ]);
  expectDynamic("cn(missing)", "cn(...missing)", "cn(...word)", 'twMerge("a")', 'lib.cn("a")', "word()");
});
