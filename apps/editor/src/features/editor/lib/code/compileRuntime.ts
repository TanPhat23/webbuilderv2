import { parse, parseExpression } from "@babel/parser";
import { generate } from "@babel/generator";
import * as t from "@babel/types";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import {
  MAX_COMPILED_JS_LENGTH,
  RUNTIME_ALLOWED_MODULES,
  isRuntimeModuleSpecifier,
} from "@webbuilder/site-runtime/preview/codeRuntimeContract";
import {
  MAX_CODE_PROPS,
  MAX_CODE_PROP_LENGTH,
  isEmptyPreamble,
  readCodeText,
  readCodeVisible,
  type CodeTextSegment,
  type Preamble,
} from "./customCode";
import { readRepeat } from "@webbuilder/site-runtime/elements/lib/repeat";

export type CompileRuntimeResult =
  | { readonly ok: true; readonly compiledJs: string }
  | { readonly ok: false; readonly error: string; readonly line?: number; readonly column?: number };

type Section = "imports" | "top" | "body" | "binding";

class RuntimeCompileError extends Error {
  readonly line: number | undefined;
  readonly column: number | undefined;
  constructor(section: Section, message: string, loc?: { readonly line: number; readonly column: number } | null) {
    super(loc ? `${section} (line ${loc.line}): ${message}` : `${section}: ${message}`);
    this.line = loc?.line;
    this.column = loc === null || loc === undefined ? undefined : loc.column + 1;
  }
}

/** A `.map()` parameter an element can read: the value (or index) of the list at `depth`. */
interface ScopeName {
  readonly name: string;
  readonly depth: number;
  readonly field: "value" | "index";
}

interface BoundElement {
  readonly id: string;
  readonly visible: string | undefined;
  readonly text: readonly CodeTextSegment[] | undefined;
  readonly props: readonly string[] | undefined;
  /** Parameters of the enclosing `.map()`s, outermost first. */
  readonly scope: readonly ScopeName[];
}

const COLLECTION_TYPES: ReadonlySet<string> = new Set(["CMSContentList", "CMSContentGrid"]);

const REMOVE = Symbol("remove");

