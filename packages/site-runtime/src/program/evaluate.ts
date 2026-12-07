import type { Expr, FnExpr, Pattern, Prop, Spread, Stmt } from "./types";

/**
 * Evaluates program expressions without eval: values are plain data, program closures and a
 * fixed set of safe functions; property reads see own data only; work and sizes are capped.
 */

export class ProgramError extends Error {}

const MAX_STRING = 100_000;
const MAX_ARRAY = 10_000;
const MAX_DEPTH = 200;
export const DEFAULT_MAX_STEPS = 200_000;

const UNKNOWN: unique symbol = Symbol("unknown");
const SHORT: unique symbol = Symbol("short-circuit");

/** Functions the program may call: its own closures and the safe built-ins. */
const CALLABLE = new WeakSet<object>();
/** Static members of safe functions, e.g. Number.isFinite. */
const STATICS = new WeakMap<object, Readonly<Record<string, unknown>>>();
/** Arrays the program created, which it may sort or reverse in place. */
const OWNED = new WeakSet<object>();

const BLOCKED_KEYS = new Set(["__proto__", "constructor", "prototype", "__defineGetter__", "__defineSetter__", "__lookupGetter__", "__lookupSetter__"]);

export function safe<F extends (...args: never[]) => unknown>(fn: F, statics?: Readonly<Record<string, unknown>>): F {
  CALLABLE.add(fn);
  if (statics) STATICS.set(fn, statics);
  return fn;
}

/** A namespace object (Math, React, a module) whose members are values or safe functions. */
export function namespace(members: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
  const out: Record<string, unknown> = Object.create(null);
  for (const [key, value] of Object.entries(members)) out[key] = value;
  return Object.freeze(out);
}

function checkString(value: string): string {
  if (value.length > MAX_STRING) throw new ProgramError("string too long");
  return value;
}

function own(array: unknown[]): unknown[] {
  if (array.length > MAX_ARRAY) throw new ProgramError("array too long");
  OWNED.add(array);
  return array;
}

/** Methods whose array result is new, so the program may sort or reverse it. */
const FRESH_ARRAY_METHODS = new Set(["map", "filter", "slice", "concat", "flat", "flatMap", "toSorted", "toReversed", "split"]);

function checkResult(value: unknown, fresh = false): unknown {
  if (typeof value === "string") return checkString(value);
  if (Array.isArray(value)) {
    if (value.length > MAX_ARRAY) throw new ProgramError("array too long");
    if (fresh) OWNED.add(value);
  }
  return value;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const hasOwn = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);

/** Reads a property the way page code would, limited to own data. */
export function getProp(obj: unknown, key: unknown): unknown {
  if (obj === null || obj === undefined) throw new ProgramError(`Cannot read properties of ${String(obj)}`);
  if (typeof key !== "string" && typeof key !== "number") throw new ProgramError("unsupported property key");
  const name = String(key);
  if (BLOCKED_KEYS.has(name)) return undefined;
  if (typeof obj === "string") {
    if (name === "length") return obj.length;
    return /^\d+$/.test(name) ? obj[Number(name)] : undefined;
  }
  if (typeof obj === "function") {
    const statics = STATICS.get(obj);
    return statics && hasOwn(statics, name) ? statics[name] : undefined;
  }
  if (typeof obj !== "object") return undefined;
  const descriptor = Object.getOwnPropertyDescriptor(obj, name);
  return descriptor && "value" in descriptor ? descriptor.value : undefined;
}

