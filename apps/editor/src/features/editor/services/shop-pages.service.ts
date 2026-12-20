import type { QueryClient } from "@tanstack/react-query";
import { elementTree } from "@webbuilder/site-runtime/elements/lib/element-tree-helper";
import { newEntityId } from "@webbuilder/site-runtime/lib/entity-id";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { RealtimeProvider } from "@/features/collaboration/lib/realtime/RealtimeProvider";
import { requestWebSocketTicket, resolveApiBaseUrl } from "@/features/collaboration/lib/realtime/wsTicket";
import { compilePageRuntime } from "@/features/editor/lib/code/compileRuntime";
import { parseCode } from "@/features/editor/lib/code/parseCode";
import { toPersistedCodePreamble } from "@/features/editor/lib/code/runtimePersistence";
import { savePageCodePreamble } from "@/features/editor/services/code-runtime.service";
import type { Page } from "@/features/pages";
import { createPage, deleteProjectPage } from "@/features/projects/api/page.api";
import { getProjectPages } from "@/features/projects/api/project.api";
import { projectKeys } from "@/features/projects/hooks/useProjects";
import { shopPages, type ShopPage } from "@/features/appdata/lib/shop-pages";

export interface ShopPageSession {
  readonly userId: string;
  readonly getToken: () => Promise<string | null>;
}

export interface CreateShopPagesResult {
  readonly created: readonly Page[];
  readonly existing: readonly Page[];
  readonly shopPageId: string | null;
}

function normalizeSlug(slug: string | null | undefined): string {
  return (slug ?? "").trim().replace(/^\/+|\/+$/g, "").toLowerCase();
}

function targetSlugFor(page: ShopPage): string {
  return normalizeSlug(page.suggestedPath);
}

async function writePageRoots(
  projectId: string,
  pageId: string,
  roots: readonly EditorElement[],
  session: ShopPageSession,
): Promise<void> {
  if (roots.length === 0) return;
  const local = {
    elements: [] as EditorElement[],
    setElements(elements: EditorElement[]): void {
      local.elements = elements;
    },
    remoteAdd(element: EditorElement): void {
      local.elements = elementTree.mapAddChildById(local.elements, element.parentId, element);
    },
    remoteUpdate(): void {},
    remoteMove(): void {},
    remoteDelete(): void {},
  };

  const wsUrl = import.meta.env.VITE_COLLAB_WS_URL || "ws://localhost:8080";
  const apiBaseUrl = resolveApiBaseUrl(wsUrl);
  let provider: RealtimeProvider | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;

  try {
    await new Promise<void>((resolve, reject) => {
      timeout = setTimeout(() => reject(new Error("Timed out connecting to save page layout.")), 12_000);
      provider = new RealtimeProvider({
        url: wsUrl,
        projectId,
        pageId,
        userId: session.userId,
        writer: true,
        getTicket: () => requestWebSocketTicket(projectId, apiBaseUrl, session.getToken),
        getElementState: () => local,
        onError: (error) =>
          reject(
            new Error(
              "message" in error
                ? error.message
                : error.payload?.message ?? "Could not connect to save page layout.",
            ),
          ),
      });
      provider.on("synced", (synced: boolean) => {
        if (synced) resolve();
      });
    });

    for (let i = 0; i < roots.length; i++) {
      const root = roots[i]!;
      await provider!.createElement({ ...root, pageId, order: i }, null, i);
    }
  } finally {
    clearTimeout(timeout);
    provider?.destroy();
  }
}

/**
 * Creates the `/shop` storefront and `/products/[slug]` detail pages in one click,
 * compiling and saving their elements + runtime bindings automatically.
 * Skips any page whose slug already exists in the project.
 */
export async function createShopPages({
  projectId,
  queryClient,
  session,
}: {
  readonly projectId: string;
  readonly queryClient: QueryClient;
  readonly session: ShopPageSession;
}): Promise<CreateShopPagesResult> {
  const currentPages = await queryClient.fetchQuery({
    queryKey: projectKeys.pages(projectId),
    queryFn: () => getProjectPages({ data: { projectId } }),
    staleTime: 0,
  });

  const activePages = currentPages.filter((p) => !p.DeletedAt);
  const bySlug = new Map<string, Page>();
  for (const p of activePages) {
    bySlug.set(normalizeSlug(p.Slug), p);
  }

  const created: Page[] = [];
  const existing: Page[] = [];
  let shopPageId: string | null = null;

  for (const spec of shopPages()) {
    const slug = targetSlugFor(spec);
    const found = bySlug.get(slug);
    if (found) {
      existing.push(found);
      if (spec.id === "shop") shopPageId = found.Id;
      continue;
    }

    const pageId = newEntityId();
    const parsed = parseCode(spec.source, [], pageId);
    if (!parsed.ok) {
      throw new Error(`Could not prepare ${spec.title}: ${parsed.diagnostic.message}`);
    }
    const compiled = compilePageRuntime(parsed.preamble, parsed.elements);
    if (!compiled.ok) {
      throw new Error(`Could not compile ${spec.title}: ${compiled.error}`);
    }
    const codePreamble = toPersistedCodePreamble(parsed.preamble, compiled.compiledJs, compiled.program);

    const page = await createPage({
      data: {
        Id: pageId,
        Name: spec.title,
        Slug: slug,
        ProjectId: projectId,
        Styles: {},
        Type: spec.id === "product" ? "dp" : "sp",
      },
    });

    try {
      await writePageRoots(projectId, page.Id, parsed.elements, session);
      queryClient.setQueryData<Page[]>(projectKeys.pages(projectId), (pages) => [...(pages ?? []), page]);
      await savePageCodePreamble(queryClient, projectId, page.Id, codePreamble);
    } catch (error) {
      try {
        await deleteProjectPage({ data: { projectId, pageId: page.Id } });
      } catch {
        // Best-effort rollback of half-created page.
      }
      throw error;
    }

    created.push(page);
    if (spec.id === "shop") shopPageId = page.Id;
  }

  await queryClient.invalidateQueries({ queryKey: projectKeys.pages(projectId) });
  return { created, existing, shopPageId };
}
