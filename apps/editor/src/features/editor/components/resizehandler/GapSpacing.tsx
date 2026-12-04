import React from "react";
import type { GapSlotRect } from "./spacingGeometry";
import { SpacingHandle, SpacingPill, type SpacingControls, type SpacingFocus } from "./SpacingParts";

/** The band and handle between the first two children of a flex or grid container. */
export function GapSpacing({
  slot,
  gap,
  focus,
  controls,
}: {
  readonly slot: GapSlotRect;
  readonly gap: number;
  readonly focus: SpacingFocus;
  readonly controls: SpacingControls;
}): React.ReactElement {
  const lit = focus.showAll || focus.activeKind === "gap" || focus.hovered === "gap";
  return (
    <>
      {lit && (
        <div
          className="pointer-events-none absolute z-10 bg-violet-500/18"
          style={{ left: slot.left, top: slot.top, width: slot.width, height: slot.height }}
        >
          {gap > 0 && <SpacingPill colour="bg-violet-600/90" value={gap} />}
        </div>
      )}
      <SpacingHandle
        id="gap"
        position={{
          left: slot.left + slot.width / 2,
          top: slot.top + slot.height / 2,
          transform: "translate(-50%, -50%)",
        }}
        controls={controls}
        upright={slot.axis === "horizontal"}
        colour="bg-violet-500"
        idleOpacity="opacity-45"
        lit={lit}
      />
    </>
  );
}
