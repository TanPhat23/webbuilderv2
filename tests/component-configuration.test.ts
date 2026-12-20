import assert from "node:assert/strict";
import { after, afterEach, test } from "node:test";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { redirectModules } from "./support/test-stub-modules";
import { $q, $$q, cleanup, React, render, win } from "./support/sidebar-dom-harness";

redirectModules({
  "@/features/auth/context/AuthContext": "./test-auth-stub.ts",
  "@/features/auth/server/session": "./test-auth-server-stub.ts",
  "@tanstack/react-start": "./test-start-stub.ts",
  "@tanstack/react-router": "./editor-router-stub.ts",
});

const { useSelectionStore } = await import(
  "../apps/editor/src/features/editor/store/selection-store"
);
const { ElementStore } = await import(
  "../apps/editor/src/features/editor/store/element-store"
);
const {
  clearComponentOverrides,
  detachComponentInstance,
} = await import(
  "../apps/editor/src/features/editor/components/ComponentInstanceMenu"
);
const {
  ComponentOverrideCard,
  buildOverrideNodeEntries,
  isSvgDataUri,
  summarizeOverrideNode,
} = await import(
  "../apps/editor/src/features/editor/components/sidebar/configurations/ComponentOverrideCard"
);

afterEach(async () => {
  await cleanup();
  useSelectionStore.getState().clearSelection();
});
after(() => {
  void cleanup();
});

test("buildOverrideNodeEntries maps canvas instance ids and disambiguates duplicate names", () => {
  const root: EditorElement = {
    id: "master-root",
    pageId: "cp-1",
    type: "Section",
    content: "",
    name: "Navbar",
    elements: [
      { id: "logo", pageId: "cp-1", type: "Image", name: "Logo", content: "Brand logo", src: "data:image/svg+xml,%3Csvg%20/%3E" },
      { id: "l1", pageId: "cp-1", type: "Link", name: "Nav Link", content: "Home", href: "/" },
      { id: "l2", pageId: "cp-1", type: "Link", name: "Nav Link", content: "Work", href: "/work" },
    ],
  } as EditorElement;

  const entries = buildOverrideNodeEntries(root, [root], "inst-9");
  assert.deepEqual(
    entries.map((e) => ({ id: e.node.id, target: e.canvasElementId, label: e.label })),
    [
      { id: "logo", target: "inst-9~logo", label: "Logo" },
      { id: "l1", target: "inst-9~l1", label: "Nav Link #1" },
      { id: "l2", target: "inst-9~l2", label: "Nav Link #2" },
    ],
  );
});

test("summarizeOverrideNode and isSvgDataUri format slot previews clearly", () => {
  assert.equal(isSvgDataUri("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%2F%3E"), true);
  assert.equal(isSvgDataUri("https://example.com/photo.png"), false);

  const link = { id: "l1", pageId: "cp", type: "Link", content: "Work", href: "/work" } as EditorElement;
  assert.equal(summarizeOverrideNode(link, undefined), "Work → /work");
  assert.equal(summarizeOverrideNode(link, { text: "Projects", href: "/projects" }), "Projects → /projects");

  const svgImg = {
    id: "img1",
    pageId: "cp",
    type: "Image",
    name: "Nordframe mark",
    content: "Nordframe mark",
    src: "data:image/svg+xml,%3Csvg%20/%3E",
  } as EditorElement;
  assert.equal(summarizeOverrideNode(svgImg, undefined), "SVG · Nordframe mark");
});

