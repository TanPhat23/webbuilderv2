import * as t from "@babel/types";
import { collectPatternNames } from "./staticScope";

const SKIP_VISITOR_KEYS: ReadonlySet<string> = new Set([
  "typeParameters",
  "typeAnnotation",
  "returnType",
  "typeArguments",
  "superTypeParameters",
  "superTypeArguments",
  "implements",
]);

/** Node types whose names label or describe something and never read a binding. */
const NON_REFERENCE_TYPES: ReadonlySet<t.Node["type"]> = new Set<t.Node["type"]>([
  "JSXIdentifier",
  "JSXNamespacedName",
  "MetaProperty",
  "BreakStatement",
  "ContinueStatement",
  "PrivateName",
]);

type TypeWrapper =
  | t.TSAsExpression
  | t.TSSatisfiesExpression
  | t.TSNonNullExpression
  | t.TSTypeAssertion
  | t.TSInstantiationExpression;

type FunctionNode =
  | t.ArrowFunctionExpression
  | t.FunctionExpression
  | t.FunctionDeclaration
  | t.ObjectMethod
  | t.ClassMethod
  | t.ClassPrivateMethod;

function isAstNode(value: unknown): value is t.Node {
  return (
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    typeof value.type === "string"
  );
}

/** A TypeScript node that wraps a runtime expression, which is still evaluated. */
function isTypeWrapper(node: t.Node): node is TypeWrapper {
  return (
    t.isTSAsExpression(node) ||
    t.isTSSatisfiesExpression(node) ||
    t.isTSNonNullExpression(node) ||
    t.isTSTypeAssertion(node) ||
    t.isTSInstantiationExpression(node)
  );
}

/** Binds a pattern's names into `scope`, checking its defaults and computed keys as it goes. */
function checkPatternDefaults(
  pattern: t.Node,
  scope: Set<string>,
): t.Identifier | null {
  if (t.isIdentifier(pattern)) {
    scope.add(pattern.name);
    return null;
  }
  if (t.isAssignmentPattern(pattern)) {
    return findUnboundIdentifier(pattern.right, scope) ?? checkPatternDefaults(pattern.left, scope);
  }
  if (t.isObjectPattern(pattern)) {
    for (const prop of pattern.properties) {
      const bad = t.isRestElement(prop)
        ? checkPatternDefaults(prop.argument, scope)
        : (findInComputedKey(prop, scope) ?? checkPatternDefaults(prop.value, scope));
      if (bad) return bad;
    }
    return null;
  }
  if (t.isArrayPattern(pattern)) {
    return checkPatterns(pattern.elements, scope);
  }
  if (t.isRestElement(pattern)) {
    return checkPatternDefaults(pattern.argument, scope);
  }
  if (t.isTSParameterProperty(pattern)) {
    return checkPatternDefaults(pattern.parameter, scope);
  }
  return null;
}

/** Binds patterns left to right, so a later default may read an earlier name. */
function checkPatterns(
  patterns: ReadonlyArray<t.Node | null>,
  scope: Set<string>,
): t.Identifier | null {
  for (const pattern of patterns) {
    if (!pattern) continue;
    const bad = checkPatternDefaults(pattern, scope);
    if (bad) return bad;
  }
  return null;
}

/** Checks each declarator's initializer, then binds its pattern, in source order. */
function checkDeclarators(
  declaration: t.VariableDeclaration,
  scope: Set<string>,
): t.Identifier | null {
  for (const { id, init } of declaration.declarations) {
    const bad =
      (init ? findUnboundIdentifier(init, scope) : null) ?? checkPatternDefaults(id, scope);
    if (bad) return bad;
  }
  return null;
}

/** The first unbound reference in a child node or list of child nodes, in order. */
function findUnboundInChildren(
  value: unknown,
  allowed: ReadonlySet<string>,
): t.Identifier | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const bad = findUnboundInChildren(item, allowed);
      if (bad) return bad;
    }
    return null;
  }
  if (!isAstNode(value)) return null;
  return findUnboundIdentifier(value, allowed);
}

/** A property or method key reads a binding only when it is computed (`[key]`). */
function findInComputedKey(
  node: { readonly computed?: boolean; readonly key: t.Node },
  allowed: ReadonlySet<string>,
): t.Identifier | null {
  return node.computed ? findUnboundIdentifier(node.key, allowed) : null;
}

function findInFunction(
  node: FunctionNode,
  allowed: ReadonlySet<string>,
): t.Identifier | null {
  const inner = new Set(allowed);
  if ((t.isFunctionExpression(node) || t.isFunctionDeclaration(node)) && node.id) {
    inner.add(node.id.name);
  }
  const badKey =
    t.isObjectMethod(node) || t.isClassMethod(node) ? findInComputedKey(node, allowed) : null;
  return badKey ?? checkPatterns(node.params, inner) ?? findUnboundIdentifier(node.body, inner);
}

function findInClass(
  node: t.ClassDeclaration | t.ClassExpression,
  allowed: ReadonlySet<string>,
): t.Identifier | null {
  const inner = new Set(allowed);
  if (node.id) inner.add(node.id.name);
  return (
    findUnboundInChildren(node.superClass, allowed) ?? findUnboundIdentifier(node.body, inner)
  );
}

