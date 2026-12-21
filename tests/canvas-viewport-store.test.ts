import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { redirectModules } from "./support/test-stub-modules";
import {
  act,
  byLabel,
  byText,
  cleanup,
  click,
  flush,
  React,
  render,
} from "./support/sidebar-dom-harness";
import type { FrameElement } from "@webbuilder/site-runtime/types/elements/elements";

redirectModules({
  "@/features/auth/context/AuthContext": "./test-auth-stub.ts",
  "@tanstack/react-router": "./editor-router-stub.ts",
});

const {
  breakpointForScrubbedWidth,
  computeEffectiveZoom,
  computeFitZoom,
  minWidthForBreakpoint,
  nextZoomStep,
  useCanvasViewportStore,
  viewportFromState,
} = await import("../apps/editor/src/features/editor/store/canvas-viewport-store");
const { computeFrameLayout } = await import(
  "../apps/editor/src/features/editor/components/canvas/SiteFrame"
);
const { EditorContext } = await import("../apps/editor/src/features/editor/context/EditorContext");
const { useEditor } = await import("../apps/editor/src/features/editor/hooks/useEditor");
const { useElementStore } = await import("../apps/editor/src/features/editor/store/element-store");
const { useSelectionStore } = await import("../apps/editor/src/features/editor/store/selection-store");
const { editorValue, withEditor } = await import("./support/sidebar-fixtures");
const { I18nProvider } = await import("../apps/editor/src/features/i18n");
const { default: ViewportControls } = await import(
  "../apps/editor/src/features/editor/components/editor/header/ViewportControls"
);
const { default: Inspector } = await import(
  "../apps/editor/src/features/editor/components/sidebar/Inspector"
);

const h = React.createElement;

function makeFrame(id: string): FrameElement {
  return {
    id,
    type: "Frame",
    content: "",
    pageId: "page-1",
    styles: {},
    tailwindStyles: "",
    elements: [],
  };
}

beforeEach(async () => {
  await cleanup();
  useCanvasViewportStore.getState().resetViewport();
  useElementStore.getState().setElements([], true);
  useSelectionStore.getState().setSelectedElement(undefined);
});

after(cleanup);

test("defaults to 1440px desktop preset with Base (default) activeBreakpoint and fit zoom", () => {
  const s = useCanvasViewportStore.getState();
  assert.equal(s.frameWidthPx, 1440);
  assert.equal(s.preset, "desktop");
  assert.equal(s.activeBreakpoint, "default");
  assert.equal(s.zoomMode, "fit");

  useCanvasViewportStore.getState().setStageBounds(864, 700);
  const zoom = computeEffectiveZoom(useCanvasViewportStore.getState());
  assert.ok(Math.abs(zoom - (864 - 64) / 1440) < 0.0001);
  assert.equal(computeFitZoom(375, 864), 1);
});

test("synchronizes presets, scrubbed widths, and explicit breakpoint pills", () => {
  const store = useCanvasViewportStore.getState();

  store.setPreset("tablet");
  assert.equal(useCanvasViewportStore.getState().frameWidthPx, 768);
  assert.equal(useCanvasViewportStore.getState().activeBreakpoint, "md");

  store.setPreset("mobile");
  assert.equal(useCanvasViewportStore.getState().frameWidthPx, 375);
  assert.equal(useCanvasViewportStore.getState().activeBreakpoint, "default");

  // Selecting LG while at 375px widens frameWidthPx to 1024px so media query applies live
  store.setActiveBreakpoint("lg");
  assert.equal(useCanvasViewportStore.getState().activeBreakpoint, "lg");
  assert.equal(useCanvasViewportStore.getState().frameWidthPx, 1024);

  // Scrubbing width across thresholds updates activeBreakpoint and clamps bounds
  store.scrubFrameWidth(680);
  assert.equal(useCanvasViewportStore.getState().preset, "custom");
  assert.equal(useCanvasViewportStore.getState().activeBreakpoint, "sm");

  store.scrubFrameWidth(120);
  assert.equal(useCanvasViewportStore.getState().frameWidthPx, 320);
  assert.equal(useCanvasViewportStore.getState().activeBreakpoint, "default");
});

