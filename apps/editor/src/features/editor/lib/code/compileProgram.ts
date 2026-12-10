import { parseExpression } from "@babel/parser";
import * as t from "@babel/types";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import {
  MAX_PAGE_PROGRAM_BYTES,
  PAGE_PROGRAM_VERSION,
  type Expr,
  type FnExpr,
  type PageProgram,
  type Pattern,
  type ProgramBinding,
  type Prop,
  type Spread,
  type Stmt,
} from "@webbuilder/site-runtime/program/types";
import type { Preamble } from "./customCode";
import {
  REMOVE,
  collectBoundElements,
  namesRead,
  parseExpr,
  parseStatements,
  stripNode,
  stripStatements,
  topLevelNames,
  type BoundElement,
} from "./codeAst";

/**
 * Compiles a page's code into a PageProgram: data sites evaluate to render the code's first
 * frame on the server. Code it cannot express becomes "bad" in place, so only what reads it
 * falls back to the static page.
 */

const BAD: Expr = { k: "bad" };
class Unsupported extends Error {}

const lit = (v: string | number | boolean | null): Expr => ({ k: "lit", v });

const UNARY = new Set(["!", "-", "+", "~", "typeof", "void"]);
const BINARY = new Set(["+", "-", "*", "/", "%", "**", "==", "!=", "===", "!==", "<", ">", "<=", ">=", "&", "|", "^", "<<", ">>", ">>>"]);

function spread(node: t.SpreadElement): Spread {
  return { k: "spread", a: toExpr(node.argument) };
}

function args(list: readonly t.Node[]): (Expr | Spread)[] {
  return list.map((arg) => (t.isSpreadElement(arg) ? spread(arg) : toExpr(arg)));
}

function propKey(node: t.ObjectProperty | t.ObjectMethod): string | Expr {
  if (node.computed) return toExpr(node.key);
  if (t.isIdentifier(node.key)) return node.key.name;
  if (t.isStringLiteral(node.key)) return node.key.value;
  if (t.isNumericLiteral(node.key)) return String(node.key.value);
  return BAD;
}

function toExpr(node: t.Node | null | undefined): Expr {
  if (!node) return BAD;
  switch (node.type) {
    case "StringLiteral":
    case "NumericLiteral":
    case "BooleanLiteral":
      return lit(node.value);
    case "NullLiteral":
      return lit(null);
    case "Identifier":
      return { k: "id", n: node.name };
    case "TemplateLiteral":
      return { k: "tpl", q: node.quasis.map((q) => q.value.cooked ?? q.value.raw), e: node.expressions.map(toExpr) };
    case "ArrayExpression":
      if (node.elements.some((el) => el === null)) return BAD;
      return { k: "arr", e: args(node.elements.filter((el): el is NonNullable<typeof el> => el !== null)) };
    case "ObjectExpression": {
      const props: (Prop | Spread)[] = [];
      for (const prop of node.properties) {
        if (t.isSpreadElement(prop)) props.push(spread(prop));
        else if (t.isObjectProperty(prop)) props.push({ k: "prop", key: propKey(prop), v: toExpr(prop.value) });
        else if (prop.kind === "method") props.push({ k: "prop", key: propKey(prop), v: fn(prop) });
        else return BAD;
      }
      return { k: "obj", p: props };
    }
    case "MemberExpression":
    case "OptionalMemberExpression": {
      if (t.isPrivateName(node.property)) return BAD;
      const p = node.computed ? toExpr(node.property) : t.isIdentifier(node.property) ? lit(node.property.name) : BAD;
      return {
        k: "mem",
        o: toExpr(node.object),
        p,
        ...(node.type === "OptionalMemberExpression" ? { ch: true, ...(node.optional ? { opt: true } : {}) } : {}),
      };
    }
    case "CallExpression":
    case "OptionalCallExpression":
      if (!t.isExpression(node.callee) || t.isSuper(node.callee) || t.isImport(node.callee)) return BAD;
      return {
        k: "call",
        f: toExpr(node.callee),
        a: args(node.arguments),
        ...(node.type === "OptionalCallExpression" ? { ch: true, ...(node.optional ? { opt: true } : {}) } : {}),
      };
    case "UnaryExpression":
      return UNARY.has(node.operator) ? { k: "un", op: node.operator, a: toExpr(node.argument) } : BAD;
    case "BinaryExpression":
      if (!BINARY.has(node.operator) || t.isPrivateName(node.left)) return BAD;
      return { k: "bin", op: node.operator, l: toExpr(node.left), r: toExpr(node.right) };
    case "LogicalExpression":
      return { k: "log", op: node.operator, l: toExpr(node.left), r: toExpr(node.right) };
    case "ConditionalExpression":
      return { k: "cond", c: toExpr(node.test), y: toExpr(node.consequent), n: toExpr(node.alternate) };
    case "SequenceExpression":
      return { k: "seq", e: node.expressions.map(toExpr) };
    case "ArrowFunctionExpression":
    case "FunctionExpression":
      return fn(node);
    case "ParenthesizedExpression":
      return toExpr(node.expression);
    default:
      return BAD;
  }
}

