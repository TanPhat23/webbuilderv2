import { usageCount } from "@webbuilder/site-runtime/projects/components";
import { sanitizeProjectCss } from "@webbuilder/site-runtime/projects/project-css";
import type { ComponentCatalog } from "@/features/editor/lib/code/catalog";
import { parseCode } from "@/features/editor/lib/code/parseCode";
import {
  buildPersistOnCompileFailure,
  toPersistedCodePreamble,
} from "@/features/editor/lib/code/runtimePersistence";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { generateThemeFile, parseThemeFile } from "@/features/editor/lib/workspace/themeFile";
import {
  buildVirtualFileTree,
  findVirtualFileByPath,
  parseNewVirtualFilePath,
  VIRTUAL_CSS_PATH,
  VIRTUAL_INTERACTIONS_PATH,
  VIRTUAL_THEME_PATH,
} from "@/features/editor/lib/workspace/virtualFs";
import type { ApplyCodeResult, ResolveAutoCreateResult } from "./applyCodeToOpenPage";
import type { AgentComponents, AgentHost } from "./types";
import type { AgentOutcome } from "./protocol";

export interface VirtualFileToolsDeps {
  readonly host: AgentHost;
  readonly maxCss: number;
  readonly error: (
    code: string,
    message: string,
    issues?: { path: string; message: string }[],
  ) => AgentOutcome;
  readonly runtimeWarning: (runtimeError: string | undefined) => { runtimeWarning?: string };
  readonly validateRawVirtualPath: (
    raw: unknown,
  ) => { readonly ok: true; readonly normalized: string } | { readonly ok: false; readonly message: string };
  readonly buildCatalogFromSource: (source: AgentComponents) => ComponentCatalog;
  readonly resolveAutoCreateComponents: (override: unknown) => Promise<ResolveAutoCreateResult>;
  readonly applyCodeToOpenPage: (
    pageId: string,
    code: string,
    isCompPageOverride?: boolean,
    autoCreateOverride?: unknown,
  ) => Promise<ApplyCodeResult>;
}

function remapElementIds(
  element: EditorElement,
  nodeIds: ReadonlyMap<string, string>,
): EditorElement {
  const nextId = nodeIds.get(element.id) ?? element.id;
  const nextParentId =
    element.parentId !== undefined ? (nodeIds.get(element.parentId) ?? element.parentId) : undefined;
  const nextElements =
    "elements" in element && Array.isArray(element.elements)
      ? element.elements.map((child) => remapElementIds(child, nodeIds))
      : undefined;
  return {
    ...element,
    id: nextId,
    ...(nextParentId !== undefined ? { parentId: nextParentId } : {}),
    ...(nextElements !== undefined ? { elements: nextElements } : {}),
  } as EditorElement;
}

export async function listVirtualFiles(deps: VirtualFileToolsDeps): Promise<AgentOutcome> {
  const { host, error } = deps;
  if (!host.getWorkspacePages) {
    return error("internal", "Workspace file listing is not supported by this editor session.");
  }
  const [pages, interactions] = await Promise.all([
    host.getWorkspacePages(),
    host.getInteractionsCode?.() ?? Promise.resolve(null),
  ]);
  const files = buildVirtualFileTree(pages, {
    canEditElements: host.canEdit(),
    canEditProject: host.canEditProject(),
    hasInteractions: Boolean(interactions),
  });
  return {
    ok: true,
    result: {
      files: files.map(({ path, kind, language, readOnly, pageId }) => ({
        path,
        kind,
        language,
        readOnly,
        ...(pageId ? { pageId } : {}),
      })),
    },
  };
}