test("supports manual zoom clamping, pan clamping, and resetZoomToFit", () => {
  const store = useCanvasViewportStore.getState();
  store.setStageBounds(1000, 800);
  store.setManualZoom(5);
  assert.equal(useCanvasViewportStore.getState().zoomMode, "manual");
  assert.equal(useCanvasViewportStore.getState().manualZoom, 2);

  store.panBy(200, -150);
  assert.notEqual(useCanvasViewportStore.getState().panX, 0);

  store.resetZoomToFit();
  assert.equal(useCanvasViewportStore.getState().zoomMode, "fit");
  assert.equal(useCanvasViewportStore.getState().panX, 0);
  assert.equal(useCanvasViewportStore.getState().panY, 0);
});

test("camera math helpers cover edge cases and viewport mapping", () => {
  assert.equal(computeFitZoom(1440, 64), 1);
  assert.equal(computeFitZoom(0, 1000), 1);
  assert.equal(computeFitZoom(2560, 120), 0.25);

  assert.equal(minWidthForBreakpoint("default"), null);
  assert.equal(minWidthForBreakpoint("sm"), 640);
  assert.equal(minWidthForBreakpoint("md"), 768);
  assert.equal(minWidthForBreakpoint("lg"), 1024);
  assert.equal(minWidthForBreakpoint("xl"), 1280);

  assert.equal(breakpointForScrubbedWidth(1300, "default"), "default");
  assert.equal(breakpointForScrubbedWidth(1300, "xl"), "xl");
  assert.equal(breakpointForScrubbedWidth(900, "default"), "md");
  assert.equal(breakpointForScrubbedWidth(1100, "default"), "lg");

  assert.equal(viewportFromState({ preset: "mobile", frameWidthPx: 1440 }), "mobile");
  assert.equal(viewportFromState({ preset: "custom", frameWidthPx: 500 }), "mobile");
  assert.equal(viewportFromState({ preset: "custom", frameWidthPx: 800 }), "tablet");
  assert.equal(viewportFromState({ preset: "custom", frameWidthPx: 1200 }), "desktop");
});

test("ViewportControls and Inspector synchronize breakpoints, presets, and zoom reset", async () => {
  const frame = makeFrame("frame-sync-1");
  useElementStore.getState().setElements([frame], true);
  useSelectionStore.getState().setSelectedElement(frame);
  useCanvasViewportStore.getState().setStageBounds(864, 700);

  const legacyCalls: string[] = [];
  const r = await render(
    h(
      I18nProvider,
      null,
      withEditor(
        editorValue(),
        h(
          "div",
          null,
          h(ViewportControls, { setCurrentView: (v) => legacyCalls.push(v) }),
          h(Inspector),
        ),
        EditorContext,
      ),
    ),
  );
  await flush(10);

  // Initial state: 1440px, Base, 56% fit zoom ((864 - 64) / 1440 = 0.5555...)
  const widthBadge = byLabel(r.container, "Active viewport width: 1440px");
  assert.match(widthBadge.textContent ?? "", /1440px/);
  assert.match(widthBadge.textContent ?? "", /Base/);

  const zoomPill = byLabel(r.container, "Reset zoom to fit");
  assert.equal(zoomPill.textContent?.trim(), "56%");

  // Manual zoom updates zoom pill; clicking zoom pill resets to fit
  await act(() => {
    useCanvasViewportStore.getState().setManualZoom(1.5);
    useCanvasViewportStore.getState().panBy(80, 40);
  });
  assert.equal(zoomPill.textContent?.trim(), "150%");

  await click(zoomPill);
  assert.equal(useCanvasViewportStore.getState().zoomMode, "fit");
  assert.equal(useCanvasViewportStore.getState().panX, 0);
  assert.equal(zoomPill.textContent?.trim(), "56%");

  // Clicking Mobile preset updates store, legacy callback, width badge, and Inspector BreakpointButtons
  await click(byLabel(r.container, "Mobile"));
  assert.deepEqual(legacyCalls, ["mobile"]);
  assert.equal(useCanvasViewportStore.getState().frameWidthPx, 375);
  assert.equal(useCanvasViewportStore.getState().activeBreakpoint, "default");
  assert.equal(byText(r.container, "Base", '[role="radio"]').getAttribute("aria-checked"), "true");

  // Clicking LG in Inspector widens frameWidthPx to 1024px and updates ViewportControls badge
  await click(byText(r.container, "LG", '[role="radio"]'));
  assert.equal(useCanvasViewportStore.getState().activeBreakpoint, "lg");
  assert.equal(useCanvasViewportStore.getState().frameWidthPx, 1024);
  const updatedBadge = byLabel(r.container, "Active viewport width: 1024px");
  assert.match(updatedBadge.textContent ?? "", /1024px/);
  assert.match(updatedBadge.textContent ?? "", /LG/);

  // Clicking Tablet preset updates Inspector BreakpointButtons to MD
  await click(byLabel(r.container, "Tablet"));
  assert.equal(byText(r.container, "MD", '[role="radio"]').getAttribute("aria-checked"), "true");
});

