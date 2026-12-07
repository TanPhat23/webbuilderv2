import React from "react";
import type { EditorElement } from "../types/global.type";
import type { CMSContentGridElement, CMSContentItemElement, CMSContentListElement } from "../types/elements";
import { getView } from "../elements/registry";
import type { ViewProps } from "../elements/view-props";
import { useSiteNavigationOptional } from "../elements/context/SiteNavigationContext";
import { usePublicCMSQuery } from "./useCMSFetch";
import { PreviewCMSFeedback } from "./PreviewCMSFeedback";
import { useCollectionQuery } from "./collectionCache";
import { normalizeCollectionQuery } from "./collectionQuery";
import { CmsItemScopeProvider, scopeForItem, useCmsItemScope } from "./cmsItemScope";
import { readRepeat } from "../elements/lib/repeat";

function readWhere(...sources: unknown[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const source of sources) {
    if (source !== null && typeof source === "object" && !Array.isArray(source)) Object.assign(out, source);
  }
  return out;
}

const toRecord = (body: unknown): Record<string, unknown> | undefined =>
  body !== null && typeof body === "object" && !Array.isArray(body)
    ? Object.fromEntries(Object.entries(body))
    : undefined;

type RenderElements = (
  elements: EditorElement[],
  data?: Record<string, unknown>,
) => React.ReactNode;

export function PreviewCMSCollection({
  element,
  rootProps,
  renderElements,
  where: boundWhere,
  search: boundSearch,
  items: boundItems,
}: ViewProps<CMSContentGridElement | CMSContentListElement> & {
  renderElements: RenderElements;
  /** Field values the items must match, from page code (where={{ brand }}). */
  where?: unknown;
  /** Text the items must contain, from page code (search={query}). */
  search?: unknown;
  /** The array a `.map()` in page code renders; only read for such a list. */
  items?: unknown;
}): React.JSX.Element | null {
  const scope = useCmsItemScope();
  const repeat = readRepeat(element.settings);
  const settings: Record<string, unknown> = { ...(element.settings ?? {}) };
  const {
    contentTypeId,
    limit = element.type === "CMSContentGrid" ? 6 : 10,
    sortBy = "createdAt",
    sortOrder = "desc",
  } = element.settings ?? {};
  const where = readWhere(settings.filterBy, settings.where, boundWhere);
  const searchValue = typeof boundSearch === "string" ? boundSearch : settings.search;
  // A .map() list renders the array its code computes and reads nothing itself.
  const query = repeat
    ? null
    : normalizeCollectionQuery(contentTypeId, { where, search: searchValue, sortBy, sortOrder, limit }, Number(limit) || 10);
  const { data: fetched, loading, error } = useCollectionQuery(query);

  const renderItem = (item: unknown, index: number): React.ReactNode => {
    const record = toRecord(item) ?? {};
    const key =
      typeof record.id === "string" || typeof record.id === "number"
        ? record.id
        : index;
    return (
      <CmsItemScopeProvider key={key} value={scopeForItem(scope, item, index, record, repeat?.params)}>
        {renderElements(element.elements, record)}
      </CmsItemScopeProvider>
    );
  };

  if (repeat) {
    return <>{Array.isArray(boundItems) ? boundItems.map(renderItem) : null}</>;
  }

  const items = fetched;

  if (PreviewCMSFeedback.isActive(loading, error)) {
    return (
      <PreviewCMSFeedback
        elementId={element.id}
        styles={rootProps.style ?? {}}
        draggable={rootProps.draggable}
        loading={loading}
        error={error}
      />
    );
  }

  const View = getView(element.type);
  if (!View) return null;
  return (
    <View element={element} rootProps={rootProps} mode="preview">
      {items.map(renderItem)}
    </View>
  );
}

function encodeSlugPath(slug: string): string {
  return slug
    .split("/")
    .filter((segment) => segment.length > 0)
    .map(encodeURIComponent)
    .join("/");
}

export function PreviewCMSItem({
  element,
  rootProps,
  renderElements,
}: ViewProps<CMSContentItemElement> & {
  renderElements: RenderElements;
}): React.JSX.Element | null {
  const siteNav = useSiteNavigationOptional();
  const { contentTypeId: configuredContentTypeId, itemSlug: configuredSlug } =
    element.settings ?? {};
  const effectiveContentTypeId =
    configuredContentTypeId || siteNav?.contentTypeId || "";
  const effectiveSlug = configuredSlug || siteNav?.itemSlug || "";
  const projectQuery = siteNav?.projectId
    ? `?projectId=${encodeURIComponent(siteNav.projectId)}`
    : "";
  const { data: item, loading, error } = usePublicCMSQuery(
    effectiveContentTypeId && effectiveSlug
      ? `/api/cms/${encodeURIComponent(effectiveContentTypeId)}/item/${encodeSlugPath(effectiveSlug)}${projectQuery}`
      : null,
    toRecord,
    undefined,
  );

  if (PreviewCMSFeedback.isActive(loading, error)) {
    return (
      <PreviewCMSFeedback
        elementId={element.id}
        styles={rootProps.style ?? {}}
        draggable={rootProps.draggable}
        loading={loading}
        error={error}
      />
    );
  }

  const View = getView(element.type);
  if (!View) return null;
  return (
    <View element={element} rootProps={rootProps} mode="preview">
      {renderElements(element.elements, item)}
    </View>
  );
}
