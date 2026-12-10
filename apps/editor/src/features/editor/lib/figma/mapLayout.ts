import type { CSSProperties } from "react";
import type { FigmaNode } from "./figmaTypes";
import { px, round } from "./mapPaint";

const JUSTIFY = { MIN: "flex-start", CENTER: "center", MAX: "flex-end", SPACE_BETWEEN: "space-between" } as const;
const ALIGN = { MIN: "flex-start", CENTER: "center", MAX: "flex-end", BASELINE: "baseline" } as const;

export const isAutoLayout = (n: FigmaNode): boolean => n.layoutMode === "HORIZONTAL" || n.layoutMode === "VERTICAL";

function padding([t, r, b, l]: number[]): string {
  if (t === r && r === b && b === l) return px(t);
  if (t === b && r === l) return `${px(t)} ${px(r)}`;
  return [t, r, b, l].map(px).join(" ");
}

export function containerStyles(node: FigmaNode): CSSProperties {
  if (!isAutoLayout(node)) return { position: "relative" };
  // position: relative is the containing block for ABSOLUTE children.
  const out: CSSProperties = { position: "relative", display: "flex", flexDirection: node.layoutMode === "HORIZONTAL" ? "row" : "column" };
  const pad = [node.paddingTop, node.paddingRight, node.paddingBottom, node.paddingLeft].map((v) => v ?? 0);
  if (pad.some((v) => v !== 0)) out.padding = padding(pad);
  const justify = node.primaryAxisAlignItems ?? "MIN";
  if (justify !== "MIN") out.justifyContent = JUSTIFY[justify];
  // Always set: CSS defaults to stretch, Figma to MIN.
  out.alignItems = ALIGN[node.counterAxisAlignItems ?? "MIN"];
  const main = justify === "SPACE_BETWEEN" ? 0 : node.itemSpacing ?? 0;
  if (node.layoutWrap === "WRAP") {
    out.flexWrap = "wrap";
    const cross = node.counterAxisSpacing ?? 0;
    const [rowGap, columnGap] = node.layoutMode === "HORIZONTAL" ? [cross, main] : [main, cross];
    if (rowGap) out.rowGap = px(rowGap);
    if (columnGap) out.columnGap = px(columnGap);
  } else if (main) {
    out.gap = px(main);
  }
  return out;
}

export function childStyles(child: FigmaNode, parent: FigmaNode): CSSProperties {
  if (isAutoLayout(parent) && child.layoutPositioning !== "ABSOLUTE") return flowChildStyles(child, parent);
  return absoluteChildStyles(child, parent);
}

function flowChildStyles(child: FigmaNode, parent: FigmaNode): CSSProperties {
  const out: Record<string, string> = { flexShrink: "0" };
  const box = child.absoluteBoundingBox;
  const horizontal = parent.layoutMode === "HORIZONTAL";
  const sizing = { width: child.layoutSizingHorizontal ?? "FIXED", height: child.layoutSizingVertical ?? "FIXED" };
  for (const axis of ["width", "height"] as const) {
    const isMain = (axis === "width") === horizontal;
    const mode = sizing[axis];
    if (mode === "FIXED" && box) {
      out[axis] = px(box[axis]);
    } else if (mode === "FILL") {
      if (isMain) {
        delete out.flexShrink;
        // 0% rather than 0: a bare 0 basis collapses inside a HUG (indefinite) parent.
        out.flex = "1 1 0%";
        out[axis === "width" ? "minWidth" : "minHeight"] = "0px";
      } else {
        out.alignSelf = "stretch";
      }
    } else if (mode === "HUG" && axis === "width" && child.type === "TEXT" && child.textAutoResize === "WIDTH_AND_HEIGHT") {
      out.width = "max-content";
    }
  }
  for (const key of ["minWidth", "maxWidth", "minHeight", "maxHeight"] as const) {
    const v = child[key];
    if (typeof v === "number") out[key] = px(v);
  }
  return out as CSSProperties;
}

type Axis = "START" | "END" | "CENTER" | "STRETCH" | "SCALE";
const H_AXIS = { LEFT: "START", RIGHT: "END", CENTER: "CENTER", LEFT_RIGHT: "STRETCH", SCALE: "SCALE" } as const;
const V_AXIS = { TOP: "START", BOTTOM: "END", CENTER: "CENTER", TOP_BOTTOM: "STRETCH", SCALE: "SCALE" } as const;
const pct = (v: number) => `${round(v * 100)}%`;

function placeAxis(
  axis: Axis, start: number, end: number, size: number, parentSize: number,
  keys: { start: string; end: string; size: string },
): { styles: Record<string, string>; centered: boolean } {
  switch (axis) {
    case "END":
      return { styles: { [keys.end]: px(end), [keys.size]: px(size) }, centered: false };
    case "STRETCH":
      return { styles: { [keys.start]: px(start), [keys.end]: px(end) }, centered: false };
    case "CENTER":
      return { styles: { [keys.start]: `calc(50% + ${px(start + size / 2 - parentSize / 2)})`, [keys.size]: px(size) }, centered: true };
    case "SCALE":
      // A zero-size parent has no proportions to scale against; keep the START placement.
      if (parentSize === 0) return { styles: { [keys.start]: px(start), [keys.size]: px(size) }, centered: false };
      return { styles: { [keys.start]: pct(start / parentSize), [keys.size]: pct(size / parentSize) }, centered: false };
    default:
      return { styles: { [keys.start]: px(start), [keys.size]: px(size) }, centered: false };
  }
}

function absoluteChildStyles(child: FigmaNode, parent: FigmaNode): CSSProperties {
  const c = child.absoluteBoundingBox;
  const p = parent.absoluteBoundingBox;
  if (!c || !p) return {};
  const h = H_AXIS[child.constraints?.horizontal ?? "LEFT"];
  const v = V_AXIS[child.constraints?.vertical ?? "TOP"];
  const x = placeAxis(h, c.x - p.x, p.x + p.width - (c.x + c.width), c.width, p.width, { start: "left", end: "right", size: "width" });
  const y = placeAxis(v, c.y - p.y, p.y + p.height - (c.y + c.height), c.height, p.height, { start: "top", end: "bottom", size: "height" });
  const out: Record<string, string> = { position: "absolute", ...x.styles, ...y.styles };
  if (x.centered && y.centered) out.transform = "translate(-50%, -50%)";
  else if (x.centered) out.transform = "translateX(-50%)";
  else if (y.centered) out.transform = "translateY(-50%)";
  return out as CSSProperties;
}

export function rootStyles(root: FigmaNode): CSSProperties {
  const box = root.absoluteBoundingBox;
  const out: CSSProperties = { ...containerStyles(root), width: "100%", marginLeft: "auto", marginRight: "auto" };
  if (box) {
    out.maxWidth = px(box.width);
    if (!isAutoLayout(root)) out.minHeight = px(box.height);
  }
  return out;
}
