import React, { memo, useMemo, useState } from "react";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import {
  readComputedSpacing,
  type ComputedSpacing,
  type SpacingHandleId,
} from "@/features/editor/utils/element/spacingMath";
import type { ManipulationSession } from "../canvas/canvasTypes";
import type { ElementRect } from "../canvas/rectTracker";
import { BoxBands, BoxHandles, marginHandleSides } from "./BoxSpacing";
import { GapSpacing } from "./GapSpacing";
import { measureGapSlot, paddingHandleSides } from "./spacingGeometry";
import type { SpacingControls, SpacingFocus } from "./SpacingParts";

export interface SpacingChromeProps {
  /** Element box in stage pixels (already scaled by the canvas zoom). */
  readonly rect: ElementRect;
  /**
   * Effective canvas zoom. Bands are drawn at `px * zoom` so they cover the
   * scaled element, while pills show true CSS px and handles stay 1:1.
   */
  readonly zoom: number;
  readonly element: EditorElement;
  readonly node: HTMLElement | null;
  readonly session: ManipulationSession;
  readonly canEdit: boolean;
  readonly showAllSpacing: boolean;
  readonly onStartSpacing: (
    element: EditorElement,
    node: HTMLElement,
    handle: SpacingHandleId,
    event: React.PointerEvent,
  ) => void;
}

/** The node's spacing and layout as the browser currently computes them. */
function useRenderedSpacing(
  node: HTMLElement | null,
  element: EditorElement,
  rect: ElementRect,
): { readonly computed: ComputedSpacing | null; readonly isFlexOrGrid: boolean } {
  const computed = useMemo(() => {
    if (!node) return null;
    const view = node.ownerDocument.defaultView ?? window;
    return readComputedSpacing(view.getComputedStyle(node));
  }, [node, element.styles, element.tailwindStyles, rect.width, rect.height]);

  const isFlexOrGrid = useMemo(() => {
    if (!node) return false;
    const view = node.ownerDocument.defaultView ?? window;
    const display = view.getComputedStyle(node).display;
    return display.includes("flex") || display.includes("grid");
  }, [node, element.styles, element.tailwindStyles]);

  return { computed, isFlexOrGrid };
}

export const SpacingChrome = memo(function SpacingChrome({
  rect,
  element,
  node,
  session,
  canEdit,
  showAllSpacing,
  zoom,
  onStartSpacing,
}: SpacingChromeProps): React.ReactElement | null {
  const [hovered, setHovered] = useState<SpacingHandleId | null>(null);
  const { computed, isFlexOrGrid } = useRenderedSpacing(node, element, rect);

  if (!canEdit || !node || !computed) return null;
  if (session.kind === "moving" || session.kind === "resizing") return null;

  // While this element's spacing is being dragged, show the gesture's values.
  const preview =
    session.kind === "spacing" && session.elementId === element.id ? session.preview : null;
  const { padding, margin, gap } = preview ?? computed;
  const focus: SpacingFocus = {
    activeKind: preview?.kind ?? null,
    activeSides: preview?.activeSides ?? [],
    hovered,
    showAll: showAllSpacing,
  };
  const controls: SpacingControls = {
    gapAxis: computed.gapAxis,
    setHovered,
    start: (handle, event) => onStartSpacing(element, node, handle, event),
  };
  const gapSlot = isFlexOrGrid ? measureGapSlot(node, computed.gapAxis, zoom) : null;

  return (
    <>
      <BoxBands kind="padding" values={padding} zoom={zoom} focus={focus} />
      <BoxBands kind="margin" values={margin} zoom={zoom} focus={focus} />
      <BoxHandles
        kind="padding"
        sides={paddingHandleSides(rect)}
        values={padding}
        zoom={zoom}
        focus={focus}
        controls={controls}
      />
      <BoxHandles
        kind="margin"
        sides={marginHandleSides(margin, focus)}
        values={margin}
        zoom={zoom}
        focus={focus}
        controls={controls}
      />
      {gapSlot && <GapSpacing slot={gapSlot} gap={gap} focus={focus} controls={controls} />}
      {preview && (
        <div
          className="pointer-events-none absolute left-1/2 bottom-0 z-50 -translate-x-1/2 translate-y-[calc(100%+8px)] rounded-full bg-zinc-900/95 px-2 py-0.5 font-mono text-[11px] font-medium whitespace-nowrap text-white shadow-md"
          data-spacing-hud
        >
          {preview.label}
        </div>
      )}
    </>
  );
});
