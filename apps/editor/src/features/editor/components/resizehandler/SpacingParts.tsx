import React from "react";
import {
  spacingCursor,
  type GapAxis,
  type SpacingHandleId,
  type SpacingPreview,
  type SpacingSide,
} from "@/features/editor/utils/element/spacingMath";

/** What the pointer or the running gesture is pointing at. */
export interface SpacingFocus {
  readonly activeKind: SpacingPreview["kind"] | null;
  readonly activeSides: readonly SpacingSide[];
  readonly hovered: SpacingHandleId | null;
  readonly showAll: boolean;
}

/** What every handle needs to report hovering and to start a gesture. */
export interface SpacingControls {
  readonly gapAxis: GapAxis;
  readonly setHovered: React.Dispatch<React.SetStateAction<SpacingHandleId | null>>;
  readonly start: (handle: SpacingHandleId, event: React.PointerEvent) => void;
}

export function SpacingPill({
  colour,
  value,
}: {
  readonly colour: string;
  readonly value: number;
}): React.ReactElement {
  return (
    <span
      className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded ${colour} px-1 py-px font-mono text-[9px] leading-none font-semibold text-white`}
    >
      {value}
    </span>
  );
}

export function SpacingHandle({
  id,
  position,
  controls,
  upright,
  colour,
  idleOpacity,
  lit,
}: {
  readonly id: SpacingHandleId;
  readonly position: React.CSSProperties;
  readonly controls: SpacingControls;
  /** Whether the visible bar stands upright or lies flat. */
  readonly upright: boolean;
  readonly colour: string;
  readonly idleOpacity: string;
  readonly lit: boolean;
}): React.ReactElement {
  const shape = upright ? "h-4 w-[3px]" : "h-[3px] w-4";
  const opacity = lit ? "opacity-100" : `${idleOpacity} hover:opacity-100`;
  return (
    <div
      data-spacing-handle={id}
      className="pointer-events-auto absolute z-35 flex items-center justify-center p-1.5"
      style={{ ...position, cursor: spacingCursor(id, controls.gapAxis) }}
      onPointerEnter={() => controls.setHovered(id)}
      onPointerLeave={() => controls.setHovered((prev) => (prev === id ? null : prev))}
      onPointerDown={(event) => controls.start(id, event)}
    >
      <span className={`block ${shape} rounded-full ${colour} transition-opacity ${opacity}`} />
    </div>
  );
}