const STRING_METHODS = new Set([
  "toLowerCase", "toUpperCase", "trim", "trimStart", "trimEnd", "includes", "startsWith", "endsWith",
  "indexOf", "lastIndexOf", "slice", "substring", "split", "replace", "replaceAll", "padStart", "padEnd",
  "charAt", "at", "concat", "localeCompare", "normalize", "toString", "toLocaleLowerCase", "toLocaleUpperCase",
]);
const ARRAY_METHODS = new Set([
  "map", "filter", "find", "findIndex", "findLast", "findLastIndex", "some", "every", "includes", "indexOf",
  "lastIndexOf", "join", "slice", "concat", "flat", "flatMap", "reduce", "reduceRight", "at", "forEach",
  "toSorted", "toReversed",
]);
const OWNED_ARRAY_METHODS = new Set(["sort", "reverse"]);
const NUMBER_METHODS = new Set(["toFixed", "toLocaleString", "toString", "toPrecision"]);

function checkArgs(method: string, args: readonly unknown[]): void {
  if ((method === "padStart" || method === "padEnd") && Number(args[0]) > MAX_STRING) throw new ProgramError("string too long");
  if (method === "flat" && Number(args[0] ?? 1) > 5) throw new ProgramError("flat depth too large");
  if ((method === "replace" || method === "replaceAll" || method === "split") && typeof args[0] !== "string") {
    throw new ProgramError(`${method} needs a string pattern`);
  }
  for (const arg of args) {
    if (typeof arg === "function" && !CALLABLE.has(arg)) throw new ProgramError("unsupported function argument");
  }
}

function callMethod(receiver: unknown, name: string, args: readonly unknown[]): unknown {
  if (typeof receiver === "string" && STRING_METHODS.has(name)) {
    checkArgs(name, args);
    return checkResult(Reflect.apply(Reflect.get(String.prototype, name), receiver, args), FRESH_ARRAY_METHODS.has(name));
  }
  if (Array.isArray(receiver) && (ARRAY_METHODS.has(name) || (OWNED_ARRAY_METHODS.has(name) && OWNED.has(receiver)))) {
    checkArgs(name, args);
    return checkResult(Reflect.apply(Reflect.get(Array.prototype, name), receiver, args), FRESH_ARRAY_METHODS.has(name));
  }
  if (typeof receiver === "number" && NUMBER_METHODS.has(name)) {
    checkArgs(name, args);
    return checkResult(Reflect.apply(Reflect.get(Number.prototype, name), receiver, args));
  }
  const fn = getProp(receiver, name);
  return callValue(fn, args, name);
}

function callValue(fn: unknown, args: readonly unknown[], name: string): unknown {
  if (typeof fn !== "function" || !CALLABLE.has(fn)) throw new ProgramError(`${name} is not a function the program can call`);
  checkArgs(name, args);
  return checkResult(Reflect.apply(fn, undefined, args));
}

class Scope {
  private readonly vars = new Map<string, unknown>();
  constructor(readonly parent: Scope | null, private readonly globals: Readonly<Record<string, unknown>>) {}

  declare(name: string, value: unknown): void {
    this.vars.set(name, value);
  }

  child(): Scope {
    return new Scope(this, this.globals);
  }

  read(name: string): unknown {
    for (let scope: Scope | null = this; scope; scope = scope.parent) {
      if (scope.vars.has(name)) {
        const value = scope.vars.get(name);
        if (value === UNKNOWN) throw new ProgramError(`${name} cannot be computed here`);
        return value;
      }
    }
    if (hasOwn(this.globals, name)) return this.globals[name];
    throw new ProgramError(`${name} is not defined`);
  }
}

interface EvalBudget {
  steps: number;
  depth: number;
  readonly maxSteps: number;
}

let activeBudget: EvalBudget | null = null;

/**
 * Runs one evaluation (a program, or one element's bindings for one list value) with its own
 * work budget; closures the program made earlier and calls now share it.
 */
export function withBudget<T>(run: () => T, maxSteps: number = DEFAULT_MAX_STEPS): T {
  if (activeBudget) return run();
  activeBudget = { steps: 0, depth: 0, maxSteps };
  try {
    return run();
  } finally {
    activeBudget = null;
  }
}

function budget(): EvalBudget {
  if (!activeBudget) throw new ProgramError("evaluated outside withBudget");
  return activeBudget;
}

