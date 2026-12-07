import { createContext, useContext } from "react";

/** One value a CMS list or a `.map()` in page code is rendering, and its position. */
export interface CmsScopeEntry {
  readonly value: unknown;
  readonly index: number;
}

const CmsItemScopeContext = createContext<readonly CmsScopeEntry[]>([]);

/** The values of the lists an element is inside, outermost first. */
export const CmsItemScopeProvider = CmsItemScopeContext.Provider;

export function useCmsItemScope(): readonly CmsScopeEntry[] {
  return useContext(CmsItemScopeContext);
}
