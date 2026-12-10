import type { CSSProperties } from "react";
import type { ContainerElementTemplate, ElementTemplate } from "@webbuilder/site-runtime/types/global.type";
import computeTailwindFromStyles from "@webbuilder/site-runtime/elements/lib/computeTailwindFromStyles";
import type { FigmaNode } from "./figmaTypes";
import { isVectorLike, isVisible } from "./isVectorLike";
import { childStyles, containerStyles, isAutoLayout, rootStyles } from "./mapLayout";
import { assetUrl, cssColor, effectStyles, opacityStyles, paintStyles, px, type Assets, type PaintWarnings } from "./mapPaint";
import { mapText } from "./mapText";

export interface FigmaImportWarnings extends PaintWarnings {
  skippedNodes: number;
  flattenedTextRuns: number;
  rotatedNodes: number;
}

export interface FigmaConversion {
  template: ContainerElementTemplate;
  warnings: FigmaImportWarnings;
  fonts: string[];
}

interface Ctx { assets: Assets; warnings: FigmaImportWarnings; fonts: Set<string> }

const FRAME_TYPES = new Set(["FRAME", "COMPONENT", "INSTANCE", "COMPONENT_SET", "SECTION", "GROUP"]);
const SHAPE_TYPES = new Set(["RECTANGLE", "ELLIPSE"]);
const OBJECT_FIT = { FILL: "cover", FIT: "contain", CROP: "cover", TILE: "cover" } as const;
const BASE: CSSProperties = { boxSizing: "border-box" };
const PLACEHOLDER: CSSProperties = { backgroundColor: "#e5e7eb" };

export function figmaToTemplate(root: FigmaNode, assets: Assets): FigmaConversion {
  const ctx: Ctx = {
    assets,
    warnings: { skippedNodes: 0, approximatedGradients: 0, missingAssets: 0, flattenedTextRuns: 0, rotatedNodes: 0 },
    fonts: new Set(),
  };
  const template: ContainerElementTemplate = {
    type: "Section",
    name: root.name,
    styles: { default: { ...BASE, ...rootStyles(root), ...paintStyles(root, assets, ctx.warnings) } },
    elements: convertChildren(root, ctx),
  };
  applyTailwind(template);
  return { template, warnings: ctx.warnings, fonts: [...ctx.fonts].sort() };
}

// An explicit tailwindStyles (even "") stops the element factory from falling back to the
// element type's default classes (bg-white, rounded-lg, p-4, ...) on imported layers.
function applyTailwind(node: ElementTemplate): void {
  node.tailwindStyles = computeTailwindFromStyles(node.styles);
  if ("elements" in node) (node.elements ?? []).forEach(applyTailwind);
}

function convertChildren(parent: FigmaNode, ctx: Ctx): ElementTemplate[] {
  return (parent.children ?? [])
    .filter(isVisible)
    .map((child) => convertNode(child, parent, ctx))
    .filter((t): t is ElementTemplate => t !== null);
}

/** An asset the renderer can use: present and an absolute http(s) URL. */
function usableAsset(ctx: Ctx, key: string): string | null {
  const src = ctx.assets[key];
  return src && assetUrl(src) !== null ? src : null;
}

function placeholder(node: FigmaNode, place: CSSProperties, ctx: Ctx): ElementTemplate {
  ctx.warnings.missingAssets++;
  return { type: "Frame", name: node.name, styles: { default: { ...place, ...PLACEHOLDER } }, elements: [] };
}

/**
 * An <img> with no width/height renders at its intrinsic size (vector PNGs are 2x),
 * so give it the Figma box size unless layout already sizes that axis.
 */