function pattern(node: t.Node): Pattern {
  if (t.isIdentifier(node)) return { k: "id", n: node.name };
  if (t.isAssignmentPattern(node)) return { k: "def", p: pattern(node.left), d: toExpr(node.right) };
  if (t.isArrayPattern(node)) {
    const entries: (Pattern | null)[] = [];
    let rest: Pattern | undefined;
    for (const el of node.elements) {
      if (el === null) entries.push(null);
      else if (t.isRestElement(el)) rest = pattern(el.argument);
      else entries.push(pattern(el));
    }
    return { k: "arrp", e: entries, ...(rest ? { rest } : {}) };
  }
  if (t.isObjectPattern(node)) {
    const entries: { key: string; v: Pattern }[] = [];
    let rest: string | undefined;
    for (const prop of node.properties) {
      if (t.isRestElement(prop)) {
        if (!t.isIdentifier(prop.argument)) throw new Unsupported();
        rest = prop.argument.name;
        continue;
      }
      const key = propKey(prop);
      if (typeof key !== "string") throw new Unsupported();
      entries.push({ key, v: pattern(prop.value) });
    }
    return { k: "objp", p: entries, ...(rest !== undefined ? { rest } : {}) };
  }
  throw new Unsupported();
}

function fn(node: t.Function): Expr {
  if (node.async || node.generator) return BAD;
  let params: Pattern[];
  try {
    params = node.params.map(pattern);
  } catch {
    return BAD;
  }
  if (t.isBlockStatement(node.body)) return { k: "fn", p: params, b: statements(node.body.body) };
  return { k: "fn", p: params, b: toExpr(node.body) };
}

function namesOf(node: t.Node): string[] {
  return Object.keys(t.getBindingIdentifiers(node, false, true));
}

function declaration(node: t.VariableDeclaration): Stmt[] {
  return node.declarations.map((decl): Stmt => {
    try {
      return { k: "let", p: pattern(decl.id), ...(decl.init ? { i: toExpr(decl.init) } : {}) };
    } catch {
      return { k: "unknown", n: namesOf(decl.id) };
    }
  });
}

function functionDeclaration(node: t.FunctionDeclaration): Stmt {
  const name = node.id?.name ?? "";
  const compiled = fn(node);
  return compiled.k === "fn" ? { k: "fun", n: name, f: compiled as FnExpr } : { k: "unknown", n: [name] };
}

function statement(node: t.Statement): Stmt[] {
  switch (node.type) {
    case "VariableDeclaration":
      return declaration(node);
    case "FunctionDeclaration":
      return node.id ? [functionDeclaration(node)] : [];
    case "ReturnStatement":
      return [{ k: "ret", ...(node.argument ? { a: toExpr(node.argument) } : {}) }];
    case "IfStatement":
      return [{
        k: "if",
        c: toExpr(node.test),
        y: statement(node.consequent),
        ...(node.alternate ? { n: statement(node.alternate) } : {}),
      }];
    case "ExpressionStatement":
      return [{ k: "expr", e: toExpr(node.expression) }];
    case "BlockStatement":
      return [{ k: "block", b: statements(node.body) }];
    case "EmptyStatement":
      return [];
    default:
      return [{ k: "bad" }];
  }
}

function statements(list: readonly t.Statement[]): Stmt[] {
  return list.flatMap(statement);
}

/** Module and component-body declarations; effects and other statements are left out. */
function declarations(list: readonly t.Statement[]): Stmt[] {
  const out: Stmt[] = [];
  for (const node of list) {
    if (t.isVariableDeclaration(node)) out.push(...declaration(node));
    else if (t.isFunctionDeclaration(node) && node.id) out.push(functionDeclaration(node));
    else if (t.isClassDeclaration(node) && node.id) out.push({ k: "unknown", n: [node.id.name] });
  }
  return out;
}

