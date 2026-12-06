import assert from "node:assert/strict";
import { test } from "node:test";
import { childStyles, containerStyles, rootStyles } from "../apps/editor/src/features/editor/lib/figma/mapLayout";
import type { FigmaNode } from "../apps/editor/src/features/editor/lib/figma/figmaTypes";

const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
const frame = (extra: Partial<FigmaNode>): FigmaNode => ({ id: "p", name: "p", type: "FRAME", absoluteBoundingBox: box(0, 0, 200, 100), ...extra });
const child = (extra: Partial<FigmaNode>): FigmaNode => ({ id: "c", name: "c", type: "RECTANGLE", absoluteBoundingBox: box(10, 20, 100, 40), ...extra });

test("containerStyles maps auto-layout to flex", () => {
  assert.deepEqual(
    containerStyles(frame({ layoutMode: "VERTICAL", paddingTop: 16, paddingRight: 16, paddingBottom: 16, paddingLeft: 16, itemSpacing: 8, counterAxisAlignItems: "CENTER" })),
    { position: "relative", display: "flex", flexDirection: "column", padding: "16px", alignItems: "center", gap: "8px" },
  );
  assert.deepEqual(
    containerStyles(frame({ layoutMode: "HORIZONTAL", primaryAxisAlignItems: "SPACE_BETWEEN", itemSpacing: 8, paddingTop: 4, paddingBottom: 4, paddingLeft: 8, paddingRight: 8 })),
    { position: "relative", display: "flex", flexDirection: "row", padding: "4px 8px", justifyContent: "space-between", alignItems: "flex-start" },
  );
  assert.deepEqual(
    containerStyles(frame({ layoutMode: "HORIZONTAL", layoutWrap: "WRAP", itemSpacing: 8, counterAxisSpacing: 12 })),
    { position: "relative", display: "flex", flexDirection: "row", alignItems: "flex-start", flexWrap: "wrap", rowGap: "12px", columnGap: "8px" },
  );
  assert.deepEqual(containerStyles(frame({ layoutMode: "NONE" })), { position: "relative" });
});

test("childStyles sizes flow children by FIXED / FILL / HUG", () => {
  const row = frame({ layoutMode: "HORIZONTAL" });
  assert.deepEqual(childStyles(child({ layoutSizingHorizontal: "FILL", layoutSizingVertical: "FIXED" }), row), {
    flex: "1 1 0%", minWidth: "0px", height: "40px",
  });
  assert.deepEqual(childStyles(child({ layoutSizingHorizontal: "HUG", layoutSizingVertical: "FILL" }), row), {
    flexShrink: "0", alignSelf: "stretch",
  });
  assert.deepEqual(childStyles(child({ minWidth: 50, maxWidth: 300 }), row), {
    flexShrink: "0", width: "100px", height: "40px", minWidth: "50px", maxWidth: "300px",
  });
});

test("childStyles positions children of non-auto-layout frames by constraints", () => {
  const p = frame({ layoutMode: "NONE" });
  assert.deepEqual(childStyles(child({}), p), { position: "absolute", left: "10px", width: "100px", top: "20px", height: "40px" });
  assert.deepEqual(childStyles(child({ constraints: { horizontal: "RIGHT", vertical: "BOTTOM" } }), p), {
    position: "absolute", right: "90px", width: "100px", bottom: "40px", height: "40px",
  });
  assert.deepEqual(childStyles(child({ constraints: { horizontal: "LEFT_RIGHT", vertical: "TOP_BOTTOM" } }), p), {
    position: "absolute", left: "10px", right: "90px", top: "20px", bottom: "40px",
  });
  assert.deepEqual(childStyles(child({ constraints: { horizontal: "SCALE", vertical: "TOP" } }), p), {
    position: "absolute", left: "5%", width: "50%", top: "20px", height: "40px",
  });
  assert.deepEqual(childStyles(child({ constraints: { horizontal: "SCALE", vertical: "SCALE" } }), frame({ layoutMode: "NONE", absoluteBoundingBox: box(0, 0, 0, 0) })), {
    position: "absolute", left: "10px", width: "100px", top: "20px", height: "40px",
  });
  assert.deepEqual(childStyles(child({ absoluteBoundingBox: box(50, 30, 100, 40), constraints: { horizontal: "CENTER", vertical: "CENTER" } }), p), {
    position: "absolute", left: "calc(50% + 0px)", width: "100px", top: "calc(50% + 0px)", height: "40px", transform: "translate(-50%, -50%)",
  });
});

test("absolute-positioned children of auto-layout frames are placed absolutely", () => {
  const styles = childStyles(child({ layoutPositioning: "ABSOLUTE" }), frame({ layoutMode: "VERTICAL" }));
  assert.equal(styles.position, "absolute");
});

test("auto-layout containers are the containing block for absolute children", () => {
  assert.equal(containerStyles(frame({ layoutMode: "VERTICAL" })).position, "relative");
});

test("rootStyles centers the section at the frame's width", () => {
  assert.deepEqual(rootStyles(frame({ layoutMode: "NONE", absoluteBoundingBox: box(0, 0, 1440, 800) })), {
    position: "relative", width: "100%", marginLeft: "auto", marginRight: "auto", maxWidth: "1440px", minHeight: "800px",
  });
});
