import { parse, parseExpression } from "@babel/parser";
import * as t from "@babel/types";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { readRepeat } from "@webbuilder/site-runtime/elements/lib/repeat";
import {
  MAX_CODE_PROPS,
  MAX_CODE_PROP_LENGTH,
  readCodeText,
  readCodeVisible,
  type CodeTextSegment,
} from "./customCode";

/** Parsing and TypeScript stripping shared by the page code compilers (runtime JS and program). */

export type Section = "imports" | "top" | "body" | "binding";

export class RuntimeCompileError extends Error {
  readonly line: number | undefined;
  readonly column: number | undefined;
  constructor(section: Section, message: string, loc?: { readonly line: number; readonly column: number } | null) {
    super(loc ? `${section} (line ${loc.line}): ${message}` : `${section}: ${message}`);
    this.line = loc?.line;
    this.column = loc === null || loc === undefined ? undefined : loc.column + 1;
  }
}

export interface BoundElement {
  readonly id: string;
  readonly visible: string | undefined;
  readonly text: readonly CodeTextSegment[] | undefined;
  readonly props: readonly string[] | undefined;
  /** Parameter names of the enclosing `.map()`s, outermost first. */
  readonly scope: readonly string[];
}

export const REMOVE = Symbol("remove");

export const TS_ONLY_FIELDS = [
  "typeAnnotation",
  "returnType",
  "typeParameters",
  "typeArguments",
  "superTypeParameters",
  "superTypeArguments",
  "implements",
  "accessibility",
  "definite",
  "abstract",
  "override",
  "readonly",
  "declare",
] as const;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isNode(value: unknown): value is t.Node {
  return isRecord(value) && typeof value.type === "string" && value.type in t.VISITOR_KEYS;
}

export function readCodeProps(id: string, settings: unknown): readonly string[] | undefined {
  if (!isRecord(settings) || !Array.isArray(settings.codeProps)) return undefined;
  const props = settings.codeProps.filter(
    (entry): entry is string => typeof entry === "string" && entry.trim().length > 0,
  );
  if (props.some((entry) => entry.length > MAX_CODE_PROP_LENGTH)) {
    throw new RuntimeCompileError(
      "binding",
      `element "${id}" has a code prop longer than ${MAX_CODE_PROP_LENGTH} characters.`,
    );
  }
  return props.length > 0 ? props.slice(0, MAX_CODE_PROPS) : undefined;
}

/** Elements with code bindings, with the `.map()` parameter names each one can read. */
export function collectBoundElements(
  elements: readonly EditorElement[],
  out: BoundElement[],
  scope: readonly string[] = [],
): BoundElement[] {
  for (const element of elements) {
    const visible = readCodeVisible(element.settings);
    const text = readCodeText(element.settings);
    const repeat = readRepeat(element.settings);
    const codeProps = readCodeProps(element.id, element.settings);
    const props = repeat ? [...(codeProps ?? []), `items={${repeat.items}}`] : codeProps;
    if (visible !== undefined || text !== undefined || props !== undefined) {
      out.push({ id: element.id, visible, text, props, scope });
    }
    if (!("elements" in element) || !Array.isArray(element.elements)) continue;
    collectBoundElements(element.elements, out, repeat ? [...scope, ...repeat.params] : scope);
  }
  return out;
}

export function isRemovedDeclaration(node: t.Node): boolean {
  return (
    t.isTSTypeAliasDeclaration(node) ||
    t.isTSInterfaceDeclaration(node) ||
    t.isTSDeclareFunction(node) ||
    t.isTSDeclareMethod(node) ||
    t.isTSIndexSignature(node) ||
    (t.isTSModuleDeclaration(node) && node.declare === true) ||
    (t.isTSEnumDeclaration(node) && node.declare === true) ||
    (t.isVariableDeclaration(node) && node.declare === true) ||
    (t.isClassDeclaration(node) && node.declare === true) ||
    (t.isClassProperty(node) && node.declare === true)
  );
}

export function rejectionFor(node: t.Node): string | null {
  if (t.isJSXElement(node) || t.isJSXFragment(node)) {
    return "JSX is not supported here; put markup in the returned JSX and bind it with codeVisible, codeText or codeProps.";
  }
  if (t.isImportDeclaration(node)) return "imports belong at the top of the file.";
  if (t.isExportNamedDeclaration(node) || t.isExportDefaultDeclaration(node) || t.isExportAllDeclaration(node)) {
    return "exports are not supported in page code.";
  }
  if (t.isImport(node) || t.isImportExpression(node)) return "dynamic import() is not supported at runtime.";
  if (t.isMetaProperty(node) && node.meta.name === "import") return "import.meta is not supported at runtime.";
  if (t.isTSEnumDeclaration(node)) return "enums are not supported; use a const object.";
  if (t.isTSModuleDeclaration(node)) return "namespaces are not supported.";
  if (t.isTSParameterProperty(node)) return "constructor parameter properties are not supported.";
  if (t.isTSImportEqualsDeclaration(node) || t.isTSExportAssignment(node)) return "this TypeScript module syntax is not supported.";
  return null;
}

