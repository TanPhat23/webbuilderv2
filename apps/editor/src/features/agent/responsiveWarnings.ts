import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";

const MAX_RESPONSIVE_WARNINGS = 8;
const BARE_WIDE_GRID_RE = /^grid-cols-([3-9]|1[0-2])$/;
const RESPONSIVE_GRID_RE = /^(?:sm|md|lg|xl|2xl):grid-cols-\d+$/;
const BARE_FIXED_WIDTH_RE = /^(min-)?w-\[(\d+)px\]$/;
const MOBILE_OVERFLOW_PX = 420;

function elementLabel(el: EditorElement): string {
  const name = el.name?.trim();
  return name ? `${el.type} ("${name}")` : el.type;
}

function getChildren(el: EditorElement): readonly EditorElement[] {
  if ("elements" in el && Array.isArray(el.elements)) {
    return el.elements;
  }
  return [];
}

function inspectElement(el: EditorElement, out: string[]): void {
  if (out.length >= MAX_RESPONSIVE_WARNINGS) return;

  const raw = typeof el.tailwindStyles === "string" ? el.tailwindStyles.trim() : "";
  if (raw !== "") {
    const tokens = raw.split(/\s+/);
    const hasResponsiveGrid = tokens.some((t) => RESPONSIVE_GRID_RE.test(t));
    const hasMaxWFull = tokens.includes("max-w-full");

    if (!hasResponsiveGrid) {
      const bareGrid = tokens.find((t) => BARE_WIDE_GRID_RE.test(t));
      if (bareGrid && out.length < MAX_RESPONSIVE_WARNINGS) {
        out.push(
          `${elementLabel(el)} uses "${bareGrid}" without a mobile base; use "grid-cols-1 sm:grid-cols-2 lg:${bareGrid}" so it collapses on phones.`,
        );
      }
    }

    if (!hasMaxWFull) {
      for (const token of tokens) {
        if (out.length >= MAX_RESPONSIVE_WARNINGS) break;
        const match = BARE_FIXED_WIDTH_RE.exec(token);
        if (!match) continue;
        const px = Number(match[2]);
        if (Number.isFinite(px) && px >= MOBILE_OVERFLOW_PX) {
          out.push(
            `${elementLabel(el)} uses fixed width "${token}" which overflows 375px mobile screens; use "w-full max-w-[${px}px]" or a "md:"/"lg:" prefix.`,
          );
          break;
        }
      }
    }
  }

  for (const child of getChildren(el)) {
    if (out.length >= MAX_RESPONSIVE_WARNINGS) break;
    inspectElement(child, out);
  }
}

/**
 * Finds common non-responsive Tailwind patterns (uncollapsed multi-column grids,
 * fixed wide pixel widths) so agents can self-correct right after applying edits.
 */
export function collectResponsiveWarnings(elements: readonly EditorElement[]): readonly string[] {
  const warnings: string[] = [];
  for (const el of elements) {
    if (warnings.length >= MAX_RESPONSIVE_WARNINGS) break;
    inspectElement(el, warnings);
  }
  return warnings;
}