const TS_ONLY_FIELDS = [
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNode(value: unknown): value is t.Node {
  return isRecord(value) && typeof value.type === "string" && value.type in t.VISITOR_KEYS;
}

function readCodeProps(id: string, settings: unknown): readonly string[] | undefined {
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

/**
 * Elements with code bindings. Each CMS list an element is inside adds one level of runtime scope;
 * a `.map()` list also names its value and index for the elements inside it.
 */
function collectBoundElements(
  elements: readonly EditorElement[],
  out: BoundElement[],
  scope: readonly ScopeName[] = [],
  depth = 0,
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
    if (!COLLECTION_TYPES.has(element.type)) {
      collectBoundElements(element.elements, out, scope, depth);
      continue;
    }
    const inner: ScopeName[] = [...scope];
    const [valueName, indexName] = repeat?.params ?? [];
    if (valueName) inner.push({ name: valueName, depth, field: "value" });
    if (indexName) inner.push({ name: indexName, depth, field: "index" });
    collectBoundElements(element.elements, out, inner, depth + 1);
  }
  return out;
}

function isRemovedDeclaration(node: t.Node): boolean {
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

function rejectionFor(node: t.Node): string | null {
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
function stripNode(section: Section, input: t.Node): t.Node | typeof REMOVE {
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

function syntaxErrorLoc(err: unknown): { line: number; column: number } | null {
  if (!(err instanceof Error) || !("loc" in err) || !isRecord(err.loc)) return null;
  const { line, column } = err.loc;
  return typeof line === "number" && typeof column === "number" ? { line, column } : null;
}

function parseStatements(section: Section, source: string): t.Statement[] {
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

function parseExpr(source: string): t.Expression {
  try {
    return parseExpression(source, { plugins: ["typescript", "jsx"] });
  } catch (err) {
    const message = err instanceof Error ? err.message.replace(/\s*\(\d+:\d+\)$/, "") : "could not be parsed.";
    throw new RuntimeCompileError("binding", `${message} in \`${source}\``);
  }
}

function emit(node: t.Node): string {
  return generate(node, { comments: false }).code;
}

function stripStatements(section: Section, statements: readonly t.Statement[]): t.Statement[] {
  const kept: t.Statement[] = [];
  for (const statement of statements) {
    const next = stripNode(section, statement);
    if (next !== REMOVE && t.isStatement(next)) kept.push(next);
  }
  return kept;
}

function emitStripped(expression: t.Expression): string {
  const next = stripNode("binding", expression);
  if (next === REMOVE || !t.isExpression(next)) throw new RuntimeCompileError("binding", "a binding must be an expression.");
  return emit(next);
}

function stripExpression(source: string): string {
  return emitStripped(parseExpr(source));
}

function requireCall(specifier: string): t.CallExpression {
  return t.callExpression(t.identifier("__require"), [t.stringLiteral(specifier)]);
}

interface CompiledImports {
  readonly code: string;
  readonly bound: ReadonlySet<string>;
}

function compileImports(source: string): CompiledImports {
  const out: t.Statement[] = [];
  const bound = new Set<string>();
  for (const statement of parseStatements("imports", source)) {
    if (!t.isImportDeclaration(statement)) {
      throw new RuntimeCompileError("imports", "only import statements belong in the imports.", statement.loc?.start);
    }
    if (statement.importKind === "type" || statement.importKind === "typeof") continue;
    const specifier = statement.source.value;
    if (!isRuntimeModuleSpecifier(specifier)) {
      throw new RuntimeCompileError(
        "imports",
        `"${specifier}" is not available at runtime. Allowed modules: ${RUNTIME_ALLOWED_MODULES.join(", ")}.`,
        statement.loc?.start,
      );
    }
    const valueSpecifiers = statement.specifiers.filter(
      (spec) => !(t.isImportSpecifier(spec) && (spec.importKind === "type" || spec.importKind === "typeof")),
    );
    if (statement.specifiers.length === 0) {
      out.push(t.expressionStatement(requireCall(specifier)));
      continue;
    }
    const named: t.ObjectProperty[] = [];
    for (const spec of valueSpecifiers) {
      assertNotReserved("imports", spec.local);
      bound.add(spec.local.name);
      if (t.isImportDefaultSpecifier(spec)) {
        out.push(
          t.variableDeclaration("const", [
            t.variableDeclarator(
              t.identifier(spec.local.name),
              t.logicalExpression("??", t.memberExpression(requireCall(specifier), t.identifier("default")), requireCall(specifier)),
            ),
          ]),
        );
      } else if (t.isImportNamespaceSpecifier(spec)) {
        out.push(t.variableDeclaration("const", [t.variableDeclarator(t.identifier(spec.local.name), requireCall(specifier))]));
      } else {
        const key = t.isIdentifier(spec.imported) ? t.identifier(spec.imported.name) : t.stringLiteral(spec.imported.value);
        const shorthand = t.isIdentifier(spec.imported) && spec.imported.name === spec.local.name;
        named.push(t.objectProperty(key, t.identifier(spec.local.name), false, shorthand));
      }
    }
    if (named.length > 0) {
      out.push(t.variableDeclaration("const", [t.variableDeclarator(t.objectPattern(named), requireCall(specifier))]));
    }
  }
  return { code: out.map(emit).join("\n"), bound };
}

const RESERVED_IDENTIFIERS: ReadonlySet<string> = new Set([
  "__wbBindings", "__wbText", "__wbWarn", "__require", "__cn", "__wbProps", "__wbItem", "__wbItems",
]);

function assertNotReserved(section: Section, identifier: t.Identifier): void {
  if (RESERVED_IDENTIFIERS.has(identifier.name)) {
    throw new RuntimeCompileError(section, `"${identifier.name}" is a reserved identifier; choose another name.`, identifier.loc?.start);
  }
}

function assertNoReservedDeclarations(section: Section, statements: readonly t.Statement[]): void {
  for (const statement of statements) {
    for (const identifier of Object.values(t.getBindingIdentifiers(statement, false, true))) {
      if (t.isIdentifier(identifier)) assertNotReserved(section, identifier);
    }
  }
}

function topLevelNames(statements: readonly t.Statement[]): Set<string> {
  const names = new Set<string>();
  for (const statement of statements) {
    for (const name of Object.keys(t.getBindingIdentifiers(statement, false, true))) names.add(name);
  }
  return names;
}

function propKey(name: t.JSXIdentifier | t.JSXNamespacedName): string {
  return t.isJSXIdentifier(name) ? name.name : `${name.namespace.name}:${name.name.name}`;
}

function compileProps(entries: readonly string[]): string {
  const parts: string[] = [];
  for (const source of entries) {
    let tag: t.Expression;
    try {
      tag = parseExpression(`<x ${source} />`, { plugins: ["jsx", "typescript"] });
    } catch {
      throw new RuntimeCompileError("binding", `could not read the attribute \`${source}\`.`);
    }
    if (!t.isJSXElement(tag)) throw new RuntimeCompileError("binding", `could not read the attribute \`${source}\`.`);
    for (const attr of tag.openingElement.attributes) {
      if (t.isJSXSpreadAttribute(attr)) {
        parts.push(`...(${emitStripped(attr.argument)})`);
        continue;
      }
      const key = JSON.stringify(propKey(attr.name));
      if (attr.value === null || attr.value === undefined) {
        parts.push(`${key}: true`);
      } else if (t.isStringLiteral(attr.value)) {
        parts.push(`${key}: ${JSON.stringify(attr.value.value)}`);
      } else if (t.isJSXExpressionContainer(attr.value)) {
        if (t.isJSXEmptyExpression(attr.value.expression)) continue;
        parts.push(`${key}: (${emitStripped(attr.value.expression)})`);
      } else {
        throw new RuntimeCompileError("binding", `JSX is not supported as the value of ${propKey(attr.name)}.`);
      }
    }
  }
  return `{ ${parts.join(", ")} }`;
}

/** Whether code refers to a variable named `name` (not a property or key of that name). */
function referencesName(node: t.Node | null | undefined, name: string): boolean {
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
function namesRead(element: BoundElement, names: ReadonlySet<string>): Set<string> {
  const nodes: t.Node[] = [];
  if (element.visible !== undefined) nodes.push(parseExpr(element.visible));
  for (const segment of element.text ?? []) if (typeof segment !== "string") nodes.push(parseExpr(segment.expr));
  if (element.props !== undefined) nodes.push(parseExpr(`<x ${element.props.join(" ")} />`));
  const read = new Set<string>();
  for (const name of names) if (nodes.some((node) => referencesName(node, name))) read.add(name);
  return read;
}

/**
 * Declarations of the list values an element reads, from the runtime's `__wbItem` (the CMS item)
 * and `__wbItems` (the enclosing lists' values, outermost first). An inner parameter hides an
 * outer one of the same name; the implicit `item` is the CMS item unless a parameter is named so.
 */
function scopeDeclarations(element: BoundElement, itemIsImplicit: boolean): string[] {
  const candidates = new Set(element.scope.map((entry) => entry.name));
  if (itemIsImplicit) candidates.add("item");
  if (candidates.size === 0) return [];
  const read = namesRead(element, candidates);
  const declarations: string[] = [];
  const declared = new Set<string>();
  for (const entry of [...element.scope].reverse()) {
    if (!read.has(entry.name) || declared.has(entry.name)) continue;
    declared.add(entry.name);
    declarations.push(`const ${entry.name} = __wbItems[${entry.depth}]?.${entry.field};`);
  }
  if (itemIsImplicit && read.has("item") && !declared.has("item")) declarations.push("const item = __wbItem;");
  return declarations;
}

function compileBinding(element: BoundElement, itemIsImplicit = false): string {
  const fields: string[] = [];
  if (element.visible !== undefined) fields.push(`visible: Boolean(${stripExpression(element.visible)})`);
  if (element.text !== undefined) {
    const segments = element.text.map((segment) =>
      typeof segment === "string" ? JSON.stringify(segment) : `__wbText(${stripExpression(segment.expr)})`,
    );
    fields.push(`text: [${segments.join(", ")}].join("")`);
  }
  if (element.props !== undefined) fields.push(`props: ${compileProps(element.props)}`);
  const id = JSON.stringify(element.id);
  const declarations = scopeDeclarations(element, itemIsImplicit);
  if (declarations.length > 0) {
    // Computed by the runtime for each list value the element renders.
    return `__wbBindings[${id}] = { item: (__wbItem, __wbItems) => { ${declarations.join(" ")} return { ${fields.join(", ")} }; } };`;
  }
  return [
    "try {",
    `  __wbBindings[${id}] = { ${fields.join(", ")} };`,
    "} catch (__wbError) {",
    `  __wbWarn(${id}, __wbError);`,
    "}",
  ].join("\n");
}

const RUNTIME_HELPERS = [
  'const __wbText = (value) => (value === null || value === undefined || typeof value === "boolean" ? "" : String(value));',
  'const __wbWarn = (id, error) => { if (typeof console !== "undefined") console.warn(`[code-runtime] binding for element ${id} failed`, error); };',
].join("\n");

/** The runtime evaluates the output with `new Function`, so it must parse as a plain-script function body. */
function assertRunsAsFunctionBody(compiledJs: string): void {
  try {
    parse(`function __f(__require, __cn) {\n${compiledJs}\n}`, { sourceType: "script" });
  } catch (err) {
    const message = err instanceof Error ? err.message.replace(/\s*\(\d+:\d+\)$/, "") : "it could not be parsed.";
    throw new RuntimeCompileError("binding", `the page code cannot run as a function body: ${message}`);
  }
}

function compileUnsafe(preamble: Preamble, elements: readonly EditorElement[]): string {
  const bound = collectBoundElements(elements, []);
  if (isEmptyPreamble(preamble) && bound.length === 0) return "";

  const imports = compileImports(preamble.imports);
  const topStatements = parseStatements("top", preamble.top);
  for (const statement of topStatements) {
    if (t.isReturnStatement(statement)) {
      throw new RuntimeCompileError("top", "top-level code cannot return.", statement.loc?.start);
    }
  }
  assertNoReservedDeclarations("top", topStatements);
  const top = stripStatements("top", topStatements);
  const bodyStatements = parseStatements("body", preamble.body);
  assertNoReservedDeclarations("body", bodyStatements);
  for (const statement of bodyStatements) {
    if (t.isReturnStatement(statement)) {
      throw new RuntimeCompileError("body", "the component body cannot return before the JSX.", statement.loc?.start);
    }
  }
  const body = stripStatements("body", bodyStatements);
  const declared = new Set([...imports.bound, ...topLevelNames(top)]);

  const lines = ['"use strict";', RUNTIME_HELPERS];
  if (!declared.has("cn")) lines.push("const cn = __cn;");
  if (!declared.has("React")) lines.push('const React = __require("react");');
  if (!declared.has("useCollection") && /\buseCollection\b/.test(`${preamble.top}\n${preamble.body}`)) {
    lines.push('const useCollection = __require("@/cms").useCollection;');
  }
  if (imports.code) lines.push(imports.code);
  if (top.length > 0) lines.push(top.map(emit).join("\n"));
  lines.push("return function useCompiledPageBindings(__wbProps) {");
  if (body.length > 0) lines.push(body.map(emit).join("\n"));
  lines.push("const __wbBindings = Object.create(null);");
  const itemIsImplicit = !declared.has("item") && !topLevelNames(body).has("item");
  for (const element of bound) lines.push(compileBinding(element, itemIsImplicit));
  lines.push("return __wbBindings;", "};");
  const compiledJs = lines.join("\n");

  assertRunsAsFunctionBody(compiledJs);
  return compiledJs;
}

/**
 * Compiles the page's preamble and element code bindings into the body of a
 * factory `(__require, __cn) => useCompiledPageBindings`, run by site-runtime's
 * CodeBindingsProvider on the client.
 */
export function compilePageRuntime(preamble: Preamble, elements: readonly EditorElement[]): CompileRuntimeResult {
  try {
    const compiledJs = compileUnsafe(preamble, elements);
    if (compiledJs.length > MAX_COMPILED_JS_LENGTH) {
      return { ok: false, error: "Compiled runtime exceeds 150 KB limit." };
    }
    return { ok: true, compiledJs };
  } catch (err) {
    if (err instanceof RuntimeCompileError) {
      return {
        ok: false,
        error: err.message,
        ...(err.line !== undefined ? { line: err.line } : {}),
        ...(err.column !== undefined ? { column: err.column } : {}),
      };
    }
    return { ok: false, error: err instanceof Error ? err.message : "Could not compile the page code." };
  }
}
