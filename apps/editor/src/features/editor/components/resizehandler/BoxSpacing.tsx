import React from "react";
import type { SpacingSide } from "@/features/editor/utils/element/spacingMath";
import {
  isTopOrBottom,
  marginBandStyle,
  marginHandlePosition,
  paddingBandStyle,
  paddingHandlePosition,
  SIDES,
  type BoxKind,
} from "./spacingGeometry";
import { SpacingHandle, SpacingPill, type SpacingControls, type SpacingFocus } from "./SpacingParts";

/** Smallest value, in CSS pixels, whose band is wide enough for a pill. */
const MIN_PX_FOR_PILL = 14;

// Class names are written out in full so that Tailwind finds them.
const BOX_KINDS = {
  padding: {
    bandStyle: paddingBandStyle,
    handlePosition: paddingHandlePosition,
    band: "bg-emerald-500/12",
    litBand: "bg-emerald-500/20",
    pill: "bg-emerald-600/90",
    bar: "bg-emerald-500",
    idleOpacity: "opacity-35",
  },
  margin: {
    bandStyle: marginBandStyle,
    handlePosition: marginHandlePosition,
    band: "bg-amber-500/12",
    litBand: "bg-amber-500/20",
    pill: "bg-amber-600/90",
    bar: "bg-amber-500",
    idleOpacity: "opacity-45",
  },
} as const;

type SideValues = Readonly<Record<SpacingSide, number>>;

function isSideActive(focus: SpacingFocus, kind: BoxKind, side: SpacingSide): boolean {
  return focus.activeKind === kind && focus.activeSides.includes(side);
}

function isSideLit(focus: SpacingFocus, kind: BoxKind, side: SpacingSide): boolean {
  return isSideActive(focus, kind, side) || focus.hovered === `${kind}-${side}`;
}

/** The sides that carry a margin handle: those with a margin, unless all are shown. */
export function marginHandleSides(margin: SideValues, focus: SpacingFocus): readonly SpacingSide[] {
  return SIDES.filter(
    (side) => focus.showAll || margin[side] > 0 || isSideActive(focus, "margin", side),
  );
}

export function BoxBands({
  kind,
  values,
  zoom,
  focus,
}: {
  readonly kind: BoxKind;
  readonly values: SideValues;
  readonly zoom: number;
  readonly focus: SpacingFocus;
}): React.ReactElement | null {
  const visible =
    focus.showAll || focus.activeKind === kind || focus.hovered?.startsWith(`${kind}-`);
  if (!visible) return null;
  const look = BOX_KINDS[kind];
  return (
    <>
      {SIDES.map((side) => {
        const px = values[side];
        const lit = isSideLit(focus, kind, side);
        if (px <= 0 && !lit) return null;
        return (
          <div
            key={side}
            className={`pointer-events-none absolute z-10 ${lit ? look.litBand : look.band}`}
            style={look.bandStyle(side, px * zoom)}
          >
            {px >= MIN_PX_FOR_PILL && <SpacingPill colour={look.pill} value={px} />}
          </div>
        );
      })}
    </>
  );
}

export function BoxHandles({
  kind,
  sides,
  values,
  zoom,
  focus,
  controls,
}: {
  readonly kind: BoxKind;
  readonly sides: readonly SpacingSide[];
  readonly values: SideValues;
  readonly zoom: number;
  readonly focus: SpacingFocus;
  readonly controls: SpacingControls;
}): React.ReactElement {
  const look = BOX_KINDS[kind];
  return (
    <>
      {sides.map((side) => (
        <SpacingHandle
          key={side}
          id={`${kind}-${side}`}
          position={look.handlePosition(side, values[side] * zoom)}
          controls={controls}
          upright={!isTopOrBottom(side)}
          colour={look.bar}
          idleOpacity={look.idleOpacity}
          lit={focus.showAll || isSideLit(focus, kind, side)}
        />
      ))}
    </>
  );
}
