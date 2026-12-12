import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  ALL_ELEMENT_TYPES,
  CONTAINER_ELEMENT_TYPES,
  EDITABLE_ELEMENT_TYPES,
  ELEMENT_SPECS,
  OVERLAY_ELEMENT_TYPES,
  type ElementType,
} from "../packages/site-runtime/src/types/elements";

const REPO_ROOT = resolve(import.meta.dirname, "..", "..");
const GO_API_MODEL_PATH = resolve(
  REPO_ROOT,
  "webbuilder.api.go/internal/models/element.model.go",
);
const MCP_TOOLS_PATH = resolve(
  REPO_ROOT,
  "webbuilder.mcp.go/internal/agent/tools_tab.go",
);

test("ELEMENT_SPECS flags stay in sync with element-types tuples", () => {
  const containerSet = new Set<ElementType>(CONTAINER_ELEMENT_TYPES);
  const overlaySet = new Set<ElementType>(OVERLAY_ELEMENT_TYPES);
  const editableSet = new Set<ElementType>(EDITABLE_ELEMENT_TYPES);

  for (const type of ALL_ELEMENT_TYPES) {
    const spec = ELEMENT_SPECS[type];
    assert.ok(spec, `Missing ELEMENT_SPECS entry for ${type}`);
    assert.equal(
      Boolean(spec.container),
      containerSet.has(type),
      `ELEMENT_SPECS.${type}.container disagrees with CONTAINER_ELEMENT_TYPES`,
    );
    assert.equal(
      Boolean(spec.overlay),
      overlaySet.has(type),
      `ELEMENT_SPECS.${type}.overlay disagrees with OVERLAY_ELEMENT_TYPES`,
    );
    assert.equal(
      Boolean(spec.editable),
      editableSet.has(type),
      `ELEMENT_SPECS.${type}.editable disagrees with EDITABLE_ELEMENT_TYPES`,
    );
  }
});

test("Go API containerTypes includes every site-runtime CONTAINER_ELEMENT_TYPES entry", (t) => {
  if (!existsSync(GO_API_MODEL_PATH)) {
    t.skip("Sibling webbuilder.api.go repo not present");
    return;
  }

  const source = readFileSync(GO_API_MODEL_PATH, "utf8");
  const blockMatch = source.match(/containerTypes\s*=\s*map\[string\]bool\{([\s\S]*?)\}/);
  assert.ok(blockMatch, "Could not locate containerTypes map in element.model.go");

  const goContainers = new Set<string>();
  for (const match of blockMatch[1].matchAll(/"([A-Za-z0-9]+)"\s*:\s*true/g)) {
    if (match[1]) {
      goContainers.add(match[1]);
    }
  }

  const missing = CONTAINER_ELEMENT_TYPES.filter((type) => !goContainers.has(type));
  assert.deepEqual(
    missing,
    [],
    `webbuilder.api.go containerTypes is missing: ${missing.join(", ")}`,
  );
});

test("MCP NewElement.Type jsonschema documents every ALL_ELEMENT_TYPES entry", (t) => {
  if (!existsSync(MCP_TOOLS_PATH)) {
    t.skip("Sibling webbuilder.mcp.go repo not present");
    return;
  }

  const source = readFileSync(MCP_TOOLS_PATH, "utf8");
  const structMatch = source.match(
    /type NewElement struct \{[\s\S]*?Type\s+string\s+`[^`]*jsonschema:"([^"]+)"/,
  );
  assert.ok(
    structMatch?.[1],
    "Could not locate NewElement.Type jsonschema tag in tools_tab.go",
  );

  const schemaDoc = structMatch[1];
  const missing = ALL_ELEMENT_TYPES.filter(
    (type) => !new RegExp(`\\b${type}\\b`).test(schemaDoc),
  );
  assert.deepEqual(
    missing,
    [],
    `webbuilder.mcp.go NewElement.Type jsonschema is missing: ${missing.join(", ")}`,
  );
});
