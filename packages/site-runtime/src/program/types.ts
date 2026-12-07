/**
 * A page's code as data: what sites evaluate to render bindings without running page code
 * (on the server, before the code loads in the browser, and on the editor canvas).
 * The editor compiles it from the page's TSX; anything it cannot express becomes "bad", which
 * fails only when evaluated, so the bindings that need it fall back to the static page.
 */
export const PAGE_PROGRAM_VERSION = 1;
/** The API's cap on a stored program, in UTF-8 bytes of its JSON. */
export const MAX_PAGE_PROGRAM_BYTES = 100_000;

export type Literal = string | number | boolean | null;

export interface Spread {
  readonly k: "spread";
  readonly a: Expr;
}

export interface Prop {
  readonly k: "prop";
  /** A name, or an expression for a computed key. */
  readonly key: string | Expr;
  readonly v: Expr;
}

export interface FnExpr {
  readonly k: "fn";
  readonly p: readonly Pattern[];
  /** An expression body, or statements. */
  readonly b: Expr | readonly Stmt[];
}

export type Expr =
  | { readonly k: "lit"; readonly v: Literal }
  | { readonly k: "id"; readonly n: string }
  | { readonly k: "tpl"; readonly q: readonly string[]; readonly e: readonly Expr[] }
  | { readonly k: "arr"; readonly e: readonly (Expr | Spread)[] }
  | { readonly k: "obj"; readonly p: readonly (Prop | Spread)[] }
  /** Property access; ch marks a link of an optional chain, opt one written with ?. */
  | { readonly k: "mem"; readonly o: Expr; readonly p: Expr; readonly opt?: boolean; readonly ch?: boolean }
  | { readonly k: "call"; readonly f: Expr; readonly a: readonly (Expr | Spread)[]; readonly opt?: boolean; readonly ch?: boolean }
  | { readonly k: "un"; readonly op: string; readonly a: Expr }
  | { readonly k: "bin"; readonly op: string; readonly l: Expr; readonly r: Expr }
  | { readonly k: "log"; readonly op: "&&" | "||" | "??"; readonly l: Expr; readonly r: Expr }
  | { readonly k: "cond"; readonly c: Expr; readonly y: Expr; readonly n: Expr }
  | { readonly k: "seq"; readonly e: readonly Expr[] }
  | FnExpr
  /** Code the program cannot express; throws when evaluated. */
  | { readonly k: "bad" };

export type Pattern =
  | { readonly k: "id"; readonly n: string }
  | { readonly k: "arrp"; readonly e: readonly (Pattern | null)[]; readonly rest?: Pattern }
  | { readonly k: "objp"; readonly p: readonly { readonly key: string; readonly v: Pattern }[]; readonly rest?: string }
  | { readonly k: "def"; readonly p: Pattern; readonly d: Expr };

export type Stmt =
  | { readonly k: "let"; readonly p: Pattern; readonly i?: Expr }
  | { readonly k: "fun"; readonly n: string; readonly f: FnExpr }
  | { readonly k: "ret"; readonly a?: Expr }
  | { readonly k: "if"; readonly c: Expr; readonly y: readonly Stmt[]; readonly n?: readonly Stmt[] }
  | { readonly k: "expr"; readonly e: Expr }
  | { readonly k: "block"; readonly b: readonly Stmt[] }
  /** Names the program declares but cannot compute; reading one throws. */
  | { readonly k: "unknown"; readonly n: readonly string[] }
  | { readonly k: "bad" };

/** One element's bindings; s lists the list names (item, .map() parameters) they read. */
export interface ProgramBinding {
  readonly v?: Expr;
  readonly x?: readonly (string | Expr)[];
  readonly p?: readonly (Prop | Spread)[];
  readonly s?: readonly string[];
}

export interface PageProgram {
  readonly v: typeof PAGE_PROGRAM_VERSION;
  /** Imported names: local name to [module, imported name, or "default" / "*"]. */
  readonly imports: Readonly<Record<string, readonly [string, string]>>;
  /** Module-level statements, then the page component's body. */
  readonly top: readonly Stmt[];
  readonly body: readonly Stmt[];
  readonly bindings: Readonly<Record<string, ProgramBinding>>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A program read from stored JSON, or undefined when it is not one this runtime understands. */
export function readPageProgram(value: unknown): PageProgram | undefined {
  if (!isRecord(value) || value.v !== PAGE_PROGRAM_VERSION) return undefined;
  if (!Array.isArray(value.top) || !Array.isArray(value.body) || !isRecord(value.bindings)) return undefined;
  if (value.imports !== undefined && !isRecord(value.imports)) return undefined;
  return {
    v: PAGE_PROGRAM_VERSION,
    imports: (value.imports ?? {}) as PageProgram["imports"],
    top: value.top as PageProgram["top"],
    body: value.body as PageProgram["body"],
    bindings: value.bindings as PageProgram["bindings"],
  };
}
