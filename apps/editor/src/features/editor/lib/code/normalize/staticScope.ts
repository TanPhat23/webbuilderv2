import * as t from "@babel/types";

export type StaticValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | readonly StaticValue[]
  | { readonly [key: string]: StaticValue };

export interface ModuleScope {
  readonly staticConsts: ReadonlyMap<string, StaticValue>;
  readonly boundIdentifiers: ReadonlySet<string>;
  readonly pureStaticStatements: ReadonlySet<t.Statement>;
}

export type StaticEvalResult =
  | { readonly ok: true; readonly value: StaticValue }
  | { readonly ok: false };

const STANDARD_GLOBALS: readonly string[] = [
  "Math",
  "JSON",
  "Number",
  "String",
  "Boolean",
  "Array",
  "Object",
  "Date",
  "Intl",
  "Promise",
  "RegExp",
  "Error",
  "Map",
  "Set",
  "URL",
  "URLSearchParams",
  "console",
  "window",
  "document",
  "navigator",
  "localStorage",
  "sessionStorage",
  "undefined",
  "NaN",
  "Infinity",
  "encodeURIComponent",
  "decodeURIComponent",
  "parseInt",
  "parseFloat",
  "isNaN",
  "isFinite",
  "setTimeout",
  "clearTimeout",
  "setInterval",
  "clearInterval",
  "fetch",
  "FormData",
  "Event",
  "globalThis",
  "cn",
  "clsx",
];

function isStaticArray(value: StaticValue): value is readonly StaticValue[] {
  return Array.isArray(value);
}

function isStaticObject(
  value: StaticValue,
): value is { readonly [key: string]: StaticValue } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Recursively collects bound variable names from an LValue / destructuring pattern. */
export function collectPatternNames(pattern: t.Node, into: Set<string>): void {
  if (t.isIdentifier(pattern)) {
    into.add(pattern.name);
    return;
  }
  if (t.isObjectPattern(pattern)) {
    for (const prop of pattern.properties) {
      if (t.isRestElement(prop)) {
        collectPatternNames(prop.argument, into);
      } else if (t.isObjectProperty(prop)) {
        collectPatternNames(prop.value, into);
      }
    }
    return;
  }
  if (t.isArrayPattern(pattern)) {
    for (const item of pattern.elements) {
      if (item) collectPatternNames(item, into);
    }
    return;
  }
  if (t.isAssignmentPattern(pattern)) {
    collectPatternNames(pattern.left, into);
    return;
  }
  if (t.isRestElement(pattern)) {
    collectPatternNames(pattern.argument, into);
    return;
  }
  if (t.isTSParameterProperty(pattern)) {
    collectPatternNames(pattern.parameter, into);
  }
}

type StaticObject = { readonly [key: string]: StaticValue };

const DYNAMIC: StaticEvalResult = { ok: false };

function resolved(value: StaticValue): StaticEvalResult {
  return { ok: true, value };
}

function unwrapStaticNode(node: t.Node): t.Node {
  let current = node;
  while (
    t.isParenthesizedExpression(current) ||
    t.isTSAsExpression(current) ||
    t.isTSSatisfiesExpression(current) ||
    t.isTSNonNullExpression(current) ||
    t.isTSTypeAssertion(current)
  ) {
    current = current.expression;
  }
  return current;
}

function evaluateIdentifier(
  node: t.Identifier,
  consts: ReadonlyMap<string, StaticValue>,
): StaticEvalResult {
  if (consts.has(node.name)) return resolved(consts.get(node.name));
  return node.name === "undefined" ? resolved(undefined) : DYNAMIC;
}

function evaluateTemplate(
  node: t.TemplateLiteral,
  consts: ReadonlyMap<string, StaticValue>,
): StaticEvalResult {
  let out = "";
  for (let i = 0; i < node.quasis.length; i++) {
    out += node.quasis[i]?.value.cooked ?? "";
    if (i < node.expressions.length) {
      const expr = node.expressions[i];
      if (!expr) return DYNAMIC;
      const evaluated = evaluateStaticExpression(expr, consts);
      if (!evaluated.ok) return DYNAMIC;
      out += String(evaluated.value);
    }
  }
  return resolved(out);
}

