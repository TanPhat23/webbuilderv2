import { parse } from "@babel/parser";
import * as t from "@babel/types";
import {
  COLOR_FIELDS,
  validateThemePatchObject,
} from "@/features/projects/lib/theme-tokens";
import {
  diagnosticAt,
  literalValue,
  type CodeDiagnostic,
} from "../code/astLiterals";

const NON_COLOR_TOKEN_KEYS = [
  "fontFamily",
  "letterTracking",
  "borderRadius",
  "spacing",
  "shadowStyle",
] as const;

const ORDERED_THEME_KEYS: readonly string[] = [
  ...COLOR_FIELDS.map((field) => field.key),
  ...NON_COLOR_TOKEN_KEYS,
];

const KNOWN_THEME_KEYS: ReadonlySet<string> = new Set(ORDERED_THEME_KEYS);

const FORBIDDEN_THEME_KEYS: ReadonlySet<string> = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function readParserError(err: unknown): {
  readonly message: string;
  readonly loc: t.SourceLocation | null;
} {
  const rawMessage =
    typeof err === "object" &&
    err !== null &&
    "message" in err &&
    typeof err.message === "string"
      ? err.message
      : "Syntax error";
  const message = rawMessage.replace(/\s*\(\d+:\d+\)$/, "");

  if (
    typeof err === "object" &&
    err !== null &&
    "loc" in err &&
    typeof err.loc === "object" &&
    err.loc !== null &&
    "line" in err.loc &&
    "column" in err.loc &&
    typeof err.loc.line === "number" &&
    typeof err.loc.column === "number"
  ) {
    const pos = { line: err.loc.line, column: err.loc.column, index: 0 };
    return {
      message,
      loc: { start: pos, end: pos, filename: "", identifierName: undefined },
    };
  }

  return { message, loc: null };
}

function unwrapTypeScriptExpression(node: t.Expression): t.Expression {
  if (
    t.isTSAsExpression(node) ||
    t.isTSTypeAssertion(node) ||
    t.isTSSatisfiesExpression(node) ||
    t.isParenthesizedExpression(node)
  ) {
    return unwrapTypeScriptExpression(node.expression);
  }
  return node;
}

function locateThemeInitializer(
  program: t.Program,
): t.Expression | null {
  for (const stmt of program.body) {
    if (t.isExportNamedDeclaration(stmt) && stmt.declaration && t.isVariableDeclaration(stmt.declaration)) {
      for (const decl of stmt.declaration.declarations) {
        if (t.isIdentifier(decl.id, { name: "theme" }) && decl.init) {
          return unwrapTypeScriptExpression(decl.init);
        }
      }
    }
    if (t.isExportDefaultDeclaration(stmt) && t.isExpression(stmt.declaration)) {
      return unwrapTypeScriptExpression(stmt.declaration);
    }
  }
  return null;
}

function readPropertyKey(key: t.ObjectProperty["key"]): string | null {
  if (t.isIdentifier(key)) return key.name;
  if (t.isStringLiteral(key)) return key.value;
  return null;
}

/** Formats project theme style tokens into a typed `src/theme.ts` module. */
export function generateThemeFile(styles: unknown): string {
  const lines: string[] = [];

  if (isPlainRecord(styles)) {
    for (const key of ORDERED_THEME_KEYS) {
      if (!Object.hasOwn(styles, key)) continue;
      const value = styles[key];
      if (typeof value === "string" && value.length > 0) {
        lines.push(`  ${key}: ${JSON.stringify(value)},`);
      } else if (typeof value === "number" && Number.isFinite(value)) {
        lines.push(`  ${key}: ${String(value)},`);
      }
    }
  }

  if (lines.length === 0) {
    return "export const theme = {} as const;\n\nexport type ProjectTheme = typeof theme;\n";
  }

  return `export const theme = {\n${lines.join("\n")}\n} as const;\n\nexport type ProjectTheme = typeof theme;\n`;
}

/** Parses and validates a `src/theme.ts` module AST into validated theme tokens or a `CodeDiagnostic`. */
export function parseThemeFile(
  code: string,
):
  | { readonly ok: true; readonly theme: Record<string, unknown> }
  | { readonly ok: false; readonly diagnostic: CodeDiagnostic } {
  let ast: ReturnType<typeof parse>;
  try {
    ast = parse(code, {
      sourceType: "module",
      plugins: ["typescript"],
    });
  } catch (err) {
    const { message, loc } = readParserError(err);
    return { ok: false, diagnostic: diagnosticAt(message, loc) };
  }

  const init = locateThemeInitializer(ast.program);
  if (!init) {
    return {
      ok: false,
      diagnostic: diagnosticAt(
        "Expected `export const theme = { ... }`.",
        ast.program.loc,
      ),
    };
  }

  if (!t.isObjectExpression(init)) {
    return {
      ok: false,
      diagnostic: diagnosticAt(
        "Theme export must be an object literal.",
        init.loc,
      ),
    };
  }

  const theme: Record<string, unknown> = {};

  for (const prop of init.properties) {
    if (!t.isObjectProperty(prop)) {
      return {
        ok: false,
        diagnostic: diagnosticAt(
          "Only plain key-value properties are allowed in `theme`.",
          prop.loc,
        ),
      };
    }

    if (prop.computed) {
      return {
        ok: false,
        diagnostic: diagnosticAt(
          "Computed property keys are not allowed in `theme`.",
          prop.key.loc ?? prop.loc,
        ),
      };
    }

    const key = readPropertyKey(prop.key);
    if (key === null) {
      return {
        ok: false,
        diagnostic: diagnosticAt(
          "Theme property keys must be identifiers or string literals.",
          prop.key.loc ?? prop.loc,
        ),
      };
    }

    if (FORBIDDEN_THEME_KEYS.has(key)) {
      return {
        ok: false,
        diagnostic: diagnosticAt(
          `Forbidden theme property key "${key}".`,
          prop.key.loc ?? prop.loc,
        ),
      };
    }

    if (!KNOWN_THEME_KEYS.has(key)) {
      return {
        ok: false,
        diagnostic: diagnosticAt(
          `Unknown theme token "${key}".`,
          prop.key.loc ?? prop.loc,
        ),
      };
    }

    if (Object.hasOwn(theme, key)) {
      return {
        ok: false,
        diagnostic: diagnosticAt(
          `Duplicate theme token "${key}".`,
          prop.key.loc ?? prop.loc,
        ),
      };
    }

    const valueNode = t.isExpression(prop.value)
      ? unwrapTypeScriptExpression(prop.value)
      : prop.value;
    const literal = literalValue(valueNode);
    if (
      !literal.ok ||
      (typeof literal.value !== "string" && typeof literal.value !== "number")
    ) {
      return {
        ok: false,
        diagnostic: diagnosticAt(
          `Theme token "${key}" must be a string or number literal.`,
          prop.value.loc ?? prop.loc,
        ),
      };
    }

    const issues = validateThemePatchObject({ [key]: literal.value }, "theme");
    if (issues.length > 0) {
      const firstIssue = issues[0];
      return {
        ok: false,
        diagnostic: diagnosticAt(
          firstIssue ? firstIssue.message : `Invalid value for "${key}".`,
          prop.value.loc ?? prop.loc,
        ),
      };
    }

    theme[key] = literal.value;
  }

  return { ok: true, theme };
}
