import type React from "react";
import type { GapAxis, SpacingSide } from "@/features/editor/utils/element/spacingMath";
import type { ElementRect } from "../canvas/rectTracker";

export type BoxKind = "padding" | "margin";

export const SIDES: readonly SpacingSide[] = ["top", "right", "bottom", "left"];

/** Below this many stage pixels an axis has no room for its two padding handles. */
const MIN_BOX_FOR_SPACING = 36;

export function isTopOrBottom(side: SpacingSide): boolean {
  return side === "top" || side === "bottom";
}

/** The sides of a box that are large enough to carry a padding handle. */
export function paddingHandleSides(rect: ElementRect): readonly SpacingSide[] {
  return SIDES.filter(
    (side) => (isTopOrBottom(side) ? rect.height : rect.width) >= MIN_BOX_FOR_SPACING,
  );
}

export function paddingBandStyle(side: SpacingSide, px: number): React.CSSProperties {
  switch (side) {
    case "top":
      return { top: 0, left: 0, right: 0, height: px };
    case "bottom":
      return { bottom: 0, left: 0, right: 0, height: px };
    case "left":
      return { top: 0, bottom: 0, left: 0, width: px };
    case "right":
      return { top: 0, bottom: 0, right: 0, width: px };
  }
}

export function marginBandStyle(side: SpacingSide, px: number): React.CSSProperties {
  switch (side) {
    case "top":
      return { top: -px, left: 0, right: 0, height: px };
    case "bottom":
      return { bottom: -px, left: 0, right: 0, height: px };
    case "left":
      return { top: 0, bottom: 0, left: -px, width: px };
    case "right":
      return { top: 0, bottom: 0, right: -px, width: px };
  }
}

export function paddingHandlePosition(side: SpacingSide, px: number): React.CSSProperties {
  const inset = Math.max(8, Math.min(px / 2, 24));
  switch (side) {
    case "top":
      return { top: inset, left: "50%", transform: "translate(-50%, -50%)" };
    case "bottom":
      return { bottom: inset, left: "50%", transform: "translate(-50%, 50%)" };
    case "left":
      return { left: inset, top: "50%", transform: "translate(-50%, -50%)" };
    case "right":
      return { right: inset, top: "50%", transform: "translate(50%, -50%)" };
  }
}

export function marginHandlePosition(side: SpacingSide, px: number): React.CSSProperties {
  const offset = Math.max(10, Math.min(px / 2, 26));
  switch (side) {
    case "top":
      return { top: -offset, left: "50%", transform: "translate(-50%, -50%)" };
    case "bottom":
      return { bottom: -offset, left: "50%", transform: "translate(-50%, 50%)" };
    case "left":
      return { left: -offset, top: "50%", transform: "translate(-50%, -50%)" };
    case "right":
      return { right: -offset, top: "50%", transform: "translate(50%, -50%)" };
  }
}

export interface GapSlotRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly axis: GapAxis;
}

/** The space between a container's first two children, in stage pixels. */
export function measureGapSlot(
  node: HTMLElement,
  axis: GapAxis,
  zoom: number,
): GapSlotRect | null {
  const [first, second] = node.children;
  if (!first || !second) return null;

  const parent = node.getBoundingClientRect();
  const a = first.getBoundingClientRect();
  const b = second.getBoundingClientRect();
  const horizontal = axis === "horizontal";

  // Along the layout axis: the span between the two facing edges.
  const edgeA = horizontal ? a.right : a.bottom;
  const edgeB = horizontal ? b.left : b.top;
  const start = Math.min(edgeA, edgeB);
  const length = Math.max(8, Math.max(edgeA, edgeB) - start);

  // Across it: the extent covered by both children.
  const crossStart = horizontal ? Math.min(a.top, b.top) : Math.min(a.left, b.left);
  const crossEnd = horizontal ? Math.max(a.bottom, b.bottom) : Math.max(a.right, b.right);
  const crossLength = Math.max(16, crossEnd - crossStart);

  return {
    axis,
    left: (horizontal ? start - parent.left : crossStart - parent.left) * zoom,
    top: (horizontal ? crossStart - parent.top : start - parent.top) * zoom,
    width: (horizontal ? length : crossLength) * zoom,
    height: (horizontal ? crossLength : length) * zoom,
  };
}
