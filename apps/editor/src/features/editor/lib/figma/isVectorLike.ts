import type { FigmaNode } from "./figmaTypes";

const VECTOR_PRIMITIVES = new Set(["VECTOR", "BOOLEAN_OPERATION", "STAR", "REGULAR_POLYGON"]);
const VECTOR_CONTAINERS = new Set(["GROUP", "FRAME", "COMPONENT", "INSTANCE"]);

export const isVisible = (x: { visible?: boolean }): boolean => x.visible !== false;

/**
 * Mirrors IsVectorLike in webbuilder.api.go/internal/figma/walker.go: the
 * server renders these nodes to PNG. Change both together.
 */
export function isVectorLike(node: FigmaNode): boolean {
  if (VECTOR_PRIMITIVES.has(node.type)) return true;
  if (!VECTOR_CONTAINERS.has(node.type)) return false;
  if (node.layoutMode && node.layoutMode !== "NONE") return false;
  const shown = (node.children ?? []).filter(isVisible);
  return shown.length > 0 && shown.every(isVectorLike);
}
