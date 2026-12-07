import { createContext, useContext } from "react";

/**
 * The values the lists around an element are rendering, by name: `item` is the current CMS
 * record, and a `.map((p, i) => ...)` adds `p` and `i`. Inner lists hide outer names.
 */
export type CmsScope = Readonly<Record<string, unknown>>;

const EMPTY_SCOPE: CmsScope = Object.freeze({});
const CmsItemScopeContext = createContext<CmsScope>(EMPTY_SCOPE);

export const CmsItemScopeProvider = CmsItemScopeContext.Provider;

export function useCmsItemScope(): CmsScope {
  return useContext(CmsItemScopeContext);
}

/** The scope inside one value of a list: its record as `item`, and the `.map()` parameter names. */
export function scopeForItem(
  parent: CmsScope,
  value: unknown,
  index: number,
  record: Readonly<Record<string, unknown>>,
  params: readonly string[] = [],
): CmsScope {
  const next: Record<string, unknown> = { ...parent, item: record };
  const [valueName, indexName] = params;
  if (valueName) next[valueName] = value;
  if (indexName) next[indexName] = index;
  return next;
}