/** Removes TypeScript-only syntax in place; returns the node to keep, or REMOVE for a type-only declaration. */
export function stripNode(section: Section, input: t.Node): t.Node | typeof REMOVE {
  let node = input;
  while (
    t.isTSAsExpression(node) ||
    t.isTSSatisfiesExpression(node) ||
    t.isTSNonNullExpression(node) ||
    t.isTSTypeAssertion(node) ||
    t.isTSInstantiationExpression(node)
  ) {
    node = node.expression;
  }
  if (isRemovedDeclaration(node)) return REMOVE;
  const rejection = rejectionFor(node);
  if (rejection) throw new RuntimeCompileError(section, rejection, node.loc?.start);

  if (t.isFunction(node)) {
    node.params = node.params.filter((param) => !(t.isIdentifier(param) && param.name === "this"));
  }
  for (const field of TS_ONLY_FIELDS) Reflect.deleteProperty(node, field);
  if (t.isIdentifier(node) || t.isObjectPattern(node) || t.isArrayPattern(node) || t.isRestElement(node)) {
    node.optional = null;
  }
  if (t.isClassProperty(node) || t.isClassMethod(node) || t.isClassPrivateMethod(node) || t.isClassPrivateProperty(node)) {
    Reflect.deleteProperty(node, "optional");
  }

  for (const key of t.VISITOR_KEYS[node.type] ?? []) {
    const child: unknown = Reflect.get(node, key);
    if (Array.isArray(child)) {
      const kept: unknown[] = [];
      for (const item of child) {
        if (!isNode(item)) {
          kept.push(item);
          continue;
        }
        const next = stripNode(section, item);
        if (next !== REMOVE) kept.push(next);
      }
      Reflect.set(node, key, kept);
    } else if (isNode(child)) {
      const next = stripNode(section, child);
      if (next === REMOVE) throw new RuntimeCompileError(section, "a type-only declaration cannot appear here.", child.loc?.start);
      Reflect.set(node, key, next);
    }
  }
  if (node.type.startsWith("TS")) {
    throw new RuntimeCompileError(section, `TypeScript syntax ${node.type} is not supported.`, node.loc?.start);
  }
  return node;
}

export function syntaxErrorLoc(err: unknown): { line: number; column: number } | null {
  if (!(err instanceof Error) || !("loc" in err) || !isRecord(err.loc)) return null;
  const { line, column } = err.loc;
  return typeof line === "number" && typeof column === "number" ? { line, column } : null;
}

export function parseStatements(section: Section, source: string): t.Statement[] {
  try {
    return parse(source, {
      sourceType: "module",
      plugins: ["typescript", "jsx"],
      allowReturnOutsideFunction: true,
    }).program.body;
  } catch (err) {
    const message = err instanceof Error ? err.message.replace(/\s*\(\d+:\d+\)$/, "") : "could not be parsed.";
    throw new RuntimeCompileError(section, message, syntaxErrorLoc(err));
  }
}

export function parseExpr(source: string): t.Expression {
  try {
    return parseExpression(source, { plugins: ["typescript", "jsx"] });
  } catch (err) {
    const message = err instanceof Error ? err.message.replace(/\s*\(\d+:\d+\)$/, "") : "could not be parsed.";
    throw new RuntimeCompileError("binding", `${message} in \`${source}\``);
  }
}

export function stripStatements(section: Section, statements: readonly t.Statement[]): t.Statement[] {
  const kept: t.Statement[] = [];
  for (const statement of statements) {
    const next = stripNode(section, statement);
    if (next !== REMOVE && t.isStatement(next)) kept.push(next);
  }
  return kept;
}

export function topLevelNames(statements: readonly t.Statement[]): Set<string> {
  const names = new Set<string>();
  for (const statement of statements) {
    for (const name of Object.keys(t.getBindingIdentifiers(statement, false, true))) names.add(name);
  }
  return names;
}

/** Whether code refers to a variable named `name` (not a property or key of that name). */
export function referencesName(node: t.Node | null | undefined, name: string): boolean {
  if (!node) return false;
  if (t.isIdentifier(node)) return node.name === name;
  if (t.isMemberExpression(node) || t.isOptionalMemberExpression(node)) {
    return referencesName(node.object, name) || (node.computed && referencesName(node.property, name));
  }
  if (t.isObjectProperty(node) || t.isObjectMethod(node)) {
    if (node.computed && referencesName(node.key, name)) return true;
    return t.isObjectProperty(node) ? referencesName(node.value, name) : referencesName(node.body, name);
  }
  for (const key of t.VISITOR_KEYS[node.type] ?? []) {
    const child: unknown = Reflect.get(node, key);
    if (Array.isArray(child)) {
      if (child.some((c) => isNode(c) && referencesName(c, name))) return true;
    } else if (isNode(child) && referencesName(child, name)) {
      return true;
    }
  }
  return false;
}

/** Which of `names` an element's bindings read. */
export function namesRead(element: BoundElement, names: ReadonlySet<string>): Set<string> {
  const nodes: t.Node[] = [];
  if (element.visible !== undefined) nodes.push(parseExpr(element.visible));
  for (const segment of element.text ?? []) if (typeof segment !== "string") nodes.push(parseExpr(segment.expr));
  if (element.props !== undefined) nodes.push(parseExpr(`<x ${element.props.join(" ")} />`));
  const read = new Set<string>();
  for (const name of names) if (nodes.some((node) => referencesName(node, name))) read.add(name);
  return read;
}

