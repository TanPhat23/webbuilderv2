import {
  ELEMENT_SPEC_CATEGORIES,
  getElementTypesByCategory,
  type ElementSpecCategory,
} from "@webbuilder/site-runtime/types/elements";
import elementHolders from "@/features/editor/constants/elements";

export interface ElementCategoryDefinition {
  readonly id: ElementSpecCategory;
  readonly label: string;
  readonly elements: readonly string[];
}

const LEGACY_CATEGORY_ALIASES: Partial<
  Readonly<Record<ElementSpecCategory, readonly string[]>>
> = {
  structure: ["Container", "Grid", "Columns"],
};

export const ELEMENT_CATEGORIES: readonly ElementCategoryDefinition[] =
  ELEMENT_SPEC_CATEGORIES.map(({ id, label }) => ({
    id,
    label,
    elements: [
      ...(LEGACY_CATEGORY_ALIASES[id] ?? []),
      ...getElementTypesByCategory(id),
    ],
  }));

export type ElementCategoryId = ElementSpecCategory;

/**
 * Filter valid elements configured for a given category key that exist in elementHolders
 */
export function getElementsForCategory(categoryKey: string): typeof elementHolders {
  const category = ELEMENT_CATEGORIES.find(
    (cat) =>
      cat.id === categoryKey ||
      cat.label.toLowerCase() === categoryKey.toLowerCase(),
  );
  if (!category) {
    return [];
  }

  const allowedTypes = new Set<string>(category.elements);
  return elementHolders.filter((holder) => allowedTypes.has(holder.type));
}