const RETURN: unique symbol = Symbol("return");
interface Returned {
  readonly [RETURN]: true;
  readonly value: unknown;
}

function isReturned(value: unknown): value is Returned {
  return typeof value === "object" && value !== null && RETURN in value;
}

export class Evaluator {
  private tick(): void {
    const b = budget();
    if (++b.steps > b.maxSteps) throw new ProgramError("the program did too much work");
  }

  /** An expression's value. */
  ev(expr: Expr, scope: Scope): unknown {
    const value = this.evChain(expr, scope);
    return value === SHORT ? undefined : value;
  }

  /** Like ev, but an optional chain that stopped early yields SHORT so the whole chain stops. */
  private evChain(expr: Expr, scope: Scope): unknown {
    this.tick();
    switch (expr.k) {
      case "lit":
        return expr.v;
      case "id":
        return scope.read(expr.n);
      case "tpl": {
        let out = expr.q[0] ?? "";
        expr.e.forEach((part, i) => {
          out = checkString(out + String(this.ev(part, scope)) + (expr.q[i + 1] ?? ""));
        });
        return out;
      }
      case "arr": {
        const out: unknown[] = [];
        for (const entry of expr.e) {
          if (entry.k === "spread") out.push(...this.spreadItems(entry, scope));
          else out.push(this.ev(entry, scope));
          if (out.length > MAX_ARRAY) throw new ProgramError("array too long");
        }
        return own(out);
      }
      case "obj":
        return this.object(expr.p, scope);
      case "mem": {
        const obj = expr.ch ? this.evChain(expr.o, scope) : this.ev(expr.o, scope);
        if (obj === SHORT) return SHORT;
        if (expr.opt && (obj === null || obj === undefined)) return SHORT;
        return getProp(obj, this.ev(expr.p, scope));
      }
      case "call":
        return this.call(expr, scope);
      case "un": {
        const value = this.ev(expr.a, scope);
        switch (expr.op) {
          case "!": return !value;
          case "-": return -Number(value);
          case "+": return Number(value);
          case "~": return ~Number(value);
          case "typeof": return typeof value;
          case "void": return undefined;
          default: throw new ProgramError(`unsupported operator ${expr.op}`);
        }
      }
      case "bin":
        return this.binary(expr.op, this.ev(expr.l, scope), this.ev(expr.r, scope));
      case "log": {
        const left = this.ev(expr.l, scope);
        if (expr.op === "&&") return left ? this.ev(expr.r, scope) : left;
        if (expr.op === "||") return left ? left : this.ev(expr.r, scope);
        return left === null || left === undefined ? this.ev(expr.r, scope) : left;
      }
      case "cond":
        return this.ev(expr.c, scope) ? this.ev(expr.y, scope) : this.ev(expr.n, scope);
      case "seq": {
        let last: unknown;
        for (const part of expr.e) last = this.ev(part, scope);
        return last;
      }
      case "fn":
        return this.closure(expr, scope);
      default:
        throw new ProgramError("this code cannot be evaluated outside the browser");
    }
  }

  private spreadItems(spread: Spread, scope: Scope): unknown[] {
    const value = this.ev(spread.a, scope);
    if (Array.isArray(value)) return value;
    if (typeof value === "string") return [...value];
    throw new ProgramError("only arrays and strings can be spread");
  }

