import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateCondition,
  resolveElementConditions,
} from "../packages/site-runtime/src/interactions/conditions";
import { collectClasses } from "../packages/site-runtime/src/projects/tailwind-jit";

test("evaluateCondition supports equals, not_equals, is_truthy, is_falsy", () => {
  const vars: Record<string, unknown> = { tab: "deals", open: true, count: 0 };
  const get = (name: string): unknown => vars[name];

  assert.equal(evaluateCondition({ variable: "tab", operator: "equals", value: "deals" }, get), true);
  assert.equal(evaluateCondition({ variable: "tab", operator: "equals", value: "hot" }, get), false);
  assert.equal(evaluateCondition({ variable: "tab", operator: "not_equals", value: "hot" }, get), true);
  assert.equal(evaluateCondition({ variable: "open", operator: "is_truthy" }, get), true);
  assert.equal(evaluateCondition({ variable: "open", operator: "is_falsy" }, get), false);
  assert.equal(evaluateCondition({ variable: "count", operator: "is_falsy" }, get), true);
});

test("resolveElementConditions handles visibility and conditional styles", () => {
  const element = {
    settings: {
      conditions: {
        visibleWhen: { variable: "tab", operator: "equals", value: "deals" },
        styleWhen: [
          {
            id: "s1",
            variable: "selected",
            operator: "equals",
            value: "cable",
            tailwindStyles: "font-bold ring-2",
            styles: { backgroundColor: "#eef5ff", borderColor: "#2563eb" },
          },
        ],
      },
    },
  };

  // Hidden when tab !== deals
  const hidden = resolveElementConditions(element, (k) => (k === "tab" ? "hot" : "cable"));
  assert.equal(hidden.visible, false);

  // Visible + styled when both match
  const active = resolveElementConditions(element, (k) => (k === "tab" ? "deals" : "cable"));
  assert.equal(active.visible, true);
  assert.equal(active.extraClassName, "font-bold ring-2");
  assert.deepEqual(active.extraStyle, { backgroundColor: "#eef5ff", borderColor: "#2563eb" });

  // Visible + no extra style when selected !== cable
  const idle = resolveElementConditions(element, (k) => (k === "tab" ? "deals" : "all"));
  assert.equal(idle.visible, true);
  assert.equal(idle.extraClassName, "");
  assert.equal(idle.extraStyle, undefined);
});

test("collectClasses scans conditional styleWhen tailwindStyles", () => {
  const classes = collectClasses([
    {
      tailwindStyles: "px-3 py-1",
      settings: {
        conditions: {
          styleWhen: [{ id: "s1", variable: "tab", operator: "equals", value: "deals", tailwindStyles: "bg-primary text-primary-foreground" }],
        },
      },
    },
  ]);
  assert.ok(classes.includes("px-3"));
  assert.ok(classes.includes("bg-primary"));
  assert.ok(classes.includes("text-primary-foreground"));
});
