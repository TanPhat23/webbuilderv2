import type { QueryClient } from "@tanstack/react-query";
import type { PersistedCodePreamble } from "@webbuilder/site-runtime/types/site";
import type { Page } from "@/features/pages";
import { updateProjectPage } from "@/features/projects/api/page.api";
import { projectKeys } from "@/features/projects/hooks/useProjects";
import { withPageCodePreamble } from "@/features/editor/lib/code/runtimePersistence";

interface PageSaves {
  /** Settles when the most recently queued save for the page settles. */
  tail: Promise<void>;
  /** Saves queued or running for the page. */
  pending: number;
  /** True once any save in the current chain has failed. */
  failed: boolean;
}

const pageSaves = new Map<string, PageSaves>();

/**
 * Saves a page's code to the server and the pages cache. Saves for one page run
 * in order, so a slow earlier save cannot overwrite a later one. The cache is set
 * to the new value up front, null included; the response is not merged back.
 *
 * When a save fails, the pages are refetched only after the last queued save for
 * the page has settled. Refetching sooner could replace a later optimistic value
 * with server state that predates it.
 */
export function savePageCodePreamble(
  queryClient: QueryClient,
  projectId: string,
  pageId: string,
  codePreamble: PersistedCodePreamble | null,
): Promise<void> {
  queryClient.setQueryData<Page[]>(projectKeys.pages(projectId), (pages) =>
    withPageCodePreamble(pages, pageId, codePreamble),
  );
  const saves = pageSaves.get(pageId) ?? { tail: Promise.resolve(), pending: 0, failed: false };
  pageSaves.set(pageId, saves);
  saves.pending += 1;
  const save = saves.tail
    .then(async () => {
      try {
        await updateProjectPage({ data: { projectId, pageId, codePreamble } });
      } catch (error: unknown) {
        saves.failed = true;
        throw error;
      } finally {
        finishSave(queryClient, projectId, pageId, saves);
      }
    });
  // Later saves wait for this one whether it succeeded or not.
  saves.tail = save.catch(() => undefined);
  return save;
}

function finishSave(queryClient: QueryClient, projectId: string, pageId: string, saves: PageSaves): void {
  saves.pending -= 1;
  if (saves.pending > 0) return;
  if (pageSaves.get(pageId) === saves) pageSaves.delete(pageId);
  if (saves.failed) void queryClient.invalidateQueries({ queryKey: projectKeys.pages(projectId) });
}
