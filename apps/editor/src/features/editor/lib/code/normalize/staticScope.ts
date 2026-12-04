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

function evaluateCallExpression(
  node: t.CallExpression,
  consts: ReadonlyMap<string, StaticValue>,
): StaticEvalResult {
  if (
    !t.isIdentifier(node.callee) ||
    (node.callee.name !== "cn" && node.callee.name !== "clsx")
  ) {
    return { ok: false };
  }
  const tokens: string[] = [];
  for (const arg of node.arguments) {
    if (t.isSpreadElement(arg)) {
      const spreadVal = evaluateStaticExpression(arg.argument, consts);
      if (!spreadVal.ok || !isStaticArray(spreadVal.value)) return { ok: false };
      for (const item of spreadVal.value) appendClassTokens(item, tokens);
      continue;
    }
    const evaluated = evaluateStaticExpression(arg, consts);
    if (!evaluated.ok) return { ok: false };
    appendClassTokens(evaluated.value, tokens);
  }
  return { ok: true, value: tokens.join(" ") };
}

/**
 * Evaluates a pure static AST expression against known compile-time `const` bindings.
 */
export function evaluateStaticExpression(
  rawNode: t.Node,
  consts: ReadonlyMap<string, StaticValue>,
): StaticEvalResult {
  const node = unwrapStaticNode(rawNode);

  if (
    t.isStringLiteral(node) ||
    t.isNumericLiteral(node) ||
    t.isBooleanLiteral(node)
  ) {
    return { ok: true, value: node.value };
  }
  if (t.isNullLiteral(node)) {
    return { ok: true, value: null };
  }
  if (t.isIdentifier(node)) {
    if (consts.has(node.name)) {
      return { ok: true, value: consts.get(node.name) };
    }
    if (node.name === "undefined") {
      return { ok: true, value: undefined };
    }
    return { ok: false };
  }
  if (t.isTemplateLiteral(node)) {
    let out = "";
    for (let i = 0; i < node.quasis.length; i++) {
      out += node.quasis[i]?.value.cooked ?? "";
      if (i < node.expressions.length) {
        const expr = node.expressions[i];
        if (!expr) return { ok: false };
        const evaluated = evaluateStaticExpression(expr, consts);
        if (!evaluated.ok) return { ok: false };
        out += String(evaluated.value);
      }
    }
    return { ok: true, value: out };
  }
  if (t.isUnaryExpression(node)) {
    const inner = evaluateStaticExpression(node.argument, consts);
    if (!inner.ok) return { ok: false };
    if (node.operator === "!") {
      return { ok: true, value: !inner.value };
    }
    if (node.operator === "+" || node.operator === "-") {
      const val = inner.value;
      if (
        typeof val !== "number" &&
        typeof val !== "string" &&
        typeof val !== "boolean" &&
        val !== null
      ) {
        return { ok: false };
      }
      const num = Number(val);
      return { ok: true, value: node.operator === "-" ? -num : num };
    }
    return { ok: false };
  }
  if (t.isArrayExpression(node)) {
    const out: StaticValue[] = [];
    for (const item of node.elements) {
      if (!item) return { ok: false };
      if (t.isSpreadElement(item)) {
        const spreadVal = evaluateStaticExpression(item.argument, consts);
        if (!spreadVal.ok || !isStaticArray(spreadVal.value)) return { ok: false };
        out.push(...spreadVal.value);
      } else {
        const evaluated = evaluateStaticExpression(item, consts);
        if (!evaluated.ok) return { ok: false };
        out.push(evaluated.value);
      }
    }
    return { ok: true, value: out };
  }
  if (t.isObjectExpression(node)) {
    const out: Record<string, StaticValue> = {};
    for (const prop of node.properties) {
      if (t.isSpreadElement(prop)) {
        const spreadVal = evaluateStaticExpression(prop.argument, consts);
        if (!spreadVal.ok || !isStaticObject(spreadVal.value)) return { ok: false };
        Object.assign(out, spreadVal.value);
        continue;
      }
      if (!t.isObjectProperty(prop)) return { ok: false };
      const key = objectKeyName(prop, consts);
      if (key === null) return { ok: false };
      const val = evaluateStaticExpression(prop.value, consts);
      if (!val.ok) return { ok: false };
      out[key] = val.value;
    }
    return { ok: true, value: out };
  }
  if (t.isBinaryExpression(node)) {
    if (t.isPrivateName(node.left)) return { ok: false };
    const left = evaluateStaticExpression(node.left, consts);
    const right = evaluateStaticExpression(node.right, consts);
    if (!left.ok || !right.ok) return { ok: false };

    if (node.operator === "===") return { ok: true, value: left.value === right.value };
    if (node.operator === "!==") return { ok: true, value: left.value !== right.value };
    if (node.operator === "-") {
      if (typeof left.value === "number" && typeof right.value === "number") {
        return { ok: true, value: left.value - right.value };
      }
      return { ok: false };
    }
    if (node.operator === "+") {
      if (typeof left.value === "number" && typeof right.value === "number") {
        return { ok: true, value: left.value + right.value };
      }
      if (
        (typeof left.value === "string" || typeof right.value === "string") &&
        !isStaticObject(left.value) &&
        !isStaticObject(right.value) &&
        !isStaticArray(left.value) &&
        !isStaticArray(right.value)
      ) {
        return { ok: true, value: String(left.value) + String(right.value) };
      }
      return { ok: false };
    }
    return { ok: false };
  }
  if (t.isLogicalExpression(node)) {
    const left = evaluateStaticExpression(node.left, consts);
    if (!left.ok) return { ok: false };
    if (node.operator === "&&") {
      return left.value
        ? evaluateStaticExpression(node.right, consts)
        : { ok: true, value: left.value };
    }
    if (node.operator === "||") {
      return left.value
        ? { ok: true, value: left.value }
        : evaluateStaticExpression(node.right, consts);
    }
    if (node.operator === "??") {
      return left.value !== null && left.value !== undefined
        ? { ok: true, value: left.value }
        : evaluateStaticExpression(node.right, consts);
    }
    return { ok: false };
  }
  if (t.isMemberExpression(node)) {
    const obj = evaluateStaticExpression(node.object, consts);
    if (!obj.ok) return { ok: false };
    if (!node.computed) {
      if (!t.isIdentifier(node.property)) return { ok: false };
      const propName = node.property.name;
      if (isStaticArray(obj.value) && propName === "length") {
        return { ok: true, value: obj.value.length };
      }
      if (isStaticObject(obj.value) && Object.hasOwn(obj.value, propName)) {
        return { ok: true, value: obj.value[propName] };
      }
      return { ok: false };
    }
    const prop = evaluateStaticExpression(node.property, consts);
    if (!prop.ok) return { ok: false };
    if (
      isStaticArray(obj.value) &&
      typeof prop.value === "number" &&
      Number.isInteger(prop.value) &&
      prop.value >= 0 &&
      prop.value < obj.value.length
    ) {
      return { ok: true, value: obj.value[prop.value] };
    }
    if (
      isStaticObject(obj.value) &&
      (typeof prop.value === "string" || typeof prop.value === "number")
    ) {
      const key = String(prop.value);
      if (Object.hasOwn(obj.value, key)) {
        return { ok: true, value: obj.value[key] };
      }
    }
    return { ok: false };
  }
  if (t.isCallExpression(node)) {
    return evaluateCallExpression(node, consts);
  }

  return { ok: false };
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