/** Unary `+` and `-` are only evaluated for primitives that convert predictably. */
function isNumberLike(value: StaticValue): value is number | string | boolean | null {
  return (
    typeof value === "number" ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    value === null
  );
}

function evaluateUnary(
  node: t.UnaryExpression,
  consts: ReadonlyMap<string, StaticValue>,
): StaticEvalResult {
  const inner = evaluateStaticExpression(node.argument, consts);
  if (!inner.ok) return DYNAMIC;
  if (node.operator === "!") return resolved(!inner.value);
  if ((node.operator !== "+" && node.operator !== "-") || !isNumberLike(inner.value)) {
    return DYNAMIC;
  }
  const num = Number(inner.value);
  return resolved(node.operator === "-" ? -num : num);
}

/** Evaluates array elements or call arguments in order, splicing in spread arrays. */
function evaluateItems(
  items: ReadonlyArray<t.Node | null>,
  consts: ReadonlyMap<string, StaticValue>,
): StaticValue[] | null {
  const out: StaticValue[] = [];
  for (const item of items) {
    if (!item) return null;
    const spread = t.isSpreadElement(item);
    const evaluated = evaluateStaticExpression(spread ? item.argument : item, consts);
    if (!evaluated.ok) return null;
    if (!spread) out.push(evaluated.value);
    else if (isStaticArray(evaluated.value)) out.push(...evaluated.value);
    else return null;
  }
  return out;
}

function evaluateArray(
  node: t.ArrayExpression,
  consts: ReadonlyMap<string, StaticValue>,
): StaticEvalResult {
  const items = evaluateItems(node.elements, consts);
  return items ? resolved(items) : DYNAMIC;
}

function objectKeyName(
  prop: t.ObjectProperty,
  consts: ReadonlyMap<string, StaticValue>,
): string | null {
  if (!prop.computed) {
    if (t.isIdentifier(prop.key)) return prop.key.name;
    if (t.isStringLiteral(prop.key) || t.isNumericLiteral(prop.key)) {
      return String(prop.key.value);
    }
    return null;
  }
  const evaluated = evaluateStaticExpression(prop.key, consts);
  if (
    evaluated.ok &&
    (typeof evaluated.value === "string" || typeof evaluated.value === "number")
  ) {
    return String(evaluated.value);
  }
  return null;
}

function evaluateObject(
  node: t.ObjectExpression,
  consts: ReadonlyMap<string, StaticValue>,
): StaticEvalResult {
  const out: Record<string, StaticValue> = {};
  for (const prop of node.properties) {
    if (t.isSpreadElement(prop)) {
      const spread = evaluateStaticExpression(prop.argument, consts);
      if (!spread.ok || !isStaticObject(spread.value)) return DYNAMIC;
      Object.assign(out, spread.value);
      continue;
    }
    if (!t.isObjectProperty(prop)) return DYNAMIC;
    const key = objectKeyName(prop, consts);
    if (key === null) return DYNAMIC;
    const value = evaluateStaticExpression(prop.value, consts);
    if (!value.ok) return DYNAMIC;
    out[key] = value.value;
  }
  return resolved(out);
}

/** `+` adds two numbers, or concatenates when either side is a string and neither is a container. */
function add(left: StaticValue, right: StaticValue): StaticEvalResult {
  if (typeof left === "number" && typeof right === "number") return resolved(left + right);
  const hasString = typeof left === "string" || typeof right === "string";
  const hasContainer = [left, right].some((side) => isStaticArray(side) || isStaticObject(side));
  return hasString && !hasContainer ? resolved(String(left) + String(right)) : DYNAMIC;
}

