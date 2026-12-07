import type { CSSProperties } from "react";
import type { EditorElement } from "../types/global.type";

export type ConditionOperator = "equals" | "not_equals" | "is_truthy" | "is_falsy";

export interface VisibilityCondition {
  readonly variable: string;
  readonly operator: ConditionOperator;
  readonly value?: string;
}

export interface StyleConditionRule {
  readonly id: string;
  readonly variable: string;
  readonly operator: ConditionOperator;
  readonly value?: string;
  readonly tailwindStyles?: string;
  readonly styles?: Readonly<Record<string, string | number>>;
}

export interface ElementConditions {
  readonly visibleWhen?: VisibilityCondition | null;
  readonly styleWhen?: readonly StyleConditionRule[];
}

export interface ResolvedElementConditions {
  readonly visible: boolean;
  readonly extraClassName: string;
  readonly extraStyle?: CSSProperties;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const VALID_OPERATORS: ReadonlySet<string> = new Set([
  "equals",
  "not_equals",
  "is_truthy",
  "is_falsy",
]);

function parseVisibilityCondition(raw: unknown): VisibilityCondition | null {
  if (!isRecord(raw)) return null;
  const variable = typeof raw.variable === "string" ? raw.variable.trim() : "";
  const operator = typeof raw.operator === "string" ? raw.operator : "";
  if (!variable || !VALID_OPERATORS.has(operator)) return null;
  const value = typeof raw.value === "string" ? raw.value : undefined;
  return {
    variable,
    operator: operator as ConditionOperator,
    ...(value !== undefined ? { value } : {}),
  };
}

function parseStyleRecord(raw: unknown): Record<string, string | number> | undefined {
  if (!isRecord(raw)) return undefined;
  const out: Record<string, string | number> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string" || typeof v === "number") {
      out[k] = v;
      count++;
    }
  }
  return count > 0 ? out : undefined;
}

export function readElementConditions(element: Pick<EditorElement, "settings">): ElementConditions | null {
  const settings = element.settings;
  if (!isRecord(settings) || !isRecord(settings.conditions)) return null;
  const raw = settings.conditions;
  const visibleWhen = parseVisibilityCondition(raw.visibleWhen);
  const styleWhen: StyleConditionRule[] = [];
  if (Array.isArray(raw.styleWhen)) {
    for (const item of raw.styleWhen) {
      if (!isRecord(item)) continue;
      const base = parseVisibilityCondition(item);
      if (!base) continue;
      const id = typeof item.id === "string" && item.id.trim() ? item.id.trim() : `cond_${styleWhen.length}`;
      const tailwindStyles = typeof item.tailwindStyles === "string" ? item.tailwindStyles.trim() : undefined;
      const styles = parseStyleRecord(item.styles);
      styleWhen.push({
        id,
        ...base,
        ...(tailwindStyles ? { tailwindStyles } : {}),
        ...(styles ? { styles } : {}),
      });
    }
  }
  if (!visibleWhen && styleWhen.length === 0) return null;
  return { visibleWhen, styleWhen };
}

function stringifyVal(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

export function evaluateCondition(
  cond: VisibilityCondition,
  getValue: (name: string) => unknown,
): boolean {
  const actual = getValue(cond.variable);
  switch (cond.operator) {
    case "equals":
      return stringifyVal(actual) === (cond.value ?? "");
    case "not_equals":
      return stringifyVal(actual) !== (cond.value ?? "");
    case "is_truthy":
      return Boolean(actual) && actual !== "false" && actual !== "0";
    case "is_falsy":
      return !actual || actual === "false" || actual === "0";
  }
}

export function resolveElementConditions(
  element: Pick<EditorElement, "settings">,
  getValue: (name: string) => unknown,
): ResolvedElementConditions {
  const conditions = readElementConditions(element);
  if (!conditions) {
    return { visible: true, extraClassName: "" };
  }
  const visible = conditions.visibleWhen
    ? evaluateCondition(conditions.visibleWhen, getValue)
    : true;
  if (!visible) {
    return { visible: false, extraClassName: "" };
  }
  const classes: string[] = [];
  let mergedStyle: Record<string, string | number> | undefined;
  for (const rule of conditions.styleWhen ?? []) {
    if (!evaluateCondition(rule, getValue)) continue;
    if (rule.tailwindStyles) classes.push(rule.tailwindStyles);
    if (rule.styles) {
      mergedStyle = { ...(mergedStyle ?? {}), ...rule.styles };
    }
  }
  return {
    visible: true,
    extraClassName: classes.join(" "),
    ...(mergedStyle ? { extraStyle: mergedStyle as CSSProperties } : {}),
  };
}