function sizeImage(styles: CSSProperties, node: FigmaNode, parent: FigmaNode): CSSProperties {
  const box = node.absoluteBoundingBox;
  const out: Record<string, unknown> = { ...styles };
  const flow = isAutoLayout(parent) && node.layoutPositioning !== "ABSOLUTE";
  const horizontal = parent.layoutMode === "HORIZONTAL";
  const axes = [
    { size: "width", start: "left", end: "right", main: horizontal },
    { size: "height", start: "top", end: "bottom", main: !horizontal },
  ] as const;
  for (const { size, start, end, main } of axes) {
    if (out[size] !== undefined) continue;
    // Flex growth (main axis) and stretch (cross axis) already size the image.
    if (flow && (main ? out.flex !== undefined : out.alignSelf === "stretch")) continue;
    if (typeof out[start] === "string" && typeof out[end] === "string") out[size] = `calc(100% - ${out[start]} - ${out[end]})`;
    else if (box) out[size] = px(box[size]);
  }
  return out as CSSProperties;
}

function convertNode(node: FigmaNode, parent: FigmaNode, ctx: Ctx): ElementTemplate | null {
  // Rotation is only reported where it is dropped: vector-like nodes are rasterised with it.
  const countRotation = () => {
    if (node.rotation) ctx.warnings.rotatedNodes++;
  };
  const place: CSSProperties = { ...BASE, ...childStyles(node, parent) };

  if (isVectorLike(node)) {
    const src = usableAsset(ctx, `vector:${node.id}`);
    if (!src) return placeholder(node, place, ctx);
    return { type: "Image", name: node.name, src, settings: { objectFit: "contain" }, styles: { default: sizeImage(place, node, parent) } } as ElementTemplate;
  }

  if (node.type === "TEXT") {
    countRotation();
    const text = mapText(node);
    text.fonts.forEach((f) => ctx.fonts.add(f));
    ctx.warnings.flattenedTextRuns += text.flattenedRuns;
    if (node.textAutoResize !== "NONE" && node.textAutoResize !== "TRUNCATE") delete place.height;
    text.template.styles = { default: { ...place, ...opacityStyles(node), ...text.template.styles?.default } };
    return text.template;
  }

  if (node.type === "RECTANGLE") {
    const fill = node.fills?.find((f) => isVisible(f) && f.type === "IMAGE");
    if (fill) {
      countRotation();
      const src = fill.imageRef ? usableAsset(ctx, `image:${fill.imageRef}`) : null;
      if (!src) return placeholder(node, place, ctx);
      return {
        type: "Image",
        name: node.name,
        src,
        settings: { objectFit: OBJECT_FIT[fill.scaleMode ?? "FILL"] ?? "cover" },
        styles: { default: sizeImage({ ...place, ...paintStyles(node, ctx.assets, ctx.warnings, { background: false }) }, node, parent) },
      } as ElementTemplate;
    }
  }

  if (node.type === "LINE") {
    countRotation();
    return separator(node, place);
  }

  if (FRAME_TYPES.has(node.type) || SHAPE_TYPES.has(node.type)) {
    countRotation();
    const isFrame = FRAME_TYPES.has(node.type);
    // Placement last: a frame's own `position: relative` must not override its absolute placement.
    return {
      type: "Frame",
      name: node.name,
      styles: { default: { ...(isFrame ? containerStyles(node) : {}), ...paintStyles(node, ctx.assets, ctx.warnings), ...place } },
      elements: isFrame ? convertChildren(node, ctx) : [],
    };
  }

  ctx.warnings.skippedNodes++;
  return null;
}

function separator(node: FigmaNode, place: CSSProperties): ElementTemplate {
  const stroke = (node.strokes ?? []).filter(isVisible).find((p) => p.type === "SOLID" && p.color);
  const line = stroke?.color ? `${px(node.strokeWeight ?? 1)} solid ${cssColor(stroke.color, stroke.opacity ?? 1)}` : "1px solid currentColor";
  const box = node.absoluteBoundingBox;
  const vertical = box ? box.height > box.width : false;
  const styles: CSSProperties = vertical
    ? { ...place, width: "0px", border: "none", borderLeft: line }
    : { ...place, height: "0px", border: "none", borderTop: line };
  return { type: "Separator", name: node.name, styles: { default: { ...styles, ...effectStyles(node) } } };
}
