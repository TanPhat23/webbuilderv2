import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { $$q, act, cleanup, React, render, win } from "./support/sidebar-dom-harness";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";

const { SpacingChrome } = await import(
  "../apps/editor/src/features/editor/components/resizehandler/SpacingChrome"
);

afterEach(async () => {
  await cleanup();
  document.body.innerHTML = "";
});

const element = {
  id: "box",
  type: "Frame",
  content: "",
  pageId: "p",
  styles: {},
  tailwindStyles: "",
  elements: [],
} as unknown as EditorElement;

function domRect(left: number, top: number, right: number, bottom: number): DOMRect {
  return {
    left, top, right, bottom, x: left, y: top, width: right - left, height: bottom - top,
    toJSON: () => ({}),
  };
}

/** A node with the given inline style, with children laid out at the given rects. */
function makeNode(style: string, childRects: readonly DOMRect[] = []): HTMLElement {
  const node = document.createElement("div");
  node.setAttribute("style", style);
  node.getBoundingClientRect = () => domRect(10, 20, 410, 220);
  for (const rect of childRects) {
    const child = document.createElement("div");
    child.getBoundingClientRect = () => rect;
    node.appendChild(child);
  }
  document.body.appendChild(node);
  return node;
}

const ROW = [domRect(20, 30, 70, 80), domRect(110, 40, 160, 120)];
const COLUMN = [domRect(30, 30, 90, 60), domRect(40, 100, 200, 130)];

interface Options {
  readonly node?: HTMLElement | null;
  readonly zoom?: number;
  readonly width?: number;
  readonly height?: number;
  readonly canEdit?: boolean;
  readonly showAllSpacing?: boolean;
  readonly session?: unknown;
}

async function mount(options: Options = {}) {
  const started: unknown[][] = [];
  const node =
    options.node === undefined ? makeNode("padding: 20px 0px 60px 4px; margin-top: 30px") : options.node;
  const view = await render(
    React.createElement(SpacingChrome, {
      rect: { left: 0, top: 0, width: options.width ?? 200, height: options.height ?? 100 },
      element,
      node,
      zoom: options.zoom ?? 1,
      session: (options.session ?? { kind: "idle" }) as never,
      canEdit: options.canEdit ?? true,
      showAllSpacing: options.showAllSpacing ?? false,
      onStartSpacing: (...args: unknown[]) => {
        started.push(args);
      },
    }),
  );
  const root = view.container;
  const handle = (id: string) => root.querySelector<HTMLElement>(`[data-spacing-handle="${id}"]`);
  const handleIds = () => $$q<HTMLElement>(root, "[data-spacing-handle]").map((h) => h.dataset.spacingHandle);
  const bar = (id: string) => handle(id)!.querySelector("span")!.className;
  /** Bands of one colour, described by position, strength and pill text. */
  const bands = (colour: string) =>
    $$q<HTMLElement>(root, "div.pointer-events-none.z-10")
      .filter((b) => b.className.includes(`bg-${colour}-500/`))
      .map((b) => `${b.className.split("/")[1]} ${b.getAttribute("style")} ${b.textContent}`.trim());
  const pointer = (type: "pointerover" | "pointerout", id: string) =>
    act(() => {
      handle(id)!.dispatchEvent(new win.MouseEvent(type, { bubbles: true, relatedTarget: null }));
    });
  return { root, node, started, handle, handleIds, bar, bands, pointer };
}

test("renders nothing without edit rights, without a node, or while moving or resizing", async () => {
  for (const options of [
    { canEdit: false },
    { node: null },
    { session: { kind: "moving", elementId: "box" } },
    { session: { kind: "resizing", elementId: "box" } },
  ]) {
    const view = await mount({ ...options, showAllSpacing: true });
    assert.equal(view.root.innerHTML, "", JSON.stringify(Object.keys(options)));
  }
});

test("at rest every padding side has a handle, margin only where there is margin, and no bands", async () => {
  const view = await mount();
  assert.deepEqual(view.handleIds(), [
    "padding-top", "padding-right", "padding-bottom", "padding-left", "margin-top",
  ]);
  assert.equal(view.root.querySelectorAll("div.z-10").length, 0);
  assert.equal(
    view.bar("padding-top"),
    "block h-[3px] w-4 rounded-full bg-emerald-500 transition-opacity opacity-35 hover:opacity-100",
  );
  assert.equal(
    view.bar("padding-left"),
    "block h-4 w-[3px] rounded-full bg-emerald-500 transition-opacity opacity-35 hover:opacity-100",
  );
  assert.equal(
    view.bar("margin-top"),
    "block h-[3px] w-4 rounded-full bg-amber-500 transition-opacity opacity-45 hover:opacity-100",
  );
});

