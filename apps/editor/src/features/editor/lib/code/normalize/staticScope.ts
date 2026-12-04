import * as t from "@babel/types";
import { evaluateStaticExpression, type StaticValue } from "./staticEval";

export interface ModuleScope {
  readonly staticConsts: ReadonlyMap<string, StaticValue>;
  readonly boundIdentifiers: ReadonlySet<string>;
  readonly pureStaticStatements: ReadonlySet<t.Statement>;
}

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