  private object(props: readonly (Prop | Spread)[], scope: Scope): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    const set = (key: string, value: unknown): void => {
      Object.defineProperty(out, key, { value, enumerable: true, writable: true, configurable: true });
    };
    for (const prop of props) {
      if (prop.k === "spread") {
        const value = this.ev(prop.a, scope);
        if (value === null || value === undefined) continue;
        if (typeof value !== "object") continue;
        for (const key of Object.keys(value)) set(key, getProp(value, key));
        continue;
      }
      const key = typeof prop.key === "string" ? prop.key : this.ev(prop.key, scope);
      if (typeof key !== "string" && typeof key !== "number") throw new ProgramError("unsupported property key");
      set(String(key), this.ev(prop.v, scope));
    }
    return out;
  }

  private args(list: readonly (Expr | Spread)[], scope: Scope): unknown[] {
    const out: unknown[] = [];
    for (const arg of list) {
      if (arg.k === "spread") out.push(...this.spreadItems(arg, scope));
      else out.push(this.ev(arg, scope));
    }
    return out;
  }

  private call(expr: Extract<Expr, { k: "call" }>, scope: Scope): unknown {
    const callee = expr.f;
    if (callee.k === "mem") {
      const receiver = callee.ch ? this.evChain(callee.o, scope) : this.ev(callee.o, scope);
      if (receiver === SHORT) return SHORT;
      if (callee.opt && (receiver === null || receiver === undefined)) return SHORT;
      const name = this.ev(callee.p, scope);
      if (typeof name !== "string") throw new ProgramError("unsupported method name");
      if (expr.opt && (receiver === null || receiver === undefined)) return SHORT;
      if (expr.opt && getProp(receiver, name) == null && !isBuiltinMethod(receiver, name)) return SHORT;
      return callMethod(receiver, name, this.args(expr.a, scope));
    }
    const fn = expr.ch ? this.evChain(callee, scope) : this.ev(callee, scope);
    if (fn === SHORT) return SHORT;
    if (expr.opt && (fn === null || fn === undefined)) return SHORT;
    return callValue(fn, this.args(expr.a, scope), callee.k === "id" ? callee.n : "value");
  }

  private binary(op: string, l: unknown, r: unknown): unknown {
    /* eslint-disable eqeqeq */
    switch (op) {
      case "+": {
        const out = (l as never) + (r as never);
        return typeof out === "string" ? checkString(out) : out;
      }
      case "-": return Number(l) - Number(r);
      case "*": return Number(l) * Number(r);
      case "/": return Number(l) / Number(r);
      case "%": return Number(l) % Number(r);
      case "**": return Number(l) ** Number(r);
      case "==": return l == r;
      case "!=": return l != r;
      case "===": return l === r;
      case "!==": return l !== r;
      case "<": return (l as never) < (r as never);
      case ">": return (l as never) > (r as never);
      case "<=": return (l as never) <= (r as never);
      case ">=": return (l as never) >= (r as never);
      case "&": return Number(l) & Number(r);
      case "|": return Number(l) | Number(r);
      case "^": return Number(l) ^ Number(r);
      case "<<": return Number(l) << Number(r);
      case ">>": return Number(l) >> Number(r);
      case ">>>": return Number(l) >>> Number(r);
      default: throw new ProgramError(`unsupported operator ${op}`);
    }
  }

  closure(fn: FnExpr, scope: Scope): (...args: unknown[]) => unknown {
    const run = (...args: unknown[]): unknown => withBudget(() => {
      const b = budget();
      if (++b.depth > MAX_DEPTH) throw new ProgramError("too much recursion");
      try {
        const inner = scope.child();
        fn.p.forEach((pattern, i) => this.bind(pattern, args[i], inner));
        if (!Array.isArray(fn.b)) return this.ev(fn.b as Expr, inner);
        const result = this.block(fn.b as readonly Stmt[], inner);
        return isReturned(result) ? result.value : undefined;
      } finally {
        b.depth--;
      }
    });
    return safe(run);
  }

  bind(pattern: Pattern, value: unknown, scope: Scope): void {
    switch (pattern.k) {
      case "id":
        scope.declare(pattern.n, value);
        return;
      case "def":
        this.bind(pattern.p, value === undefined ? this.ev(pattern.d, scope) : value, scope);
        return;
      case "arrp": {
        if (!Array.isArray(value)) throw new ProgramError("only arrays can be destructured with [ ]");
        pattern.e.forEach((entry, i) => {
          if (entry) this.bind(entry, value[i], scope);
        });
        if (pattern.rest) this.bind(pattern.rest, own(value.slice(pattern.e.length)), scope);
        return;
      }
      case "objp": {
        if (value === null || value === undefined) throw new ProgramError(`Cannot destructure ${String(value)}`);
        const used = new Set<string>();
        for (const entry of pattern.p) {
          used.add(entry.key);
          this.bind(entry.v, getProp(value, entry.key), scope);
        }
        if (pattern.rest) {
          const rest: Record<string, unknown> = {};
          if (isPlainObject(value)) {
            for (const key of Object.keys(value)) if (!used.has(key)) rest[key] = getProp(value, key);
          }
          scope.declare(pattern.rest, rest);
        }
        return;
      }
      default:
        throw new ProgramError("unsupported pattern");
    }
  }

  /** Runs statements; a return yields a Returned marker. */
  block(statements: readonly Stmt[], scope: Scope): unknown {
    for (const statement of statements) {
      if (statement.k === "fun") scope.declare(statement.n, this.closure(statement.f, scope));
    }
    for (const statement of statements) {
      this.tick();
      switch (statement.k) {
        case "fun":
          break;
        case "let":
          this.bind(statement.p, statement.i ? this.ev(statement.i, scope) : undefined, scope);
          break;
        case "ret":
          return { [RETURN]: true, value: statement.a ? this.ev(statement.a, scope) : undefined } satisfies Returned;
        case "if": {
          const branch = this.ev(statement.c, scope) ? statement.y : statement.n;
          if (branch) {
            const result = this.block(branch, scope.child());
            if (isReturned(result)) return result;
          }
          break;
        }
        case "expr":
          this.ev(statement.e, scope);
          break;
        case "block": {
          const result = this.block(statement.b, scope.child());
          if (isReturned(result)) return result;
          break;
        }
        case "unknown":
          for (const name of statement.n) scope.declare(name, UNKNOWN);
          break;
        default:
          throw new ProgramError("this code cannot be evaluated outside the browser");
      }
    }
    return undefined;
  }

  /**
   * Runs module-level statements, keeping going past failures: the names a failed statement
   * declares cannot be read, and anything reading them fails in turn.
   */
  declarations(statements: readonly Stmt[], scope: Scope): void {
    for (const statement of statements) {
      if (statement.k === "fun") scope.declare(statement.n, this.closure(statement.f, scope));
    }
    for (const statement of statements) {
      if (statement.k !== "let" && statement.k !== "unknown") continue;
      if (statement.k === "unknown") {
        for (const name of statement.n) scope.declare(name, UNKNOWN);
        continue;
      }
      try {
        this.bind(statement.p, statement.i ? this.ev(statement.i, scope) : undefined, scope);
      } catch {
        for (const name of patternNames(statement.p)) scope.declare(name, UNKNOWN);
      }
    }
  }
}

function isBuiltinMethod(receiver: unknown, name: string): boolean {
  if (typeof receiver === "string") return STRING_METHODS.has(name);
  if (Array.isArray(receiver)) return ARRAY_METHODS.has(name) || OWNED_ARRAY_METHODS.has(name);
  if (typeof receiver === "number") return NUMBER_METHODS.has(name);
  return false;
}

export function patternNames(pattern: Pattern): string[] {
  switch (pattern.k) {
    case "id": return [pattern.n];
    case "def": return patternNames(pattern.p);
    case "arrp": return [...pattern.e.flatMap((entry) => (entry ? patternNames(entry) : [])), ...(pattern.rest ? patternNames(pattern.rest) : [])];
    case "objp": return [...pattern.p.flatMap((entry) => patternNames(entry.v)), ...(pattern.rest ? [pattern.rest] : [])];
    default: return [];
  }
}

/** Declares a name that exists but cannot be computed, so reading it fails. */
export function declareUnknown(scope: Scope, name: string): void {
  scope.declare(name, UNKNOWN);
}

export function rootScope(globals: Readonly<Record<string, unknown>>): Scope {
  return new Scope(null, globals);
}

export type { Scope };
