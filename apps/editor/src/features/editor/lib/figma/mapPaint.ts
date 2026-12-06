import type { CSSProperties } from "react";
import type { FigmaColor, FigmaNode, FigmaPaint } from "./figmaTypes";
import { isVisible } from "./isVectorLike";

export type Assets = Readonly<Record<string, string>>;
export interface PaintWarnings { approximatedGradients: number; missingAssets: number }

export const round = (n: number): number => Math.round(n * 100) / 100;
export const px = (n: number): string => `${round(n)}px`;

export function cssColor(c: FigmaColor, opacity = 1): string {
  const to255 = (v: number) => Math.round(v * 255);
  const alpha = round(c.a * opacity);
  if (alpha >= 1) return "#" + [c.r, c.g, c.b].map((v) => to255(v).toString(16).padStart(2, "0")).join("");
  return `rgba(${to255(c.r)}, ${to255(c.g)}, ${to255(c.b)}, ${alpha})`;
}

/** Figma handles are in the node's unit square (y down); CSS 0deg points up. */
export function linearAngle(p: FigmaPaint): number {
  const [a, b] = p.gradientHandlePositions ?? [];
  if (!a || !b) return 180;
  const deg = (Math.atan2(b.x - a.x, -(b.y - a.y)) * 180) / Math.PI;
  return round((deg + 360) % 360);
}

const URL_ESCAPES = new Map<string, string>([
  ["'", "%27"],
  ["(", "%28"],
  [")", "%29"],
  ['"', "%22"],
  ["\\", "%5C"],
]);

/**
 * Returns a CSS url("...") value, or null unless src is an absolute http(s) URL.
 * Control characters, quotes, backslashes and parentheses are percent-encoded so
 * the value cannot end the CSS string token or inject declarations.
 */
export function assetUrl(src: string): string | null {
  let protocol: string;
  try {
    protocol = new URL(src).protocol;
  } catch {
    return null;
  }
  if (protocol !== "https:" && protocol !== "http:") return null;
  const safe = Array.from(src, (ch) => {
    const code = ch.charCodeAt(0);
    if (code < 0x20 || code === 0x7f) return encodeURIComponent(ch);
    return URL_ESCAPES.get(ch) ?? ch;
  }).join("");
  return `url("${safe}")`;
}

const stops = (p: FigmaPaint) =>
  (p.gradientStops ?? []).map((s) => `${cssColor(s.color, p.opacity ?? 1)} ${round(s.position * 100)}%`).join(", ");
const flat = (c: string) => `linear-gradient(${c}, ${c})`;
const BG_SIZE: Record<string, string> = { FILL: "cover", FIT: "contain", CROP: "cover", TILE: "auto" };

interface Layer { image: string; size: string; repeat: string }

function paintLayer(p: FigmaPaint, assets: Assets, w: PaintWarnings): Layer | null {
  const plain = (image: string): Layer => ({ image, size: "auto", repeat: "no-repeat" });
  switch (p.type) {
    case "SOLID":
      return p.color ? plain(flat(cssColor(p.color, p.opacity ?? 1))) : null;
    case "GRADIENT_LINEAR":
    case "GRADIENT_RADIAL": {
      // CSS needs at least two colour stops; one stop degrades to a flat colour, none to no layer.
      const [first, second] = p.gradientStops ?? [];
      if (!first) return null;
      if (!second) return plain(flat(cssColor(first.color, p.opacity ?? 1)));
      return plain(p.type === "GRADIENT_LINEAR" ? `linear-gradient(${linearAngle(p)}deg, ${stops(p)})` : `radial-gradient(${stops(p)})`);
    }
    case "GRADIENT_ANGULAR":
    case "GRADIENT_DIAMOND": {
      w.approximatedGradients++;
      const first = p.gradientStops?.[0];
      return first ? plain(flat(cssColor(first.color, p.opacity ?? 1))) : null;
    }
    case "IMAGE": {
      const src = p.imageRef ? assets[`image:${p.imageRef}`] : undefined;
      const image = src ? assetUrl(src) : null;
      if (!image) {
        w.missingAssets++;
        return null;
      }
      const mode = p.scaleMode ?? "FILL";
      return { image, size: BG_SIZE[mode] ?? "cover", repeat: mode === "TILE" ? "repeat" : "no-repeat" };
    }
    default:
      return null;
  }
}