function imports(source: string): Record<string, [string, string]> {
  const out: Record<string, [string, string]> = {};
  for (const node of parseStatements("imports", source)) {
    if (!t.isImportDeclaration(node) || node.importKind === "type" || node.importKind === "typeof") continue;
    const specifier = node.source.value;
    for (const spec of node.specifiers) {
      if (t.isImportDefaultSpecifier(spec)) out[spec.local.name] = [specifier, "default"];
      else if (t.isImportNamespaceSpecifier(spec)) out[spec.local.name] = [specifier, "*"];
      else if (spec.importKind !== "type" && spec.importKind !== "typeof") {
        out[spec.local.name] = [specifier, t.isIdentifier(spec.imported) ? spec.imported.name : spec.imported.value];
      }
    }
  }
  return out;
}

/** A binding expression without its TypeScript, or "bad" when it has syntax the runtime rejects. */
function stripped(node: t.Node): Expr {
  try {
    const next = stripNode("binding", node);
    return next === REMOVE ? BAD : toExpr(next);
  } catch {
    return BAD;
  }
}

function bindingExpr(source: string): Expr {
  try {
    return stripped(parseExpr(source));
  } catch {
    return BAD;
  }
}

function bindingProps(entries: readonly string[]): (Prop | Spread)[] {
  const out: (Prop | Spread)[] = [];
  for (const source of entries) {
    let tag: t.Expression;
    try {
      tag = parseExpression(`<x ${source} />`, { plugins: ["jsx", "typescript"] });
    } catch {
      continue;
    }
    if (!t.isJSXElement(tag)) continue;
    for (const attr of tag.openingElement.attributes) {
      if (t.isJSXSpreadAttribute(attr)) {
        out.push({ k: "spread", a: stripped(attr.argument) });
        continue;
      }
      const key = t.isJSXIdentifier(attr.name) ? attr.name.name : `${attr.name.namespace.name}:${attr.name.name.name}`;
      if (attr.value === null || attr.value === undefined) out.push({ k: "prop", key, v: lit(true) });
      else if (t.isStringLiteral(attr.value)) out.push({ k: "prop", key, v: lit(attr.value.value) });
      else if (t.isJSXExpressionContainer(attr.value)) {
        if (t.isJSXEmptyExpression(attr.value.expression)) continue;
        out.push({ k: "prop", key, v: stripped(attr.value.expression) });
      } else out.push({ k: "prop", key, v: BAD });
    }
  }
  return out;
}

function binding(element: BoundElement, itemIsImplicit: boolean): ProgramBinding {
  const candidates = new Set(element.scope);
  if (itemIsImplicit) candidates.add("item");
  const scope = candidates.size > 0 ? [...namesRead(element, candidates)] : [];
  return {
    ...(element.visible !== undefined ? { v: bindingExpr(element.visible) } : {}),
    ...(element.text !== undefined
      ? { x: element.text.map((segment) => (typeof segment === "string" ? segment : bindingExpr(segment.expr))) }
      : {}),
    ...(element.props !== undefined ? { p: bindingProps(element.props) } : {}),
    ...(scope.length > 0 ? { s: scope } : {}),
  };
}

/** The page's program, or undefined when it has no bindings or the program would be too large to store. */
export function compilePageProgram(preamble: Preamble, elements: readonly EditorElement[]): PageProgram | undefined {
  const bound = collectBoundElements(elements, []);
  if (bound.length === 0) return undefined;
  const importNames = imports(preamble.imports);
  const top = stripStatements("top", parseStatements("top", preamble.top));
  const body = stripStatements("body", parseStatements("body", preamble.body));
  const declared = new Set([...Object.keys(importNames), ...topLevelNames(top)]);
  const itemIsImplicit = !declared.has("item") && !topLevelNames(body).has("item");
  const bindings: Record<string, ProgramBinding> = {};
  for (const element of bound) bindings[element.id] = binding(element, itemIsImplicit);
  const program: PageProgram = {
    v: PAGE_PROGRAM_VERSION,
    imports: importNames,
    top: declarations(top),
    body: declarations(body),
    bindings,
  };
  if (new TextEncoder().encode(JSON.stringify(program)).length > MAX_PAGE_PROGRAM_BYTES) return undefined;
  return program;
}