test("useEditor currentView and setCurrentView stay synchronized with useCanvasViewportStore", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => Response.json([])) as typeof fetch;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  let editorResult: ReturnType<typeof useEditor> | undefined;

  function Probe(): null {
    editorResult = useEditor("proj-1", "page-1");
    return null;
  }

  try {
    await render(h(QueryClientProvider, { client }, h(Probe)));
    assert.equal(editorResult?.currentView, "desktop");

    await act(() => {
      editorResult?.setCurrentView("tablet");
    });
    assert.equal(useCanvasViewportStore.getState().preset, "tablet");
    assert.equal(useCanvasViewportStore.getState().frameWidthPx, 768);
    assert.equal(editorResult?.currentView, "tablet");

    await act(() => {
      editorResult?.setCurrentView((prev) => (prev === "tablet" ? "mobile" : "desktop"));
    });
    assert.equal(useCanvasViewportStore.getState().preset, "mobile");
    assert.equal(useCanvasViewportStore.getState().frameWidthPx, 375);
    assert.equal(editorResult?.currentView, "mobile");
  } finally {
    await cleanup();
    client.clear();
    globalThis.fetch = realFetch;
  }
});

function frameLayoutNow(): ReturnType<typeof computeFrameLayout> {
  return computeFrameLayout(useCanvasViewportStore.getState());
}

test("zoomByWheel zooms in on negative deltaY, out on positive, and switches to manual mode", () => {
  const store = useCanvasViewportStore.getState();
  store.setStageBounds(1200, 800);
  store.setPreset("mobile");
  store.setManualZoom(1);

  useCanvasViewportStore.getState().zoomByWheel(-100, { x: 600, y: 400 });
  const zoomedIn = useCanvasViewportStore.getState();
  assert.equal(zoomedIn.zoomMode, "manual");
  assert.ok(zoomedIn.manualZoom > 1, "wheel up zooms in");

  useCanvasViewportStore.getState().setManualZoom(1);
  useCanvasViewportStore.getState().zoomByWheel(100, { x: 600, y: 400 });
  assert.ok(useCanvasViewportStore.getState().manualZoom < 1, "wheel down zooms out");
});

test("zoomByWheel clamps to the zoom range and leaves pan alone once clamped", () => {
  const store = useCanvasViewportStore.getState();
  store.setStageBounds(1200, 800);
  store.setPreset("mobile");

  store.setManualZoom(1.9);
  useCanvasViewportStore.getState().zoomByWheel(-100000, { x: 100, y: 100 });
  assert.equal(useCanvasViewportStore.getState().manualZoom, 2);
  const atMax = useCanvasViewportStore.getState();
  useCanvasViewportStore.getState().zoomByWheel(-100, { x: 300, y: 300 });
  assert.equal(useCanvasViewportStore.getState().manualZoom, 2);
  assert.equal(useCanvasViewportStore.getState().panX, atMax.panX);
  assert.equal(useCanvasViewportStore.getState().panY, atMax.panY);

  useCanvasViewportStore.getState().zoomByWheel(100000, { x: 100, y: 100 });
  assert.equal(useCanvasViewportStore.getState().manualZoom, 0.25);
});

