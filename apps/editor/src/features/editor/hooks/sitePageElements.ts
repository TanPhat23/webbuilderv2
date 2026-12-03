import { queryOptions } from "@tanstack/react-query";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { elementService } from "@/features/elements/services/element.service";

const NO_ELEMENTS: EditorElement[] = [];

/**
 * The saved elements of a project's site pages (not its component pages), shared
 * by every caller that asks for the same pages. Keyed by the open page so that
 * switching pages refetches the page that was just left.
 */
export function sitePageElementsQuery(
  projectId: string | null,
  openPageId: string | null | undefined,
  sitePages: readonly { Id: string }[] | undefined,
) {
  const pageIds = (sitePages ?? []).map(({ Id }) => Id).sort();
  return queryOptions({
    queryKey: ["site-page-elements", projectId, openPageId ?? null, pageIds.join(",")] as const,
    queryFn: () =>
      pageIds.length > 0 && projectId
        ? elementService.listElementsByPages(projectId, pageIds)
        : Promise.resolve(NO_ELEMENTS),
    enabled: Boolean(projectId && sitePages),
  });
}
