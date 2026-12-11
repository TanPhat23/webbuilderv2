import { parse, parseExpression } from "@babel/parser";
import { generate } from "@babel/generator";
import * as t from "@babel/types";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import {
  MAX_COMPILED_JS_LENGTH,
  RUNTIME_ALLOWED_MODULES,
  isRuntimeModuleSpecifier,
} from "@webbuilder/site-runtime/preview/codeRuntimeContract";
import { isEmptyPreamble, type Preamble } from "./customCode";
import type { PageProgram } from "@webbuilder/site-runtime/program/types";
import { compilePageProgram } from "./compileProgram";
import {
  type Section,
  RuntimeCompileError,
  type BoundElement,
  REMOVE,
  collectBoundElements,
  stripNode,
  parseStatements,
  parseExpr,
  stripStatements,
  topLevelNames,
  namesRead,
} from "./codeAst";

export type CompileRuntimeResult =
  | { readonly ok: true; readonly compiledJs: string; readonly program?: PageProgram }
  | { readonly ok: false; readonly error: string; readonly line?: number; readonly column?: number };

function emit(node: t.Node): string {
  return generate(node, { comments: false }).code;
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
  "__wbBindings", "__wbText", "__wbWarn", "__require", "__cn", "__wbProps", "__wbScope",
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

/**
 * Declarations of the list names an element reads, from the runtime's `__wbScope`: the
 * enclosing `.map()` parameters, and `item` (the CMS record) unless the page declares its own.
 */
function scopeDeclarations(element: BoundElement, itemIsImplicit: boolean): string[] {
  const candidates = new Set(element.scope);
  if (itemIsImplicit) candidates.add("item");
  if (candidates.size === 0) return [];
  const read = namesRead(element, candidates);
  return [...read].map((name) => `const ${name} = __wbScope[${JSON.stringify(name)}];`);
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
    return `__wbBindings[${id}] = { scoped: (__wbScope) => { ${declarations.join(" ")} return { ${fields.join(", ")} }; } };`;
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
  if (!declared.has("useTable") && /\buseTable\b/.test(`${preamble.top}\n${preamble.body}`)) {
    lines.push('const useTable = __require("@/data").useTable;');
  }
  if (!declared.has("useAction") && /\buseAction\b/.test(`${preamble.top}\n${preamble.body}`)) {
    lines.push('const useAction = __require("@/data").useAction;');
  }
  if (!declared.has("useRoute") && /\buseRoute\b/.test(`${preamble.top}\n${preamble.body}`)) {
    lines.push('const useRoute = __require("@/route").useRoute;');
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

/** The program for compiled code; a program that fails to build is left out, never failing the compile. */
function programOf(preamble: Preamble, elements: readonly EditorElement[], compiledJs: string): { program?: PageProgram } {
  if (!compiledJs) return {};
  try {
    const program = compilePageProgram(preamble, elements);
    return program ? { program } : {};
  } catch {
    return {};
  }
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
    return { ok: true, compiledJs, ...programOf(preamble, elements, compiledJs) };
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