function evaluateBinary(
  node: t.BinaryExpression,
  consts: ReadonlyMap<string, StaticValue>,
): StaticEvalResult {
  if (t.isPrivateName(node.left)) return DYNAMIC;
  const left = evaluateStaticExpression(node.left, consts);
  const right = evaluateStaticExpression(node.right, consts);
  if (!left.ok || !right.ok) return DYNAMIC;

  switch (node.operator) {
    case "===":
      return resolved(left.value === right.value);
    case "!==":
      return resolved(left.value !== right.value);
    case "+":
      return add(left.value, right.value);
    case "-":
      return typeof left.value === "number" && typeof right.value === "number"
        ? resolved(left.value - right.value)
        : DYNAMIC;
    default:
      return DYNAMIC;
  }
}

/** The right side is evaluated only when the operator would reach it. */
function evaluateLogical(
  node: t.LogicalExpression,
  consts: ReadonlyMap<string, StaticValue>,
): StaticEvalResult {
  const left = evaluateStaticExpression(node.left, consts);
  if (!left.ok) return DYNAMIC;
  const needsRight = {
    "&&": Boolean(left.value),
    "||": !left.value,
    "??": left.value === null || left.value === undefined,
  }[node.operator];
  return needsRight ? evaluateStaticExpression(node.right, consts) : left;
}

/** `object.name`: an array's `length`, or an object's own property. */
function readNamedMember(target: StaticValue, name: string): StaticEvalResult {
  if (isStaticArray(target) && name === "length") return resolved(target.length);
  if (isStaticObject(target) && Object.hasOwn(target, name)) return resolved(target[name]);
  return DYNAMIC;
}

/** `object[key]`: an array index in range, or an object's own property. */
function readComputedMember(target: StaticValue, key: StaticValue): StaticEvalResult {
  if (isStaticArray(target)) {
    const inRange =
      typeof key === "number" && Number.isInteger(key) && key >= 0 && key < target.length;
    return inRange ? resolved(target[key]) : DYNAMIC;
  }
  if (!isStaticObject(target) || (typeof key !== "string" && typeof key !== "number")) {
    return DYNAMIC;
  }
  const name = String(key);
  return Object.hasOwn(target, name) ? resolved(target[name]) : DYNAMIC;
}

function evaluateMember(
  node: t.MemberExpression,
  consts: ReadonlyMap<string, StaticValue>,
): StaticEvalResult {
  const target = evaluateStaticExpression(node.object, consts);
  if (!target.ok) return DYNAMIC;
  if (!node.computed) {
    return t.isIdentifier(node.property)
      ? readNamedMember(target.value, node.property.name)
      : DYNAMIC;
  }
  const key = evaluateStaticExpression(node.property, consts);
  return key.ok ? readComputedMember(target.value, key.value) : DYNAMIC;
}

function appendClassTokens(value: StaticValue, out: string[]): void {
  if (typeof value === "string") {
    if (value) out.push(value);
    return;
  }
  if (typeof value === "number") {
    if (value) out.push(String(value));
    return;
  }
  if (isStaticArray(value)) {
    for (const item of value) appendClassTokens(item, out);
    return;
  }
  if (isStaticObject(value)) {
    for (const [key, flag] of Object.entries(value)) {
      if (flag) out.push(key);
    }
  }
}

/** The only calls evaluated are the class name helpers `cn` and `clsx`. */
function evaluateClassNameCall(
  node: t.CallExpression,
  consts: ReadonlyMap<string, StaticValue>,
): StaticEvalResult {
  if (
    !t.isIdentifier(node.callee) ||
    (node.callee.name !== "cn" && node.callee.name !== "clsx")
  ) {
    return DYNAMIC;
  }
  const args = evaluateItems(node.arguments, consts);
  if (!args) return DYNAMIC;
  const tokens: string[] = [];
  for (const arg of args) appendClassTokens(arg, tokens);
  return resolved(tokens.join(" "));
}

/**
 * Evaluates a pure static AST expression against known compile-time `const` bindings.
 */
