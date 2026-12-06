import type {
  CommentThread,
  DraftPinAnchor,
} from "../interfaces/elementcomment.interface";

export interface FrameRectBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

function safePositiveNumber(value: number | null | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
}

export function computeElementAnchor(params: {
  readonly clickFrameX: number;
  readonly clickFrameY: number;
  readonly frameWidth: number;
  readonly elementId: string;
  readonly elementLabel?: string;
  readonly elementRect: FrameRectBox;
  readonly pageId?: string;
}): DraftPinAnchor {
  const safeWidth = safePositiveNumber(params.elementRect.width, 1);
  const safeHeight = safePositiveNumber(params.elementRect.height, 1);
  const offsetX = clampUnit((params.clickFrameX - params.elementRect.left) / safeWidth);
  const offsetY = clampUnit((params.clickFrameY - params.elementRect.top) / safeHeight);

  return {
    pageId: params.pageId ?? "",
    anchorType: "element",
    elementId: params.elementId,
    elementLabel: params.elementLabel,
    x: Math.max(0, params.clickFrameX),
    y: Math.max(0, params.clickFrameY),
    offsetX,
    offsetY,
    anchorWidth: Math.max(1, Math.round(safePositiveNumber(params.frameWidth, 1440))),
  };
}

export function computePageAnchor(params: {
  readonly clickFrameX: number;
  readonly clickFrameY: number;
  readonly frameWidth: number;
  readonly pageId: string;
}): DraftPinAnchor {
  return {
    pageId: params.pageId,
    anchorType: "page",
    x: Math.max(0, Number.isFinite(params.clickFrameX) ? params.clickFrameX : 0),
    y: Math.max(0, Number.isFinite(params.clickFrameY) ? params.clickFrameY : 0),
    anchorWidth: Math.max(1, Math.round(safePositiveNumber(params.frameWidth, 1440))),
  };
}

export function projectThreadPinPosition(params: {
  readonly thread: Pick<
    CommentThread,
    "anchorType" | "elementId" | "x" | "y" | "offsetX" | "offsetY" | "anchorWidth"
  >;
  readonly elementRect: FrameRectBox | null;
  readonly frameWidth: number;
}): { readonly x: number; readonly y: number; readonly orphaned: boolean } {
  const { thread, elementRect } = params;
  if (thread.anchorType === "element" && elementRect !== null) {
    const ox = clampUnit(thread.offsetX ?? 0.9);
    const oy = clampUnit(thread.offsetY ?? 0.1);
    return {
      x: elementRect.left + elementRect.width * ox,
      y: elementRect.top + elementRect.height * oy,
      orphaned: false,
    };
  }

  const currentFrameWidth = safePositiveNumber(params.frameWidth, 1440);
  const baseWidth = safePositiveNumber(thread.anchorWidth, currentFrameWidth);
  const scale = currentFrameWidth / baseWidth;
  const fallbackX = Number.isFinite(thread.x) ? Math.max(0, thread.x) * scale : 24;
  const fallbackY = Number.isFinite(thread.y) ? Math.max(0, thread.y) : 24;

  return {
    x: fallbackX,
    y: fallbackY,
    orphaned: thread.anchorType === "element",
  };
}

export function isThreadOrphaned(
  thread: Pick<CommentThread, "anchorType" | "elementId">,
  liveDomElementIds: ReadonlySet<string>,
  storeElementIds: ReadonlySet<string>,
): boolean {
  if (thread.anchorType !== "element") return false;
  const eid = thread.elementId?.trim();
  if (!eid) return true;
  return !liveDomElementIds.has(eid) && !storeElementIds.has(eid);
}