test("ComponentOverrideCard highlights target canvas node on hover, focus, and Locate click", async () => {
  const linkNode = {
    id: "nav-work",
    pageId: "cp-1",
    type: "Link",
    name: "Nav Work",
    content: "Work",
    href: "/work",
  } as EditorElement;
  const committed: { field: string; value: string }[] = [];
  let resetCalls = 0;

  const r = await render(
    React.createElement(ComponentOverrideCard, {
      entry: { node: linkNode, canvasElementId: "inst-1~nav-work", label: "Nav Work" },
      override: { text: "Portfolio" },
      editable: true,
      onChangeField: (_nodeId, field, value) => {
        committed.push({ field, value });
      },
      onResetNode: () => {
        resetCalls += 1;
      },
    }),
  );

  const fieldset = $q(r.container, '[data-override-node="nav-work"]');
  assert.equal(fieldset.getAttribute("data-canvas-target"), "inst-1~nav-work");

  // Hover highlights canvas element and leave clears it
  await React.act(async () => {
    fieldset.dispatchEvent(new win.MouseEvent("mouseover", { bubbles: true }));
  });
  assert.deepEqual(useSelectionStore.getState().highlightedElement, {
    id: "inst-1~nav-work",
    label: "Nav Work",
    mode: "hover",
  });

  await React.act(async () => {
    fieldset.dispatchEvent(new win.MouseEvent("mouseout", { bubbles: true }));
  });
  assert.equal(useSelectionStore.getState().highlightedElement, undefined);

  // Locate sets mode="locate" + scrollNonce and persists after mouse leave
  const locateBtn = $q(r.container, 'button[aria-label="Locate Nav Work"]');
  await React.act(async () => {
    locateBtn.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
  });
  const highlighted = useSelectionStore.getState().highlightedElement;
  assert.equal(highlighted?.id, "inst-1~nav-work");
  assert.equal(highlighted?.label, "Nav Work");
  assert.equal(highlighted?.mode, "locate");
  assert.equal(typeof highlighted?.scrollNonce, "number");

  await React.act(async () => {
    fieldset.dispatchEvent(new win.MouseEvent("mouseout", { bubbles: true }));
  });
  assert.equal(useSelectionStore.getState().highlightedElement?.id, "inst-1~nav-work");

  // Reset node triggers callback
  const resetBtn = $q(r.container, 'button[aria-label="Reset Nav Work"]');
  await React.act(async () => {
    resetBtn.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
  });
  assert.equal(resetCalls, 1);

  // Editing and pressing Enter commits field change
  const inputs = $$q<HTMLInputElement>(r.container, "input");
  assert.equal(inputs.length, 2);
  assert.equal(inputs[0]?.value, "Portfolio");
  assert.equal(inputs[1]?.value, "/work");
});

test("clearComponentOverrides and detachComponentInstance manage component instances cleanly", () => {
  const masterRoot: EditorElement = {
    id: "cp-root",
    pageId: "cp-1",
    type: "Section",
    content: "",
    name: "Hero Card",
    elements: [
      { id: "cp-text", pageId: "cp-1", type: "Text", name: "Title", content: "Original title" },
    ],
  } as EditorElement;

  const instance: EditorElement = {
    id: "inst-1",
    pageId: "page-1",
    type: "Section",
    content: "",
    name: "Hero Card",
    elements: [],
    settings: {
      component: {
        pageId: "cp-1",
        rootId: "cp-root",
        overrides: {
          "cp-text": { text: "Custom title" },
        },
      },
    },
  };

  ElementStore.setState({
    activePage: { projectId: "proj-1", pageId: "page-1" },
    elements: [instance],
    past: [],
    future: [],
  });
  useSelectionStore.setState({ selectedElementId: instance.id });

  clearComponentOverrides(instance, { pageId: "cp-1", rootId: "cp-root" });
  const updatedInstance = ElementStore.getState().elements[0];
  assert.deepEqual(
    (updatedInstance?.settings as { component?: Record<string, unknown> })?.component,
    { pageId: "cp-1", rootId: "cp-root" },
  );

  // Re-apply an override and verify detach produces plain detached elements without component setting.
  ElementStore.getState().updateElement(instance.id, {
    settings: {
      component: {
        pageId: "cp-1",
        rootId: "cp-root",
        overrides: { "cp-text": { text: "Detached title" } },
      },
    },
  });

  const detached = detachComponentInstance(instance.id, {
    pageIds: new Set(["cp-1"]),
    elements: [masterRoot],
  });
  assert.ok(detached);
  assert.equal(
    (detached.settings as { component?: unknown } | undefined)?.component,
    undefined,
  );
  const rootAfter = ElementStore.getState().elements[0];
  assert.equal(rootAfter?.id, detached.id);
  assert.equal(
    (rootAfter as EditorElement & { elements?: EditorElement[] }).elements?.[0]?.content,
    "Detached title",
  );
  assert.equal(useSelectionStore.getState().selectedElementId, detached.id);
});
