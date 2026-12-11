import { useMemo } from "react";
import { useSiteNavigationOptional } from "../elements/context/SiteNavigationContext";

export interface RouteNavigateOptions {
  readonly newTab?: boolean;
  readonly replace?: boolean;
}

export interface RouteHandle {
  /** The current route path, e.g. "/products/wireless-headphones". */
  readonly pathname: string;
  /** Matched dynamic route parameters, e.g. `{ slug: "wireless-headphones" }`. */
  readonly params: Readonly<Record<string, string>>;
  /** Navigates to another page on this site. */
  readonly navigate: (href: string, opts?: RouteNavigateOptions) => void;
}

const EMPTY_PARAMS: Readonly<Record<string, string>> = Object.freeze({});
const NOOP_NAVIGATE = (_href: string, _opts?: RouteNavigateOptions): void => {};

/**
 * Current route information for page code:
 * `const route = useRoute(); const slug = route.params.slug;`
 */
export function useRoute(): RouteHandle {
  const nav = useSiteNavigationOptional();
  const pathname = nav?.currentPath ?? "/";
  const rawParams = nav?.params;
  const itemSlug = nav?.itemSlug;
  const navigate = nav?.navigate ?? NOOP_NAVIGATE;

  const params = useMemo<Readonly<Record<string, string>>>(() => {
    if (!rawParams && !itemSlug) return EMPTY_PARAMS;
    if (itemSlug && (!rawParams || rawParams.slug === undefined)) {
      return Object.freeze({ ...rawParams, slug: itemSlug });
    }
    return rawParams ?? EMPTY_PARAMS;
  }, [rawParams, itemSlug]);

  return useMemo(() => ({ pathname, params, navigate }), [pathname, params, navigate]);
}