export async function readVirtualFile(
  args: Record<string, unknown>,
  deps: VirtualFileToolsDeps,
): Promise<AgentOutcome> {
  const { host, error, validateRawVirtualPath } = deps;
  const pathCheck = validateRawVirtualPath(args.path);
  if (!pathCheck.ok) {
    return error("invalid_edit", "Nothing was done.", [{ path: "path", message: pathCheck.message }]);
  }
  const lookupPath = pathCheck.normalized;

  if (lookupPath === VIRTUAL_CSS_PATH || lookupPath === VIRTUAL_THEME_PATH) {
    if (!host.getProjectStyles) {
      return error("internal", "Project styles are not available in this editor session.");
    }
    const { css, theme } = await host.getProjectStyles();
    if (lookupPath === VIRTUAL_CSS_PATH) {
      return {
        ok: true,
        result: {
          path: VIRTUAL_CSS_PATH,
          content: css,
          language: "css",
          readOnly: !host.canEditProject(),
        },
      };
    }
    return {
      ok: true,
      result: {
        path: VIRTUAL_THEME_PATH,
        content: generateThemeFile(theme),
        language: "typescript",
        readOnly: !host.canEditProject(),
      },
    };
  }

  if (lookupPath === VIRTUAL_INTERACTIONS_PATH) {
    const interactions = (await host.getInteractionsCode?.()) ?? null;
    if (!interactions) {
      return error("not_found", `File "${VIRTUAL_INTERACTIONS_PATH}" was not found on the open page.`);
    }
    return {
      ok: true,
      result: {
        path: VIRTUAL_INTERACTIONS_PATH,
        content: interactions,
        language: "typescript",
        readOnly: true,
      },
    };
  }

  if (!host.getWorkspacePages) {
    return error("internal", "Workspace pages are not available in this editor session.");
  }
  const pages = await host.getWorkspacePages();
  const files = buildVirtualFileTree(pages, {
    canEditElements: host.canEdit(),
    canEditProject: host.canEditProject(),
    hasInteractions: false,
  });
  const entry = findVirtualFileByPath(files, lookupPath);
  if (!entry || !entry.pageId) {
    return error("not_found", `File "${lookupPath}" was not found in the workspace.`);
  }
  if (entry.pageId !== host.getPageId()) {
    return error("page_not_open", "Switch to the target page first.", [{ path: "pageId", message: entry.pageId }]);
  }
  if (!host.isReady()) {
    return error("editor_not_ready", "The page is still loading. Try again in a moment.");
  }
  return {
    ok: true,
    result: {
      path: entry.path,
      content: await host.generateCode(),
      language: "typescript",
      readOnly: !host.canEdit(),
    },
  };
}

