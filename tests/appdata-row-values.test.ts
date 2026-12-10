import assert from "node:assert/strict";
import { test } from "node:test";
import { buildRowValues, displayValue, parseFieldValue } from "../apps/editor/src/features/appdata/lib/row-values";
import { defaultColumn } from "../apps/editor/src/features/appdata/lib/schema-editing";

const col = (type: Parameters<typeof defaultColumn>[0], name = "c") => defaultColumn(type, name);

test("whole numbers and money become JSON numbers", () => {
  assert.equal(parseFieldValue(col("int"), " 42 "), 42);
  assert.equal(parseFieldValue(col("money"), "-1500"), -1500);
  assert.equal(parseFieldValue(col("bigint"), "9007199254740991"), 9007199254740991);
});

test("numbers that are not whole, or too large to be exact, are refused", () => {
  assert.throws(() => parseFieldValue(col("int"), "1.5"), /whole number/);
  assert.throws(() => parseFieldValue(col("money"), "12abc"), /whole number/);
  assert.throws(() => parseFieldValue(col("bigint"), "9007199254740993"), /too large/);
});

test("decimals stay strings so no precision is lost", () => {
  assert.equal(parseFieldValue(col("decimal"), "19.90"), "19.90");
  assert.throws(() => parseFieldValue(col("decimal"), "1e5"), /number/);
  assert.throws(() => parseFieldValue(col("decimal"), "1,5"), /number/);
});

test("yes/no and JSON are parsed, and bad input says what is wrong", () => {
  assert.equal(parseFieldValue(col("bool"), "true"), true);
  assert.equal(parseFieldValue(col("bool"), "false"), false);
  assert.throws(() => parseFieldValue(col("bool"), "maybe"), /yes or no/);
  assert.deepEqual(parseFieldValue(col("json"), '{"a":[1,2]}'), { a: [1, 2] });
  assert.throws(() => parseFieldValue(col("json"), "{oops"), /valid JSON/);
});

test("text keeps its spaces, and an empty field is left out so the default applies", () => {
  assert.equal(parseFieldValue(col("text"), "  hello "), "  hello ");
  assert.equal(parseFieldValue(col("text"), ""), undefined);
  assert.equal(parseFieldValue(col("int"), "   "), undefined);
});

test("a row body uses column names, skips empty fields and fails on the first bad one", () => {
  const title = col("text", "title");
  const price = col("money", "price");
  const active = col("bool", "active");
  assert.deepEqual(buildRowValues([title, price, active], { [title.id]: "Shoe", [price.id]: "100", [active.id]: "" }), {
    title: "Shoe",
    price: 100,
  });
  assert.throws(() => buildRowValues([title, price], { [price.id]: "x" }), /price/);
});

test("cells show values plainly", () => {
  assert.equal(displayValue(null), "");
  assert.equal(displayValue(undefined), "");
  assert.equal(displayValue(false), "false");
  assert.equal(displayValue(5), "5");
  assert.equal(displayValue({ a: 1 }), '{"a":1}');
});