test("showing all spacing draws scaled bands with true-pixel pills and every handle", async () => {
  const view = await mount({ showAllSpacing: true, zoom: 0.5 });
  assert.deepEqual(view.bands("emerald"), [
    "12 top: 0px; left: 0px; right: 0px; height: 10px; 20",
    "12 bottom: 0px; left: 0px; right: 0px; height: 30px; 60",
    "12 top: 0px; bottom: 0px; left: 0px; width: 2px;",
  ]);
  assert.deepEqual(view.bands("amber"), ["12 top: -15px; left: 0px; right: 0px; height: 15px; 30"]);
  assert.deepEqual(view.handleIds()!.slice(4), ["margin-top", "margin-right", "margin-bottom", "margin-left"]);
  assert.equal(view.bar("padding-top"), "block h-[3px] w-4 rounded-full bg-emerald-500 transition-opacity opacity-100");
  assert.equal(view.bar("margin-right"), "block h-4 w-[3px] rounded-full bg-amber-500 transition-opacity opacity-100");
});

test("each side places its band and handle, clamping the handle offset", async () => {
  const node = makeNode("padding: 4px 30px 100px 30px; margin: 4px 30px 100px 30px");
  const view = await mount({ node, showAllSpacing: true });
  const styles = view.handleIds().map((id) => `${id}: ${view.handle(id!)!.getAttribute("style")}`);
  assert.deepEqual(styles, [
    "padding-top: top: 8px; left: 50%; transform: translate(-50%, -50%); cursor: ns-resize;",
    "padding-right: right: 15px; top: 50%; transform: translate(50%, -50%); cursor: ew-resize;",
    "padding-bottom: bottom: 24px; left: 50%; transform: translate(-50%, 50%); cursor: ns-resize;",
    "padding-left: left: 15px; top: 50%; transform: translate(-50%, -50%); cursor: ew-resize;",
    "margin-top: top: -10px; left: 50%; transform: translate(-50%, -50%); cursor: ns-resize;",
    "margin-right: right: -15px; top: 50%; transform: translate(50%, -50%); cursor: ew-resize;",
    "margin-bottom: bottom: -26px; left: 50%; transform: translate(-50%, 50%); cursor: ns-resize;",
    "margin-left: left: -15px; top: 50%; transform: translate(-50%, -50%); cursor: ew-resize;",
  ]);
  assert.deepEqual(view.bands("amber"), [
    "12 top: -4px; left: 0px; right: 0px; height: 4px;",
    "12 top: 0px; bottom: 0px; right: -30px; width: 30px; 30",
    "12 bottom: -100px; left: 0px; right: 0px; height: 100px; 100",
    "12 top: 0px; bottom: 0px; left: -30px; width: 30px; 30",
  ]);
  assert.deepEqual(view.bands("emerald").map((b) => b.split(" ").slice(1, 3).join(" ")), [
    "top: 0px;", "top: 0px;", "bottom: 0px;", "top: 0px;",
  ]);
});

test("a pill appears from 14 pixels", async () => {
  const view = await mount({ node: makeNode("padding: 13px 14px 0px 0px"), showAllSpacing: true });
  assert.deepEqual(view.bands("emerald").map((b) => b.endsWith(";")), [true, false]);
});

test("boxes under 36 pixels lose the padding handles on the cramped axis", async () => {
  const flat = await mount({ height: 35 });
  assert.deepEqual(flat.handleIds(), ["padding-right", "padding-left", "margin-top"]);
  const thin = await mount({ width: 35 });
  assert.deepEqual(thin.handleIds(), ["padding-top", "padding-bottom", "margin-top"]);
  const exact = await mount({ width: 36, height: 36 });
  assert.equal(exact.handleIds().length, 5);
});

test("hovering a handle shows its kind of bands, lights its side and clears on leave", async () => {
  const view = await mount();
  await view.pointer("pointerover", "padding-right");
  assert.deepEqual(view.bands("emerald").map((b) => b.split(" ")[0]), ["12", "20", "12", "12"]);
  assert.deepEqual(view.bands("amber"), []);
  assert.ok(view.bar("padding-right").endsWith("transition-opacity opacity-100"));
  assert.ok(view.bar("padding-top").endsWith("opacity-35 hover:opacity-100"));

  await view.pointer("pointerout", "padding-right");
  assert.deepEqual(view.bands("emerald"), []);

  await view.pointer("pointerover", "margin-top");
  assert.deepEqual(view.bands("amber"), ["20 top: -30px; left: 0px; right: 0px; height: 30px; 30"]);
  assert.deepEqual(view.bands("emerald"), []);
});