export async function writeVirtualFile(
  args: Record<string, unknown>,
  deps: VirtualFileToolsDeps,
): Promise<AgentOutcome> {
  const {
    host,
    maxCss,
    error,
    runtimeWarning,
    validateRawVirtualPath,
    buildCatalogFromSource,
    resolveAutoCreateComponents,
    applyCodeToOpenPage,
  } = deps;
  const pathCheck = validateRawVirtualPath(args.path);
  if (!pathCheck.ok) {
    return error("invalid_edit", "Nothing was applied.", [{ path: "path", message: pathCheck.message }]);
  }
  if (typeof args.content !== "string") {
    return error("invalid_edit", "Nothing was applied.", [{ path: "content", message: "content must be a string" }]);
  }
  const lookupPath = pathCheck.normalized;

  if (lookupPath === VIRTUAL_CSS_PATH) {
    if (!host.canEditProject()) {
      return error("forbidden", "The user cannot change this project's settings.");
    }
    if (args.content.length > maxCss) {
      return error("invalid_edit", "Nothing was applied.", [{ path: "content", message: `longer than ${maxCss} characters` }]);
    }
    const before = await host.setProjectStyle({ css: sanitizeProjectCss(args.content) });
    const summary = "custom CSS updated";
    host.notifyProjectChanged(summary, () => void host.setProjectStyle(before));
    return { ok: true, result: { path: VIRTUAL_CSS_PATH, updated: true } };
  }

  if (lookupPath === VIRTUAL_THEME_PATH) {
    if (!host.canEditProject()) {
      return error("forbidden", "The user cannot change this project's settings.");
    }
    const parsed = parseThemeFile(args.content);
    if (!parsed.ok) {
      const d = parsed.diagnostic;
      return error("invalid_edit", "Nothing was applied.", [{ path: `code:${d.line}:${d.column}`, message: d.message }]);
    }
    if (!host.getProjectStyles) {
      return error("internal", "Project styles are not available in this editor session.");
    }
    const currentStyles = await host.getProjectStyles();
    const patch: Record<string, unknown> = { ...parsed.theme };
    for (const key of Object.keys(currentStyles.theme)) {
      if (!Object.hasOwn(parsed.theme, key)) {
        patch[key] = null;
      }
    }
    const before = await host.setProjectStyle({ theme: patch });
    const summary = "theme updated";
    host.notifyProjectChanged(summary, () => void host.setProjectStyle(before));
    return { ok: true, result: { path: VIRTUAL_THEME_PATH, updated: true } };
  }

  if (lookupPath === VIRTUAL_INTERACTIONS_PATH) {
    return error("invalid_edit", "src/interactions.ts is read-only.");
  }

  if (!host.getWorkspacePages) {
    return error("internal", "Workspace pages are not available in this editor session.");
  }
  const pages = await host.getWorkspacePages();
  const files = buildVirtualFileTree(pages, {
    canEditElements: host.canEdit(),
    canEditProject: host.canEditProject(),
    hasInteractions: false,
  });
  const existing = findVirtualFileByPath(files, lookupPath);

  if (existing?.pageId) {
    if (existing.pageId !== host.getPageId()) {
      return error("page_not_open", "Switch to the target page first.", [{ path: "pageId", message: existing.pageId }]);
    }
    if (!host.isReady()) {
      return error("editor_not_ready", "The page is still loading. Try again in a moment.");
    }
    if (!host.canEdit()) {
      const why = host.whyNotEditable?.();
      return error(why?.code ?? "forbidden", why?.message ?? "The user has read-only access to this project.");
    }
    const applied = await applyCodeToOpenPage(
      existing.pageId,
      args.content,
      existing.kind === "component",
      args.autoCreateComponents,
    );
    if (!applied.ok) return applied.outcome;
    return {
      ok: true,
      result: {
        path: existing.path,
        pageId: existing.pageId,
        updated: true,
        ...(applied.createdComponents.length > 0 ? { createdComponents: applied.createdComponents } : {}),
        ...runtimeWarning(applied.runtimeError),
        ...(applied.fieldWarnings ? { fieldWarnings: applied.fieldWarnings } : {}),
        ...(applied.responsiveWarnings ? { responsiveWarnings: applied.responsiveWarnings } : {}),
      },
    };
  }

  if (!host.canCreatePages()) {
    return error("forbidden", "The user cannot create pages in this project.");
  }
  const parsedPath = parseNewVirtualFilePath(lookupPath);
  if (!parsedPath.ok) {
    return error("invalid_edit", "Nothing was applied.", [{ path: "path", message: parsedPath.message }]);
  }
  const normalizedPath = lookupPath;
  const source = await host.getComponents();
  const catalog = buildCatalogFromSource(source);

  if (parsedPath.kind === "component") {
    const parsed = parseCode(args.content, [], "$pending", {
      catalog,
      mode: "commit",
      isComponentPage: true,
      componentName: parsedPath.name,
    });
    if (!parsed.ok) {
      const d = parsed.diagnostic;
      return error("invalid_edit", "Nothing was applied.", [{ path: `code:${d.line}:${d.column}`, message: d.message }]);
    }
    if (parsed.elements.length !== 1 || !parsed.elements[0]) {
      return error("invalid_edit", "Nothing was applied.", [{ path: "code", message: "a component file must return exactly one root element" }]);
    }
    if (!host.createComponentFromTree) {
      return error("internal", "Component creation from code is not supported by this editor session.");
    }
    const created = await host.createComponentFromTree(parsedPath.name, parsed.elements[0]);
    let runtimeError: string | undefined;
    if (host.persistCodeRuntime) {
      try {
        const { compilePageRuntime } = await import("@/features/editor/lib/code/compileRuntime");
        const remappedRoot = created.nodeIds
          ? remapElementIds(parsed.elements[0], created.nodeIds)
          : parsed.elements[0];
        const runtime = compilePageRuntime(parsed.runtimePreamble, [remappedRoot]);
        if (!runtime.ok) {
          runtimeError = runtime.error;
        }
        host.persistCodeRuntime(
          created.id,
          runtime.ok
            ? toPersistedCodePreamble(parsed.preamble, runtime.compiledJs, runtime.program)
            : buildPersistOnCompileFailure(undefined, parsed.preamble),
        );
      } catch (err: unknown) {
        runtimeError = err instanceof Error ? err.message : "Could not compile component runtime.";
        host.persistCodeRuntime(
          created.id,
          buildPersistOnCompileFailure(undefined, parsed.preamble),
        );
      }
    }
    host.notifyProjectChanged(`Component "${parsedPath.name}" created`);
    return {
      ok: true,
      result: {
        path: normalizedPath,
        pageId: created.id,
        created: true,
        ...runtimeWarning(runtimeError),
      },
    };
  }

  if (!host.canEdit()) {
    const why = host.whyNotEditable?.();
    return error(why?.code ?? "editor_locked", why?.message ?? "Cannot edit the current page.");
  }
  const autoCreateCheck = await resolveAutoCreateComponents(args.autoCreateComponents);
  if (!autoCreateCheck.ok) return autoCreateCheck.outcome;
  const parsed = parseCode(args.content, [], "$pending", {
    catalog,
    mode: "commit",
    autoCreateComponents: autoCreateCheck.value,
  });
  if (!parsed.ok) {
    const d = parsed.diagnostic;
    return error("invalid_edit", "Nothing was applied.", [{ path: `code:${d.line}:${d.column}`, message: d.message }]);
  }
  const created = await host.createPage(parsedPath.name, {
    type: parsedPath.pageType,
    slug: parsedPath.slug,
  });
  host.notifyProjectChanged(`Page "${created.name}" created`);
  return {
    ok: true,
    result: {
      path: normalizedPath,
      pageId: created.id,
      created: true,
      needsApply: true,
    },
  };
}

