import { create } from "zustand";
import type { Breakpoint } from "@webbuilder/site-runtime/types/elements";
import type { Viewport } from "../context/EditorContext";

export type ViewportPreset = "mobile" | "tablet" | "desktop";
export type ZoomMode = "fit" | "manual";

export const STAGE_HORIZONTAL_GUTTER_PX = 64;
export const STAGE_TOP_GUTTER_PX = 40;
export const STAGE_BOTTOM_GUTTER_PX = 32;
export const MIN_FRAME_WIDTH_PX = 320;
export const MAX_FRAME_WIDTH_PX = 2560;
export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 2.0;
export const ZOOM_PRESETS: readonly number[] = [0.5, 0.75, 1, 1.25, 1.5, 2];

export function nextZoomStep(current: number, direction: "in" | "out"): number {
  const epsilon = 0.005;
  if (direction === "in") {
    const next = ZOOM_PRESETS.find((preset) => preset > current + epsilon);
    return next ?? MAX_ZOOM;
  }
  for (let i = ZOOM_PRESETS.length - 1; i >= 0; i -= 1) {
    if (ZOOM_PRESETS[i] < current - epsilon) return ZOOM_PRESETS[i];
  }
  return MIN_ZOOM;
}

export const PRESET_WIDTHS: Readonly<Record<ViewportPreset, number>> = {
  mobile: 375,
  tablet: 768,
  desktop: 1440,
};

const BREAKPOINT_MIN_WIDTH: Readonly<Record<Breakpoint, number | null>> = {
  default: null,
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
};

/** Horizontal overlay insets (px) kept clear when explicitly fitting the frame. */
export interface SafeInsets {
  readonly left: number;
  readonly right: number;
}

export const ZERO_INSETS: SafeInsets = { left: 0, right: 0 };

/** A point in stage-local pixels (origin at the stage's top-left corner). */
export interface StagePoint {
  readonly x: number;
  readonly y: number;
}

export interface CanvasViewportData {
  readonly frameWidthPx: number;
  readonly preset: ViewportPreset | "custom";
  readonly activeBreakpoint: Breakpoint;
  readonly zoomMode: ZoomMode;
  readonly manualZoom: number;
  readonly stageWidthPx: number;
  readonly stageHeightPx: number;
  readonly panX: number;
  readonly panY: number;
  /** Insets locked at the last explicit fit/preset (never updated by panel toggles). */
  readonly fitInsets: SafeInsets;
  /** Live floating panel widths used only when the user clicks Fit / changes preset. */
  readonly overlayInsets: SafeInsets;
}