test("a spacing session for this element shows its preview, active sides and label", async () => {
  const preview = {
    kind: "margin",
    activeSides: ["left", "right"],
    padding: { top: 0, right: 0, bottom: 0, left: 0 },
    margin: { top: 0, right: 16, bottom: 0, left: 0 },
    gap: 0,
    label: "margin 16px",
    styles: {},
  };
  const view = await mount({ session: { kind: "spacing", elementId: "box", handle: "margin-right", preview } });
  assert.deepEqual(view.bands("amber"), [
    "20 top: 0px; bottom: 0px; right: -16px; width: 16px; 16",
    "20 top: 0px; bottom: 0px; left: 0px; width: 0px;",
  ]);
  assert.deepEqual(view.bands("emerald"), []);
  assert.deepEqual(view.handleIds().slice(4), ["margin-right", "margin-left"]);
  assert.ok(view.bar("margin-left").endsWith("transition-opacity opacity-100"));
  assert.equal(view.root.querySelector("[data-spacing-hud]")!.textContent, "margin 16px");

  const other = await mount({ session: { kind: "spacing", elementId: "else", handle: "margin-right", preview } });
  assert.equal(other.root.querySelector("[data-spacing-hud]"), null);
  assert.deepEqual(other.bands("amber"), []);
  assert.deepEqual(other.handleIds().slice(4), ["margin-top"]);
});

test("a flex row gets a gap handle between its first two children", async () => {
  const node = makeNode("display: flex; flex-direction: row; column-gap: 40px", ROW);
  const view = await mount({ node, zoom: 0.5 });
  const handle = view.handle("gap")!;
  // Slot: x 60..100 and y 10..100 inside the node, halved by the zoom.
  assert.equal(handle.getAttribute("style"), "left: 40px; top: 27.5px; transform: translate(-50%, -50%); cursor: ew-resize;");
  assert.equal(view.bar("gap"), "block h-4 w-[3px] rounded-full bg-violet-500 transition-opacity opacity-45 hover:opacity-100");
  assert.deepEqual(view.bands("violet"), []);

  await view.pointer("pointerover", "gap");
  assert.deepEqual(view.bands("violet"), ["18 left: 30px; top: 5px; width: 20px; height: 45px; 40"]);
  assert.ok(view.bar("gap").endsWith("transition-opacity opacity-100"));
  await view.pointer("pointerout", "gap");
  assert.deepEqual(view.bands("violet"), []);
});

test("a flex column measures its gap vertically, with minimum slot sizes", async () => {
  const node = makeNode("display: flex; flex-direction: column", COLUMN);
  const view = await mount({ node, showAllSpacing: true });
  assert.equal(view.handle("gap")!.getAttribute("style"), "left: 105px; top: 60px; transform: translate(-50%, -50%); cursor: ns-resize;");
  assert.equal(view.bar("gap"), "block h-[3px] w-4 rounded-full bg-violet-500 transition-opacity opacity-100");
  // No gap value, so the band carries no pill.
  assert.deepEqual(view.bands("violet"), ["18 left: 20px; top: 40px; width: 170px; height: 40px;"]);

  const tight = makeNode("display: flex; flex-direction: row; column-gap: 1px", [domRect(10, 20, 20, 30), domRect(21, 20, 30, 30)]);
  const slot = await mount({ node: tight, showAllSpacing: true });
  assert.ok(slot.bands("violet")[0]!.includes("width: 8px; height: 16px;"), slot.bands("violet")[0]);
});

test("there is no gap control without flex or grid, or with fewer than two children", async () => {
  const block = await mount({ node: makeNode("display: block", ROW), showAllSpacing: true });
  assert.equal(block.handle("gap"), null);
  const single = await mount({ node: makeNode("display: flex", ROW.slice(0, 1)), showAllSpacing: true });
  assert.equal(single.handle("gap"), null);
});

test("pressing a handle starts a spacing gesture for that element and node", async () => {
  const node = makeNode("display: flex; margin-left: 8px", ROW);
  const view = await mount({ node });
  for (const id of ["padding-bottom", "margin-left", "gap"]) {
    await act(() => {
      view.handle(id)!.dispatchEvent(new win.MouseEvent("pointerdown", { bubbles: true }));
    });
  }
  assert.deepEqual(
    view.started.map(([el, target, id]) => [el === element, target === node, id]),
    [[true, true, "padding-bottom"], [true, true, "margin-left"], [true, true, "gap"]],
  );
});