export function evaluateStaticExpression(
  rawNode: t.Node,
  consts: ReadonlyMap<string, StaticValue>,
): StaticEvalResult {
  const node = unwrapStaticNode(rawNode);
  switch (node.type) {
    case "StringLiteral":
    case "NumericLiteral":
    case "BooleanLiteral":
      return resolved(node.value);
    case "NullLiteral":
      return resolved(null);
    case "Identifier":
      return evaluateIdentifier(node, consts);
    case "TemplateLiteral":
      return evaluateTemplate(node, consts);
    case "UnaryExpression":
      return evaluateUnary(node, consts);
    case "ArrayExpression":
      return evaluateArray(node, consts);
    case "ObjectExpression":
      return evaluateObject(node, consts);
    case "BinaryExpression":
      return evaluateBinary(node, consts);
    case "LogicalExpression":
      return evaluateLogical(node, consts);
    case "MemberExpression":
      return evaluateMember(node, consts);
    case "CallExpression":
      return evaluateClassNameCall(node, consts);
    default:
      return DYNAMIC;
  }
}

function processDeclarationStatement(
  stmt: t.Statement,
  boundIdentifiers: Set<string>,
  staticConsts: Map<string, StaticValue>,
  pureStaticStatements: Set<t.Statement>,
): void {
  const inner = t.isExportNamedDeclaration(stmt) && stmt.declaration ? stmt.declaration : stmt;

  if (t.isVariableDeclaration(inner)) {
    let allStatic = inner.kind === "const" && inner.declarations.length > 0;
    for (const decl of inner.declarations) {
      collectPatternNames(decl.id, boundIdentifiers);
      if (inner.kind === "const" && t.isIdentifier(decl.id) && decl.init) {
        const res = evaluateStaticExpression(decl.init, staticConsts);
        if (res.ok) {
          staticConsts.set(decl.id.name, res.value);
        } else {
          allStatic = false;
        }
      } else {
        allStatic = false;
      }
    }
    if (allStatic) pureStaticStatements.add(stmt);
    return;
  }

  if (t.isFunctionDeclaration(inner) && inner.id) {
    boundIdentifiers.add(inner.id.name);
    return;
  }

  if (t.isClassDeclaration(inner) && inner.id) {
    boundIdentifiers.add(inner.id.name);
    return;
  }

  if (t.isTSEnumDeclaration(inner)) {
    boundIdentifiers.add(inner.id.name);
  }
}

/**
 * Collects module-level and component-level bound identifiers and static `const` values.
 */
export function analyzeModuleScope(
  program: t.Program,
  pageFn: t.Function | null,
): ModuleScope {
  const staticConsts = new Map<string, StaticValue>();
  const boundIdentifiers = new Set<string>(STANDARD_GLOBALS);
  const pureStaticStatements = new Set<t.Statement>();

  for (const stmt of program.body) {
    if (t.isImportDeclaration(stmt)) {
      if (stmt.importKind === "type") continue;
      for (const spec of stmt.specifiers) {
        if (t.isImportSpecifier(spec) && spec.importKind === "type") continue;
        boundIdentifiers.add(spec.local.name);
      }
      continue;
    }

    if (t.isExportDefaultDeclaration(stmt)) {
      const decl = stmt.declaration;
      if ((t.isFunctionDeclaration(decl) || t.isClassDeclaration(decl)) && decl.id) {
        boundIdentifiers.add(decl.id.name);
      }
      continue;
    }

    processDeclarationStatement(stmt, boundIdentifiers, staticConsts, pureStaticStatements);
  }

  if (pageFn) {
    for (const param of pageFn.params) {
      collectPatternNames(param, boundIdentifiers);
    }
    if (t.isBlockStatement(pageFn.body)) {
      for (const stmt of pageFn.body.body) {
        processDeclarationStatement(stmt, boundIdentifiers, staticConsts, pureStaticStatements);
      }
    }
  }

  return {
    staticConsts,
    boundIdentifiers,
    pureStaticStatements,
  };
}