/** Figma lists fills bottom-first; CSS lists background layers top-first. */
export function backgroundStyles(fills: readonly FigmaPaint[] | undefined, assets: Assets, w: PaintWarnings): CSSProperties {
  const visible = (fills ?? []).filter(isVisible);
  if (visible.length === 0) return {};
  const out: CSSProperties = {};
  let layered = visible;
  const [bottom, ...rest] = visible;
  if (bottom.type === "SOLID" && bottom.color) {
    out.backgroundColor = cssColor(bottom.color, bottom.opacity ?? 1);
    layered = rest;
  }
  const layers = layered.map((p) => paintLayer(p, assets, w)).filter((l): l is Layer => l !== null).reverse();
  if (layers.length > 0) {
    out.backgroundImage = layers.map((l) => l.image).join(", ");
    out.backgroundSize = layers.map((l) => l.size).join(", ");
    out.backgroundRepeat = layers.map((l) => l.repeat).join(", ");
    out.backgroundPosition = "center";
  }
  return out;
}

export function borderStyles(node: FigmaNode): CSSProperties {
  const stroke = (node.strokes ?? []).filter(isVisible).find((p) => p.type === "SOLID" && p.color);
  const weight = node.strokeWeight ?? 0;
  const sides = node.individualStrokeWeights;
  if (!stroke?.color || (!weight && !sides)) return {};
  const color = cssColor(stroke.color, stroke.opacity ?? 1);
  const style = node.strokeDashes?.length ? "dashed" : "solid";
  const line = (w: number) => `${px(w)} ${style} ${color}`;
  if (node.strokeAlign === "OUTSIDE") return { outline: line(weight) };
  if (sides) return { borderTop: line(sides.top), borderRight: line(sides.right), borderBottom: line(sides.bottom), borderLeft: line(sides.left) };
  return { border: line(weight) };
}

export function radiusStyles(node: FigmaNode): CSSProperties {
  if (node.type === "ELLIPSE") return { borderRadius: "50%" };
  const corners = node.rectangleCornerRadii;
  if (corners && corners.some((v) => v !== corners[0])) return { borderRadius: corners.map(px).join(" ") };
  const r = corners?.[0] ?? node.cornerRadius;
  return r ? { borderRadius: px(r) } : {};
}

/** Figma blur radius is about twice the CSS blur() standard deviation. */
export function effectStyles(node: FigmaNode): CSSProperties {
  const out: CSSProperties = {};
  const shadows: string[] = [];
  for (const e of (node.effects ?? []).filter(isVisible)) {
    if (e.type === "DROP_SHADOW" || e.type === "INNER_SHADOW") {
      const color = e.color ? cssColor(e.color) : "rgba(0, 0, 0, 0.25)";
      const inset = e.type === "INNER_SHADOW" ? "inset " : "";
      shadows.push(`${inset}${px(e.offset?.x ?? 0)} ${px(e.offset?.y ?? 0)} ${px(e.radius)} ${px(e.spread ?? 0)} ${color}`);
    } else if (e.type === "LAYER_BLUR") {
      out.filter = `blur(${px(e.radius / 2)})`;
    } else if (e.type === "BACKGROUND_BLUR") {
      out.backdropFilter = `blur(${px(e.radius / 2)})`;
    }
  }
  if (shadows.length > 0) out.boxShadow = shadows.join(", ");
  return out;
}

export function opacityStyles(node: FigmaNode): CSSProperties {
  return node.opacity !== undefined && node.opacity < 1 ? { opacity: String(round(node.opacity)) } : {};
}

export function paintStyles(node: FigmaNode, assets: Assets, w: PaintWarnings, opts: { background?: boolean } = {}): CSSProperties {
  return {
    ...(opts.background === false ? {} : backgroundStyles(node.fills, assets, w)),
    ...borderStyles(node),
    ...radiusStyles(node),
    ...effectStyles(node),
    ...opacityStyles(node),
    ...(node.clipsContent ? { overflow: "hidden" } : {}),
  };
}