export interface CanvasViewportStoreState extends CanvasViewportData {
  setPreset: (preset: ViewportPreset) => void;
  scrubFrameWidth: (widthPx: number) => void;
  setActiveBreakpoint: (bp: Breakpoint) => void;
  setStageBounds: (widthPx: number, heightPx: number) => void;
  setOverlayInsets: (insets: SafeInsets) => void;
  /**
   * Zooms by a wheel delta. With a stage-local `anchor`, pan is adjusted so
   * the page point under that cursor stays fixed on screen.
   */
  zoomByWheel: (deltaY: number, anchor?: StagePoint) => void;
  setManualZoom: (zoom: number) => void;
  stepZoom: (direction: "in" | "out") => void;
  resetZoomToFit: () => void;
  panBy: (dx: number, dy: number) => void;
  resetViewport: () => void;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function frameLeft(
  s: Pick<CanvasViewportData, "frameWidthPx" | "stageWidthPx" | "panX">,
  zoom: number,
): number {
  return (s.stageWidthPx - s.frameWidthPx * zoom) / 2 + s.panX;
}

function clampZoomPanX(
  panX: number,
  s: Pick<CanvasViewportData, "frameWidthPx" | "stageWidthPx" | "fitInsets">,
  zoom: number,
): number {
  const scaledWidth = s.frameWidthPx * zoom;
  const maxPanX =
    scaledWidth <= s.stageWidthPx
      ? Math.max(
          Math.abs(computeSafeCenterPanX(s.fitInsets)),
          (s.stageWidthPx - scaledWidth) / 2,
        )
      : (scaledWidth - s.stageWidthPx) / 2 + STAGE_HORIZONTAL_GUTTER_PX;
  return clamp(panX, -maxPanX, maxPanX);
}

export function computeSafeCenterPanX(insets: SafeInsets): number {
  return Math.round((insets.left - insets.right) / 2);
}

export function computeFitZoom(
  frameWidthPx: number,
  stageWidthPx: number,
  fitInsets?: SafeInsets,
): number {
  if (stageWidthPx <= STAGE_HORIZONTAL_GUTTER_PX || frameWidthPx <= 0) return 1;
  const insetTotal = (fitInsets?.left ?? 0) + (fitInsets?.right ?? 0);
  const rawAvailable = stageWidthPx - insetTotal - STAGE_HORIZONTAL_GUTTER_PX;
  const available = insetTotal > 0 ? Math.max(160, rawAvailable) : rawAvailable;
  return clamp(Math.min(1, available / frameWidthPx), MIN_ZOOM, 1);
}

export function computeEffectiveZoom(
  state: Pick<
    CanvasViewportStoreState,
    "zoomMode" | "manualZoom" | "frameWidthPx" | "stageWidthPx"
  > & { readonly fitInsets?: SafeInsets },
): number {
  return state.zoomMode === "manual"
    ? clamp(state.manualZoom, MIN_ZOOM, MAX_ZOOM)
    : computeFitZoom(state.frameWidthPx, state.stageWidthPx, state.fitInsets);
}

export function minWidthForBreakpoint(bp: Breakpoint): number | null {
  return BREAKPOINT_MIN_WIDTH[bp];
}

export function breakpointForScrubbedWidth(
  widthPx: number,
  currentBp: Breakpoint,
): Breakpoint {
  if (widthPx < 640) return "default";
  if (widthPx < 768) return "sm";
  if (widthPx < 1024) return "md";
  if (widthPx < 1280) return "lg";
  return currentBp === "xl" ? "xl" : "default";
}

export function viewportFromState(
  state: Pick<CanvasViewportStoreState, "preset" | "frameWidthPx">,
): Viewport {
  if (state.preset !== "custom") return state.preset;
  if (state.frameWidthPx < 640) return "mobile";
  if (state.frameWidthPx < 1024) return "tablet";
  return "desktop";
}

const INITIAL_DATA: CanvasViewportData = {
  frameWidthPx: 1440,
  preset: "desktop",
  activeBreakpoint: "default",
  zoomMode: "fit",
  manualZoom: 1,
  stageWidthPx: 1200,
  stageHeightPx: 800,
  panX: 0,
  panY: 0,
  fitInsets: ZERO_INSETS,
  overlayInsets: ZERO_INSETS,
};

export const useCanvasViewportStore = create<CanvasViewportStoreState>((set) => ({
  ...INITIAL_DATA,

  setPreset: (preset) =>
    set((s) => ({
      preset,
      frameWidthPx: PRESET_WIDTHS[preset],
      activeBreakpoint: preset === "tablet" ? "md" : "default",
      fitInsets: s.overlayInsets,
      panX: computeSafeCenterPanX(s.overlayInsets),
      panY: 0,
    })),

  scrubFrameWidth: (widthPx) =>
    set((s) => {
      const clamped = Math.round(clamp(widthPx, MIN_FRAME_WIDTH_PX, MAX_FRAME_WIDTH_PX));
      return {
        preset: "custom",
        frameWidthPx: clamped,
        activeBreakpoint: breakpointForScrubbedWidth(clamped, s.activeBreakpoint),
      };
    }),

  setActiveBreakpoint: (bp) =>
    set((s) => {
      const minW = minWidthForBreakpoint(bp);
      const nextWidth = minW !== null && s.frameWidthPx < minW ? minW : s.frameWidthPx;
      const nextPreset = nextWidth === s.frameWidthPx ? s.preset : "custom";
      return {
        activeBreakpoint: bp,
        frameWidthPx: nextWidth,
        preset: nextPreset,
      };
    }),

  setStageBounds: (widthPx, heightPx) =>
    set((s) =>
      s.stageWidthPx === widthPx && s.stageHeightPx === heightPx
        ? s
        : { stageWidthPx: widthPx, stageHeightPx: heightPx },
    ),

  setOverlayInsets: (insets) =>
    set((s) =>
      s.overlayInsets.left === insets.left && s.overlayInsets.right === insets.right
        ? s
        : { overlayInsets: insets },
    ),

  zoomByWheel: (deltaY, anchor) =>
    set((s) => {
      const base = computeEffectiveZoom(s);
      const next = clamp(base * Math.exp(-deltaY * 0.0015), MIN_ZOOM, MAX_ZOOM);
      const zoom = Math.round(next * 1000) / 1000;
      if (zoom === base) return s;
      // The site frame is a viewport-height scrolling box anchored between the
      // top and bottom gutters, so vertical zooming must adjust iframe scrollTop
      // (handled in useCanvasWheelZoom) rather than pushing panY off-screen.
      if (!anchor) {
        return {
          zoomMode: "manual",
          manualZoom: zoom,
          panX: clampZoomPanX(s.panX, s, zoom),
          panY: 0,
        };
      }
      // frame.left = (stageW - frameW * zoom) / 2 + panX, so solving "the page
      // point under the anchor does not move horizontally" gives nextLeft below.
      const pageX = (anchor.x - frameLeft(s, base)) / base;
      const nextLeft = anchor.x - pageX * zoom;
      const nextPanX = nextLeft - (s.stageWidthPx - s.frameWidthPx * zoom) / 2;
      return {
        zoomMode: "manual",
        manualZoom: zoom,
        panX: clampZoomPanX(nextPanX, s, zoom),
        panY: 0,
      };
    }),

  setManualZoom: (zoom) =>
    set((s) => {
      const clamped = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
      return {
        zoomMode: "manual",
        manualZoom: clamped,
        panX: clampZoomPanX(s.panX, s, clamped),
        panY: 0,
      };
    }),

  stepZoom: (direction) =>
    set((s) => {
      const next = nextZoomStep(computeEffectiveZoom(s), direction);
      return {
        zoomMode: "manual",
        manualZoom: next,
        panX: clampZoomPanX(s.panX, s, next),
        panY: 0,
      };
    }),

  resetZoomToFit: () =>
    set((s) => ({
      zoomMode: "fit",
      fitInsets: s.overlayInsets,
      panX: computeSafeCenterPanX(s.overlayInsets),
      panY: 0,
    })),

  panBy: (dx, dy) =>
    set((s) => {
      const zoom = computeEffectiveZoom(s);
      const maxPanX = Math.max(240, Math.round(s.frameWidthPx * zoom * 0.75));
      const maxPanY = Math.max(240, Math.round(s.stageHeightPx * 0.75));
      return {
        panX: clamp(s.panX + dx, -maxPanX, maxPanX),
        panY: clamp(s.panY + dy, -maxPanY, maxPanY),
      };
    }),

  resetViewport: () => set(INITIAL_DATA),
}));
