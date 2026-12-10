import React from "react";
import { Eye, Palette, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import {
  readElementConditions,
  type ConditionOperator,
  type ElementConditions,
  type StyleConditionRule,
  type VisibilityCondition,
} from "@webbuilder/site-runtime/interactions/conditions";
import { getInteractionsEditorAdapter } from "../editor-bridge";

interface ConditionsPanelProps {
  readonly element: EditorElement;
  readonly variableNames: readonly string[];
}

const OPERATORS: readonly { readonly value: ConditionOperator; readonly label: string }[] = [
  { value: "equals", label: "is" },
  { value: "not_equals", label: "is not" },
  { value: "is_truthy", label: "is on (true)" },
  { value: "is_falsy", label: "is off (false)" },
];

const SELECT_CLS =
  "h-7 rounded-md border border-border bg-background px-2 text-[11px] text-foreground outline-none focus:border-primary";

function needsValue(op: ConditionOperator): boolean {
  return op === "equals" || op === "not_equals";
}

function readColorStyle(
  styles: Readonly<Record<string, string | number>> | undefined,
  key: "backgroundColor" | "color" | "borderColor",
): string {
  const v = styles?.[key];
  return typeof v === "string" ? v : "";
}

export function ConditionsPanel({
  element,
  variableNames,
}: ConditionsPanelProps): React.JSX.Element {
  const updateElement = getInteractionsEditorAdapter().useUpdateElement();
  const conditions = readElementConditions(element);
  const visibleWhen = conditions?.visibleWhen ?? null;
  const styleWhen = conditions?.styleWhen ?? [];

  const saveConditions = (next: ElementConditions | null): void => {
    const prevSettings =
      element.settings && typeof element.settings === "object"
        ? { ...element.settings }
        : {};
    const hasContent =
      next !== null &&
      (Boolean(next.visibleWhen) || (next.styleWhen && next.styleWhen.length > 0));
    if (hasContent && next) {
      updateElement(element.id, {
        settings: { ...prevSettings, conditions: next },
      });
    } else {
      const cleaned = { ...prevSettings } as Record<string, unknown>;
      delete cleaned.conditions;
      updateElement(element.id, {
        settings: cleaned as EditorElement["settings"],
      });
    }
  };

  const defaultVar = variableNames[0] ?? "";

  const setVisibleWhen = (nextVis: VisibilityCondition | null): void => {
    saveConditions({ visibleWhen: nextVis, styleWhen });
  };

  const updateStyleRule = (
    id: string,
    patch: Partial<StyleConditionRule>,
  ): void => {
    const nextRules = styleWhen.map((r) => (r.id === id ? { ...r, ...patch } : r));
    saveConditions({ visibleWhen, styleWhen: nextRules });
  };

  const updateStyleColor = (
    rule: StyleConditionRule,
    key: "backgroundColor" | "color" | "borderColor",
    val: string,
  ): void => {
    const nextStyles: Record<string, string | number> = { ...(rule.styles ?? {}) };
    if (val.trim()) {
      nextStyles[key] = val.trim();
    } else {
      delete nextStyles[key];
    }
    updateStyleRule(rule.id, {
      styles: Object.keys(nextStyles).length > 0 ? nextStyles : undefined,
    });
  };

  const addStyleRule = (): void => {
    const id = `style_${Date.now().toString(36)}`;
    const nextRule: StyleConditionRule = {
      id,
      variable: defaultVar,
      operator: "equals",
      value: "",
      styles: {
        backgroundColor: "#eef5ff",
        borderColor: "#2563eb",
        color: "#1d4ed8",
      },
    };
    saveConditions({ visibleWhen, styleWhen: [...styleWhen, nextRule] });
  };

  const removeStyleRule = (id: string): void => {
    saveConditions({
      visibleWhen,
      styleWhen: styleWhen.filter((r) => r.id !== id),
    });
  };

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-3">
      {/* 1. Conditional Visibility */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
            <Eye className="h-3.5 w-3.5 text-muted-foreground" />
            Show element when
          </span>
          {visibleWhen ? (
            <button
              type="button"
              className="text-[10px] text-muted-foreground hover:text-destructive"
              onClick={() => setVisibleWhen(null)}
            >
              Always show
            </button>
          ) : (
            <button
              type="button"
              className="text-[10px] text-primary hover:underline disabled:opacity-40"
              disabled={variableNames.length === 0}
              onClick={() =>
                setVisibleWhen({ variable: defaultVar, operator: "equals", value: "" })
              }
            >
              + Add rule
            </button>
          )}
        </div>

        {variableNames.length === 0 && !visibleWhen && (
          <p className="text-[10px] text-muted-foreground">
            Create a page variable first to show/hide or restyle this element when a button is clicked.
          </p>
        )}

        {visibleWhen && (
          <div className="flex flex-col gap-1.5 rounded-md border border-border bg-muted/30 p-2">
            <div className="grid grid-cols-2 gap-1.5">
              <select
                className={SELECT_CLS}
                value={visibleWhen.variable}
                onChange={(e) =>
                  setVisibleWhen({ ...visibleWhen, variable: e.target.value })
                }
              >
                {variableNames.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                className={SELECT_CLS}
                value={visibleWhen.operator}
                onChange={(e) =>
                  setVisibleWhen({
                    ...visibleWhen,
                    operator: e.target.value as ConditionOperator,
                  })
                }
              >
                {OPERATORS.map((op) => (
                  <option key={op.value} value={op.value}>
                    {op.label}
                  </option>
                ))}
              </select>
            </div>
            {needsValue(visibleWhen.operator) && (
              <Input
                className="h-7 text-[11px]"
                placeholder="Value (e.g. deals, hot, open)"
                value={visibleWhen.value ?? ""}
                onChange={(e) =>
                  setVisibleWhen({ ...visibleWhen, value: e.target.value })
                }
              />
            )}
          </div>
        )}
      </div>

      {/* 2. Conditional Styles */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
            <Palette className="h-3.5 w-3.5 text-muted-foreground" />
            Active / conditional style
          </span>
        </div>

        {styleWhen.map((rule) => (
          <div
            key={rule.id}
            className="flex flex-col gap-2 rounded-md border border-border bg-muted/30 p-2"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-medium text-muted-foreground">When</span>
              <button
                type="button"
                aria-label="Remove style condition"
                className="text-muted-foreground hover:text-destructive"
                onClick={() => removeStyleRule(rule.id)}
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                className={SELECT_CLS}
                value={rule.variable}
                onChange={(e) =>
                  updateStyleRule(rule.id, { variable: e.target.value })
                }
              >
                {variableNames.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                className={SELECT_CLS}
                value={rule.operator}
                onChange={(e) =>
                  updateStyleRule(rule.id, {
                    operator: e.target.value as ConditionOperator,
                  })
                }
              >
                {OPERATORS.map((op) => (
                  <option key={op.value} value={op.value}>
                    {op.label}
                  </option>
                ))}
              </select>
            </div>
            {needsValue(rule.operator) && (
              <Input
                className="h-7 text-[11px]"
                placeholder="Value (e.g. deals, active)"
                value={rule.value ?? ""}
                onChange={(e) =>
                  updateStyleRule(rule.id, { value: e.target.value })
                }
              />
            )}
            <div className="grid grid-cols-3 gap-1.5 pt-0.5">
              {(
                [
                  ["backgroundColor", "Fill"],
                  ["color", "Text"],
                  ["borderColor", "Border"],
                ] as const
              ).map(([prop, label]) => {
                const hex = readColorStyle(rule.styles, prop);
                return (
                  <label
                    key={prop}
                    className="flex flex-col gap-0.5 text-[10px] text-muted-foreground"
                  >
                    <span>{label}</span>
                    <div className="flex items-center gap-1 rounded border border-border bg-background px-1 py-0.5">
                      <input
                        type="color"
                        className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
                        value={hex.startsWith("#") && hex.length === 7 ? hex : "#2563eb"}
                        onChange={(e) => updateStyleColor(rule, prop, e.target.value)}
                      />
                      <input
                        type="text"
                        className="w-full bg-transparent text-[10px] text-foreground outline-none"
                        placeholder="auto"
                        value={hex}
                        onChange={(e) => updateStyleColor(rule, prop, e.target.value)}
                      />
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        ))}

        <Button
          variant="outline"
          size="sm"
          className="h-7 w-full gap-1 text-[11px]"
          disabled={variableNames.length === 0}
          onClick={addStyleRule}
        >
          <Plus className="h-3 w-3" /> Add style condition
        </Button>
      </div>
    </div>
  );
}