test("zoomByWheel keeps panY at zero, preserves horizontal anchor in bounds, and clamps extreme pan", () => {
  const store = useCanvasViewportStore.getState();
  store.setStageBounds(1200, 800);
  store.setPreset("desktop");
  store.setManualZoom(1.2);
  store.panBy(20, -20);

  for (const anchor of [
    { x: 500, y: 200 },
    { x: 700, y: 650 },
    { x: 600, y: 40 },
  ]) {
    for (const deltaY of [-240, 120, -60]) {
      const before = frameLayoutNow();
      const pageX = (anchor.x - before.left) / before.zoom;

      useCanvasViewportStore.getState().zoomByWheel(deltaY, anchor);

      const after = frameLayoutNow();
      const state = useCanvasViewportStore.getState();
      assert.notEqual(after.zoom, before.zoom, "zoom changed");
      assert.equal(state.panY, 0, "zoom keeps vertical viewport anchored to gutters");
      assert.ok(Math.abs(after.left + pageX * after.zoom - anchor.x) < 1e-6, "x anchor is stable");
    }
  }

  // Repeatedly zooming to 200% near the bottom-right corner never hides the frame off-screen.
  useCanvasViewportStore.getState().setManualZoom(0.8);
  for (let i = 0; i < 12; i += 1) {
    useCanvasViewportStore.getState().zoomByWheel(-200, { x: 1180, y: 780 });
  }
  const zoomed = frameLayoutNow();
  assert.equal(zoomed.zoom, 2);
  assert.equal(useCanvasViewportStore.getState().panY, 0);
  assert.ok(zoomed.left <= 1200 - 64, "frame stays reachable on the right");
  assert.ok(zoomed.left + zoomed.scaledWidth >= 64, "frame stays reachable on the left");

  // Zooming out keeps a smaller frame completely within the stage horizontally.
  for (let i = 0; i < 15; i += 1) {
    useCanvasViewportStore.getState().zoomByWheel(200, { x: 50, y: 780 });
  }
  const zoomedOut = frameLayoutNow();
  assert.equal(zoomedOut.zoom, 0.25);
  assert.equal(useCanvasViewportStore.getState().panY, 0);
  assert.ok(zoomedOut.left >= -1e-6, "zoomed-out frame stays inside left edge");
  assert.ok(zoomedOut.left + zoomedOut.scaledWidth <= 1200 + 1e-6, "zoomed-out frame stays inside right edge");
});

test("zoomByWheel anchored at the frame centre column keeps both pan axes at zero", () => {
  const store = useCanvasViewportStore.getState();
  store.setStageBounds(1000, 800);
  store.setPreset("tablet");
  store.setManualZoom(1);
  useCanvasViewportStore.getState().zoomByWheel(-200, { x: 500, y: 300 });
  assert.equal(useCanvasViewportStore.getState().panX, 0);
  assert.equal(useCanvasViewportStore.getState().panY, 0);
});

test("overlayInsets never jump zoom/pan on toggle and only apply on explicit Fit", () => {
  const store = useCanvasViewportStore.getState();
  store.resetViewport();
  store.setStageBounds(1440, 900);

  const initialZoom = computeEffectiveZoom(useCanvasViewportStore.getState());
  const initialPanX = useCanvasViewportStore.getState().panX;

  // Opening floating panels updates overlayInsets without changing fitInsets, zoom, or panX.
  store.setOverlayInsets({ left: 252, right: 292 });
  assert.equal(computeEffectiveZoom(useCanvasViewportStore.getState()), initialZoom);
  assert.equal(useCanvasViewportStore.getState().panX, initialPanX);
  assert.deepEqual(useCanvasViewportStore.getState().fitInsets, { left: 0, right: 0 });

  // Explicit Fit locks fitInsets and centers the frame inside the visible gap.
  store.resetZoomToFit();
  const fitted = useCanvasViewportStore.getState();
  assert.deepEqual(fitted.fitInsets, { left: 252, right: 292 });
  assert.equal(fitted.panX, -20);
  const fittedZoom = computeEffectiveZoom(fitted);
  assert.ok(fittedZoom < initialZoom, "safe-area fit zooms out to clear floating panels");

  // Collapsing overlays afterward keeps the frame completely stationary.
  store.setOverlayInsets({ left: 0, right: 0 });
  assert.equal(computeEffectiveZoom(useCanvasViewportStore.getState()), fittedZoom);
  assert.equal(useCanvasViewportStore.getState().panX, -20);
});

test("nextZoomStep and stepZoom cycle cleanly across presets and clamp pan", () => {
  assert.equal(nextZoomStep(0.25, "in"), 0.5);
  assert.equal(nextZoomStep(0.87, "in"), 1);
  assert.equal(nextZoomStep(1, "in"), 1.25);
  assert.equal(nextZoomStep(2, "in"), 2);
  assert.equal(nextZoomStep(2, "out"), 1.5);
  assert.equal(nextZoomStep(1, "out"), 0.75);
  assert.equal(nextZoomStep(0.5, "out"), 0.25);

  const store = useCanvasViewportStore.getState();
  store.resetViewport();
  store.setStageBounds(1200, 800);
  store.panBy(200, -100);
  store.stepZoom("in");
  assert.equal(useCanvasViewportStore.getState().zoomMode, "manual");
  assert.equal(useCanvasViewportStore.getState().manualZoom, 1);
  assert.equal(useCanvasViewportStore.getState().panY, 0);

  store.setManualZoom(1);
  assert.equal(useCanvasViewportStore.getState().manualZoom, 1);
  assert.equal(useCanvasViewportStore.getState().panY, 0);
});
