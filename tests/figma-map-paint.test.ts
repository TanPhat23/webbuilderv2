import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assetUrl, backgroundStyles, borderStyles, cssColor, effectStyles, linearAngle, radiusStyles, type PaintWarnings,
} from "../apps/editor/src/features/editor/lib/figma/mapPaint";
import type { FigmaNode } from "../apps/editor/src/features/editor/lib/figma/figmaTypes";

const black = { r: 0, g: 0, b: 0, a: 1 };
const node = (extra: Partial<FigmaNode>): FigmaNode => ({ id: "1", name: "n", type: "RECTANGLE", ...extra });
const warnings = (): PaintWarnings => ({ approximatedGradients: 0, missingAssets: 0 });

test("cssColor uses hex when opaque and rgba otherwise", () => {
  assert.equal(cssColor({ r: 1, g: 0, b: 0, a: 1 }), "#ff0000");
  assert.equal(cssColor(black, 0.5), "rgba(0, 0, 0, 0.5)");
});

test("linearAngle converts Figma handles to CSS angles", () => {
  assert.equal(linearAngle({ type: "GRADIENT_LINEAR", gradientHandlePositions: [{ x: 0.5, y: 0 }, { x: 0.5, y: 1 }] }), 180);
  assert.equal(linearAngle({ type: "GRADIENT_LINEAR", gradientHandlePositions: [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }] }), 90);
});

test("backgroundStyles: solid bottom layer becomes background-color, images become layers", () => {
  const w = warnings();
  assert.deepEqual(backgroundStyles([{ type: "SOLID", color: { r: 1, g: 1, b: 1, a: 1 } }], {}, w), { backgroundColor: "#ffffff" });
  const styles = backgroundStyles(
    [{ type: "SOLID", color: black }, { type: "IMAGE", imageRef: "r1", scaleMode: "FIT" }],
    { "image:r1": "https://cdn.test/a.png" },
    w,
  );
  assert.equal(styles.backgroundColor, "#000000");
  assert.equal(styles.backgroundImage, 'url("https://cdn.test/a.png")');
  assert.equal(styles.backgroundSize, "contain");
  assert.equal(styles.backgroundRepeat, "no-repeat");
});

test("backgroundStyles counts missing assets and approximated gradients, ignores hidden fills", () => {
  const w = warnings();
  backgroundStyles([{ type: "IMAGE", imageRef: "missing" }], {}, w);
  backgroundStyles([{ type: "GRADIENT_ANGULAR", gradientStops: [{ position: 0, color: black }] }], {}, w);
  assert.deepEqual(w, { approximatedGradients: 1, missingAssets: 1 });
  assert.deepEqual(backgroundStyles([{ type: "SOLID", color: black, visible: false }], {}, w), {});
});

test("borderStyles maps stroke align and dashes", () => {
  const stroke = [{ type: "SOLID" as const, color: black }];
  assert.deepEqual(borderStyles(node({ strokes: stroke, strokeWeight: 2 })), { border: "2px solid #000000" });
  assert.deepEqual(borderStyles(node({ strokes: stroke, strokeWeight: 1, strokeAlign: "OUTSIDE" })), { outline: "1px solid #000000" });
  assert.deepEqual(borderStyles(node({ strokes: stroke, strokeWeight: 1, strokeDashes: [4, 4] })), { border: "1px dashed #000000" });
  assert.deepEqual(borderStyles(node({ strokeWeight: 1 })), {});
});

test("radiusStyles handles uniform, per-corner and ellipse radii", () => {
  assert.deepEqual(radiusStyles(node({ cornerRadius: 8 })), { borderRadius: "8px" });
  assert.deepEqual(radiusStyles(node({ rectangleCornerRadii: [8, 8, 0, 0] })), { borderRadius: "8px 8px 0px 0px" });
  assert.deepEqual(radiusStyles(node({ type: "ELLIPSE" })), { borderRadius: "50%" });
});

test("effectStyles maps shadows and halves blur radii", () => {
  const styles = effectStyles(node({
    effects: [
      { type: "DROP_SHADOW", radius: 8, color: { r: 0, g: 0, b: 0, a: 0.25 }, offset: { x: 0, y: 4 } },
      { type: "LAYER_BLUR", radius: 8 },
    ],
  }));
  assert.deepEqual(styles, { boxShadow: "0px 4px 8px 0px rgba(0, 0, 0, 0.25)", filter: "blur(4px)" });
});

test("assetUrl percent-encodes characters that can break a CSS url() string", () => {
  assert.equal(assetUrl('https://cdn.test/a"b'), 'url("https://cdn.test/a%22b")');
  assert.equal(assetUrl("https://cdn.test/a\\b"), 'url("https://cdn.test/a%5Cb")');
  assert.equal(assetUrl("https://cdn.test/a\nb"), 'url("https://cdn.test/a%0Ab")');
  assert.equal(assetUrl("https://cdn.test/a\rb"), 'url("https://cdn.test/a%0Db")');
  assert.equal(assetUrl("https://cdn.test/a\fb"), 'url("https://cdn.test/a%0Cb")');
  assert.equal(assetUrl("https://cdn.test/a\x7fb"), 'url("https://cdn.test/a%7Fb")');
  assert.equal(assetUrl("https://cdn.test/a'(b)"), 'url("https://cdn.test/a%27%28b%29")');
});

test("assetUrl keeps an injection payload inside the url() string token", () => {
  assert.equal(
    assetUrl('https://cdn.test/x"); background:red;//'),
    'url("https://cdn.test/x%22%29; background:red;//")',
  );
});

test("assetUrl rejects non-http(s) and relative sources", () => {
  assert.equal(assetUrl("javascript:alert(1)"), null);
  assert.equal(assetUrl("/relative/a.png"), null);
  assert.equal(assetUrl('x"); background:red;//'), null);
});

test("backgroundStyles treats a javascript: or relative asset as missing", () => {
  const w = warnings();
  assert.deepEqual(backgroundStyles([{ type: "IMAGE", imageRef: "bad" }], { "image:bad": "javascript:alert(1)" }, w), {});
  assert.deepEqual(backgroundStyles([{ type: "IMAGE", imageRef: "rel" }], { "image:rel": "/a.png" }, w), {});
  assert.deepEqual(w, { approximatedGradients: 0, missingAssets: 2 });
});

test("backgroundStyles guards degenerate gradients", () => {
  const w = warnings();
  assert.deepEqual(backgroundStyles([{ type: "GRADIENT_LINEAR", gradientStops: [] }], {}, w), {});
  assert.deepEqual(backgroundStyles([{ type: "GRADIENT_RADIAL", gradientStops: [] }], {}, w), {});
  assert.deepEqual(backgroundStyles([{ type: "GRADIENT_LINEAR", gradientStops: [{ position: 0, color: black }] }], {}, w), {
    backgroundImage: "linear-gradient(#000000, #000000)",
    backgroundSize: "auto",
    backgroundRepeat: "no-repeat",
    backgroundPosition: "center",
  });
  assert.deepEqual(w, { approximatedGradients: 0, missingAssets: 0 });
});