function findInCatch(
  node: t.CatchClause,
  allowed: ReadonlySet<string>,
): t.Identifier | null {
  const inner = new Set(allowed);
  return checkPatterns([node.param ?? null], inner) ?? findUnboundIdentifier(node.body, inner);
}

/** Binds the names a block makes visible before its statements run: functions, classes and `var`s. */
function hoistNames(statements: readonly t.Statement[], into: Set<string>): void {
  for (const stmt of statements) {
    if ((t.isFunctionDeclaration(stmt) || t.isClassDeclaration(stmt)) && stmt.id) {
      into.add(stmt.id.name);
    } else if (t.isVariableDeclaration(stmt) && stmt.kind === "var") {
      for (const decl of stmt.declarations) collectPatternNames(decl.id, into);
    }
  }
}

/** Checks a statement list in order, binding what it declares into `scope`. */
function findInStatements(
  statements: readonly t.Statement[],
  scope: Set<string>,
): t.Identifier | null {
  hoistNames(statements, scope);
  for (const stmt of statements) {
    const bad = t.isVariableDeclaration(stmt)
      ? checkDeclarators(stmt, scope)
      : findUnboundIdentifier(stmt, scope);
    if (bad) return bad;
  }
  return null;
}

/** All cases of a switch share one block scope; only the discriminant is outside it. */
function findInSwitch(
  node: t.SwitchStatement,
  allowed: ReadonlySet<string>,
): t.Identifier | null {
  const badDiscriminant = findUnboundIdentifier(node.discriminant, allowed);
  if (badDiscriminant) return badDiscriminant;
  const inner = new Set(allowed);
  hoistNames(node.cases.flatMap((switchCase) => switchCase.consequent), inner);
  for (const { test, consequent } of node.cases) {
    const bad = findUnboundInChildren(test, inner) ?? findInStatements(consequent, inner);
    if (bad) return bad;
  }
  return null;
}

function findInFor(
  node: t.ForStatement,
  allowed: ReadonlySet<string>,
): t.Identifier | null {
  const inner = new Set(allowed);
  const badInit = t.isVariableDeclaration(node.init)
    ? checkDeclarators(node.init, inner)
    : findUnboundInChildren(node.init, inner);
  return badInit ?? findUnboundInChildren([node.test, node.update, node.body], inner);
}

function findInForEach(
  node: t.ForInStatement | t.ForOfStatement,
  allowed: ReadonlySet<string>,
): t.Identifier | null {
  const inner = new Set(allowed);
  const badLeft = t.isVariableDeclaration(node.left)
    ? checkPatterns(node.left.declarations.map((decl) => decl.id), inner)
    : findUnboundIdentifier(node.left, inner);
  // The iterated expression is evaluated outside the loop variable's scope.
  return (
    badLeft ?? findUnboundIdentifier(node.right, allowed) ?? findUnboundIdentifier(node.body, inner)
  );
}

/**
 * Finds the first runtime `t.Identifier` reference in `node` that is not bound in `allowed`
 * (tracking nested lexical scopes for functions, catch clauses, loops, and blocks).
 */
export function findUnboundIdentifier(
  node: t.Node,
  allowed: ReadonlySet<string>,
): t.Identifier | null {
  if (isTypeWrapper(node)) return findUnboundIdentifier(node.expression, allowed);
  if (node.type.startsWith("TS") || NON_REFERENCE_TYPES.has(node.type)) return null;

  switch (node.type) {
    case "Identifier":
      return allowed.has(node.name) ? null : node;
    case "LabeledStatement":
      return findUnboundIdentifier(node.body, allowed);
    case "MemberExpression":
    case "OptionalMemberExpression":
      return (
        findUnboundIdentifier(node.object, allowed) ??
        (node.computed ? findUnboundIdentifier(node.property, allowed) : null)
      );
    case "ObjectProperty":
    case "ClassProperty":
    case "ClassAccessorProperty":
      return findInComputedKey(node, allowed) ?? findUnboundInChildren(node.value, allowed);
    case "ArrowFunctionExpression":
    case "FunctionExpression":
    case "FunctionDeclaration":
    case "ObjectMethod":
    case "ClassMethod":
    case "ClassPrivateMethod":
      return findInFunction(node, allowed);
    case "ClassDeclaration":
    case "ClassExpression":
      return findInClass(node, allowed);
    case "CatchClause":
      return findInCatch(node, allowed);
    case "BlockStatement":
    case "StaticBlock":
      return findInStatements(node.body, new Set(allowed));
    case "SwitchStatement":
      return findInSwitch(node, allowed);
    case "ForStatement":
      return findInFor(node, allowed);
    case "ForInStatement":
    case "ForOfStatement":
      return findInForEach(node, allowed);
    default: {
      const keys = t.VISITOR_KEYS[node.type] ?? [];
      return findUnboundInChildren(
        keys.filter((key) => !SKIP_VISITOR_KEYS.has(key)).map((key) => Reflect.get(node, key)),
        allowed,
      );
    }
  }
}
