import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ElementFactory } from "../apps/editor/src/features/editor/lib/ElementFactory";
import { figmaToTemplate } from "../apps/editor/src/features/editor/lib/figma/figmaToTemplate";
import type { FigmaNode } from "../apps/editor/src/features/editor/lib/figma/figmaTypes";

const icons = JSON.parse(readFileSync(new URL("./fixtures/figma/icons.json", import.meta.url), "utf8")) as FigmaNode;
const assets = {
  "vector:2:1": "https://cdn.test/a.png",
  "vector:2:3": "https://cdn.test/b.png",
  "vector:2:7": "https://cdn.test/d.png",
  "image:abc123": "https://cdn.test/e.png",
};
const LEAKED = ["bg-white", "rounded-lg", "p-4", "min-h-[220px]", "border-t", "text-2xl", "font-bold", "mx-auto"];

type Node = { type: string; name?: string; tailwindStyles?: string; elements?: Node[] };
function flatten(n: Node): Node[] {
  return [n, ...(n.elements ?? []).flatMap(flatten)];
}
function templateNames(t: { name?: string; elements?: unknown[] }): (string | undefined)[] {
  return [t.name, ...((t.elements ?? []) as { name?: string; elements?: unknown[] }[]).flatMap(templateNames)];
}

test("imported elements carry no default Tailwind classes and keep layer names", () => {
  const { template } = figmaToTemplate(icons, assets);
  const root = ElementFactory.getInstance().createElementFromTemplate({ element: template, pageId: "p1", explicitTailwind: true }) as unknown as Node;
  assert.ok(root);
  const all = flatten(root);
  assert.ok(all.length > 3);
  for (const el of all) {
    const classes = (el.tailwindStyles ?? "").split(/\s+/);
    for (const bad of LEAKED) {
      assert.ok(!classes.includes(bad), `${el.type} leaked ${bad}: ${el.tailwindStyles}`);
    }
  }
  assert.deepEqual(all.map((e) => e.name), templateNames(template));
  assert.equal(root.name, icons.name);
});

test("an empty tailwindStyles clears defaults only with explicitTailwind (default contract unchanged)", () => {
  const f = ElementFactory.getInstance();
  const element = { type: "Frame", tailwindStyles: "", styles: {}, elements: [] } as never;
  const implicit = f.createElementFromTemplate({ element, pageId: "p1" }) as unknown as Node;
  assert.match(implicit.tailwindStyles ?? "", /bg-white/);
  const explicit = f.createElementFromTemplate({ element, pageId: "p1", explicitTailwind: true }) as unknown as Node;
  assert.equal(explicit.tailwindStyles, "");
});
