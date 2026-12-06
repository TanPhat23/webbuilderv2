import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { figmaToTemplate } from "../apps/editor/src/features/editor/lib/figma/figmaToTemplate";
import type { FigmaNode } from "../apps/editor/src/features/editor/lib/figma/figmaTypes";
import type { ElementTemplate } from "@webbuilder/site-runtime/types/global.type";

const icons = JSON.parse(readFileSync(new URL("./fixtures/figma/icons.json", import.meta.url), "utf8")) as FigmaNode;
const kids = (t: ElementTemplate) => ("elements" in t ? t.elements ?? [] : []);
const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

test("icons fixture: vectors and image fills become Images, hidden nodes are dropped", () => {
  const assets = {
    "vector:2:1": "https://cdn.test/star.png",
    "vector:2:3": "https://cdn.test/badge.png",
    "vector:2:7": "https://cdn.test/dot.png",
    "image:abc123": "https://cdn.test/hero.png",
  };
  const { template, warnings } = figmaToTemplate(icons, assets);
  assert.equal(template.type, "Section");
  assert.equal(template.name, "Card");
  const children = kids(template);
  assert.deepEqual(children.map((c) => [c.type, c.name]), [
    ["Image", "Icon / star"], ["Image", "Badge"], ["Image", "Hero"], ["Frame", "Row"], ["Frame", "Empty"],
  ]);
  assert.equal(children[0].src, "https://cdn.test/star.png");
  assert.equal(children[2].src, "https://cdn.test/hero.png");
  assert.deepEqual(kids(children[3]).map((c) => c.src), ["https://cdn.test/dot.png"]);
  assert.deepEqual(kids(children[4]), []);
  assert.equal(template.styles?.default?.display, "flex");
  assert.equal(template.styles?.default?.backgroundColor, "#ffffff");
  assert.equal(warnings.missingAssets, 0);
});

test("missing vector assets become placeholders and are counted", () => {
  const { template, warnings } = figmaToTemplate(icons, {});
  const star = kids(template)[0];
  assert.equal(star.type, "Frame");
  assert.equal(star.styles?.default?.backgroundColor, "#e5e7eb");
  assert.equal(warnings.missingAssets, 4);
});

test("assets with non-http(s) URLs are treated as missing", () => {
  const { template, warnings } = figmaToTemplate(icons, {
    "vector:2:1": "javascript:alert(1)",
    "vector:2:3": "data:image/png;base64,AAAA",
    "vector:2:7": "https://cdn.test/dot.png",
    "image:abc123": "https://cdn.test/hero.png",
  });
  const children = kids(template);
  assert.deepEqual(children.map((c) => c.type), ["Frame", "Frame", "Image", "Frame", "Frame"]);
  assert.equal(warnings.missingAssets, 2);
});

test("text, unsupported nodes and fonts", () => {
  const card: FigmaNode = {
    id: "1:1", name: "Card", type: "FRAME", layoutMode: "VERTICAL", absoluteBoundingBox: box(0, 0, 320, 200),
    children: [
      { id: "2:1", name: "Title", type: "TEXT", characters: "Hello", textAutoResize: "HEIGHT", layoutSizingHorizontal: "FILL", layoutSizingVertical: "HUG", style: { fontFamily: "Inter", fontSize: 32 }, absoluteBoundingBox: box(0, 0, 320, 40) },
      { id: "2:2", name: "Body", type: "TEXT", characters: "World", style: { fontFamily: "Roboto", fontSize: 16 }, absoluteBoundingBox: box(0, 40, 320, 20), rotation: 0.3 },
      { id: "2:3", name: "Note", type: "STICKY", absoluteBoundingBox: box(0, 60, 10, 10) },
      { id: "2:4", name: "Divider", type: "LINE", strokes: [{ type: "SOLID", color: { r: 0, g: 0, b: 0, a: 1 } }], strokeWeight: 1, absoluteBoundingBox: box(0, 80, 320, 0) },
    ],
  };
  const { template, warnings, fonts } = figmaToTemplate(card, {});
  const [title, body, divider] = kids(template);
  assert.equal(title.type, "Heading");
  assert.equal(title.styles?.default?.alignSelf, "stretch", "FILL width in a column stretches on the cross axis");
  assert.equal(title.styles?.default?.fontFamily, "Inter");
  assert.equal(body.type, "Text");
  assert.equal(body.styles?.default?.height, undefined, "auto-height text keeps no fixed height");
  assert.equal(divider.type, "Separator");
  assert.equal(divider.styles?.default?.borderTop, "1px solid #000000");
  assert.deepEqual(fonts, ["Inter", "Roboto"]);
  assert.equal(warnings.skippedNodes, 1);
  assert.equal(warnings.rotatedNodes, 1);
});

test("a child frame absolutely placed in a non-auto-layout parent keeps position: absolute", () => {
  const root: FigmaNode = {
    id: "1:1", name: "Page", type: "FRAME", layoutMode: "NONE", absoluteBoundingBox: box(0, 0, 400, 300),
    children: [
      {
        id: "2:1", name: "Panel", type: "FRAME", layoutMode: "VERTICAL", absoluteBoundingBox: box(20, 30, 200, 100),
        children: [
          { id: "3:1", name: "Label", type: "TEXT", characters: "Hi", style: { fontFamily: "Inter", fontSize: 14 }, absoluteBoundingBox: box(20, 30, 200, 20) },
        ],
      },
    ],
  };
  const { template } = figmaToTemplate(root, {});
  const [panel] = kids(template);
  assert.equal(panel.type, "Frame");
  assert.equal(panel.styles?.default?.position, "absolute");
  assert.equal(panel.styles?.default?.left, "20px");
  assert.equal(panel.styles?.default?.top, "30px");
  assert.equal(panel.styles?.default?.display, "flex", "its own auto-layout container styles are kept");
  assert.equal(kids(panel).length, 1);
});
