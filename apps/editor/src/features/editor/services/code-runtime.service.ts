import type { QueryClient } from "@tanstack/react-query";
import type { PersistedCodePreamble } from "@webbuilder/site-runtime/types/site";
import type { Page } from "@/features/pages";
import { updateProjectPage } from "@/features/projects/api/page.api";
import { projectKeys } from "@/features/projects/hooks/useProjects";
import { withPageCodePreamble } from "@/features/editor/lib/code/runtimePersistence";

const pendingSaves = new Map<string, Promise<void>>();

/**
 * Saves a page's code to the server and the pages cache. Saves for one page run
 * in order, so a slow earlier save cannot overwrite a later one. The cache is set
 * to the new value up front, null included; the response is not merged back.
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
  const previous = pendingSaves.get(pageId) ?? Promise.resolve();
  const save = previous
    .catch(() => undefined)
    .then(async () => {
      await updateProjectPage({ data: { projectId, pageId, codePreamble } });
    })
    .catch((error: unknown) => {
      void queryClient.invalidateQueries({ queryKey: projectKeys.pages(projectId) });
      throw error;
    });
  pendingSaves.set(pageId, save);
  void save.then(
    () => clearPending(pageId, save),
    () => clearPending(pageId, save),
  );
  return save;
}

function clearPending(pageId: string, save: Promise<void>): void {
  if (pendingSaves.get(pageId) === save) pendingSaves.delete(pageId);
}
