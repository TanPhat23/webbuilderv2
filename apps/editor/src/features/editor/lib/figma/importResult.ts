import type { FigmaImportWarnings } from "./figmaToTemplate";

/** After the selected top-level section; otherwise at the end of the page. */
export function insertIndexAfter(sections: readonly { id: string }[], selectedId: string | undefined): number {
  const i = selectedId ? sections.findIndex((s) => s.id === selectedId) : -1;
  return i >= 0 ? i + 1 : sections.length;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function importSummary(
  warnings: FigmaImportWarnings,
  serverWarnings: readonly string[],
  missingFonts: readonly string[],
): string | null {
  const lines = [...serverWarnings];
  if (warnings.skippedNodes) lines.push(`${count(warnings.skippedNodes, "unsupported layer", "unsupported layers")} skipped`);
  if (warnings.approximatedGradients) lines.push(`${count(warnings.approximatedGradients, "gradient", "gradients")} approximated`);
  if (warnings.flattenedTextRuns) lines.push(`${count(warnings.flattenedTextRuns, "text style", "text styles")} simplified`);
  if (warnings.rotatedNodes) lines.push(`${count(warnings.rotatedNodes, "rotated layer", "rotated layers")} imported without rotation`);
  if (missingFonts.length) lines.push(`Fonts not loaded: ${missingFonts.join(", ")}. Add them with an @import in project CSS.`);
  return lines.length ? lines.join("\n") : null;
}