export async function deleteVirtualFile(
  args: Record<string, unknown>,
  deps: VirtualFileToolsDeps,
): Promise<AgentOutcome> {
  const { host, error, validateRawVirtualPath } = deps;
  const pathCheck = validateRawVirtualPath(args.path);
  if (!pathCheck.ok) {
    return error("invalid_edit", "Nothing was done.", [{ path: "path", message: pathCheck.message }]);
  }
  if (args.force !== undefined && typeof args.force !== "boolean") {
    return error("invalid_edit", "Nothing was done.", [{ path: "force", message: "must be true or false" }]);
  }
  const lookupPath = pathCheck.normalized;
  if (
    lookupPath === VIRTUAL_CSS_PATH ||
    lookupPath === VIRTUAL_THEME_PATH ||
    lookupPath === VIRTUAL_INTERACTIONS_PATH
  ) {
    return error("invalid_edit", "Cannot delete a project configuration file.", [
      { path: "path", message: `${lookupPath} cannot be deleted` },
    ]);
  }
  const canDelete = host.canDeletePages?.() ?? host.canCreatePages();
  if (!canDelete) {
    return error("forbidden", "The user cannot delete pages in this project.");
  }
  if (!host.getWorkspacePages) {
    return error("internal", "Workspace pages are not available in this editor session.");
  }
  const pages = await host.getWorkspacePages();
  const files = buildVirtualFileTree(pages, {
    canEditElements: host.canEdit(),
    canEditProject: host.canEditProject(),
    hasInteractions: false,
  });
  const entry = findVirtualFileByPath(files, lookupPath);
  if (!entry || !entry.pageId || (entry.kind !== "page" && entry.kind !== "component")) {
    return error("not_found", `File "${lookupPath}" was not found in the workspace.`);
  }
  if (entry.kind === "page") {
    const routePages = files.filter((file) => file.kind === "page");
    if (routePages.length <= 1) {
      return error("invalid_edit", "Cannot delete the last remaining page in the project.", [
        { path: "path", message: "at least one page must remain" },
      ]);
    }
  }
  if (entry.kind === "component") {
    const source = await host.getComponents();
    const usages = usageCount(source.elements, entry.pageId);
    if (usages > 0 && args.force !== true) {
      return error(
        "invalid_edit",
        `Component "${entry.label}" is used ${usages} time${usages === 1 ? "" : "s"}. Pass force: true to delete it anyway.`,
        [{ path: "force", message: `used ${usages} time${usages === 1 ? "" : "s"}` }],
      );
    }
  }
  if (!host.deletePage) {
    return error("internal", "Page deletion is not supported by this editor session.");
  }
  if (entry.pageId === host.getPageId()) {
    const fallbackRoute = files.find(
      (file) => file.kind === "page" && file.pageId && file.pageId !== entry.pageId,
    );
    if (fallbackRoute?.pageId) {
      await host.openPage(fallbackRoute.pageId);
    }
  }
  await host.deletePage(entry.pageId);
  host.notifyProjectChanged(`Deleted "${entry.path}"`);
  return {
    ok: true,
    result: {
      path: entry.path,
      pageId: entry.pageId,
      deleted: true,
    },
  };
}
