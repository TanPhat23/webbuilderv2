import type { CSSProperties } from "react";
import { parseExpression } from "@babel/parser";
import * as t from "@babel/types";
import {
  evaluateStaticExpression,
  isStaticObject,
  type StaticValue,
} from "./normalize/staticEval";

const STYLE_PREFIX = "style=";
const NO_CONSTS: ReadonlyMap<string, StaticValue> = new Map();

type StyleEntries = Record<string, string | number>;

function staticStyleObject(node: t.Node): StyleEntries | undefined {
  const result = evaluateStaticExpression(node, NO_CONSTS);
  if (!result.ok || !isStaticObject(result.value)) return undefined;
  const style: StyleEntries = {};
  for (const [key, value] of Object.entries(result.value)) {
    if (typeof value === "string" || typeof value === "number") style[key] = value;
  }
  return style;
}

function sharedEntries(a: StyleEntries, b: StyleEntries): StyleEntries {
  const shared: StyleEntries = {};
  for (const [key, value] of Object.entries(a)) {
    if (b[key] === value) shared[key] = value;
  }
  return shared;
}

function staticStyleFromExpression(expr: t.Expression): StyleEntries | undefined {
  if (t.isConditionalExpression(expr)) {
    const consequent = staticStyleObject(expr.consequent);
    const alternate = staticStyleObject(expr.alternate);
    if (!consequent || !alternate) return undefined;
    return sharedEntries(consequent, alternate);
  }
  return staticStyleObject(expr);
}

/**
 * The part of a code-bound `style={...}` prop the static canvas can show: a
 * literal object, or for a ternary the entries both branches agree on.
 * Preview applies the live value through `CodeBindingsProvider`.
 */
export function staticStyleFromCodeProps(codeProps: unknown): CSSProperties | undefined {
  if (!Array.isArray(codeProps)) return undefined;
  const prop = codeProps.find(
    (p): p is string => typeof p === "string" && p.startsWith(STYLE_PREFIX),
  );
  if (!prop) return undefined;
  let container: t.Expression;
  try {
    container = parseExpression(`<x ${prop} />`, { plugins: ["typescript", "jsx"] });
  } catch {
    return undefined;
  }
  if (!t.isJSXElement(container)) return undefined;
  const attr = container.openingElement.attributes[0];
  if (!t.isJSXAttribute(attr) || !t.isJSXExpressionContainer(attr.value)) return undefined;
  const expr = attr.value.expression;
  if (t.isJSXEmptyExpression(expr)) return undefined;
  const style = staticStyleFromExpression(expr);
  return style && Object.keys(style).length > 0 ? (style as CSSProperties) : undefined;
}
