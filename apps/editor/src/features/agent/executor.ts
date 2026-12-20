import { unknownFieldWarnings } from "@/features/editor/lib/code/collectionTypes";
// $WEB/src/features/agent/executor.ts
/**
 * Runs the CLI's tool calls inside this editor tab. The tab is the only writer:
 * it validates, checks permission, applies through one replaceTree call (one
 * undo step) and answers. Pure apart from the injected host.
 */
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import {
  buildComponentCatalog,
  type CatalogComponentInput,
  type ComponentCatalog,
} from "@/features/editor/lib/code/catalog";
import { normalizeVirtualPath } from "@/features/editor/lib/workspace/virtualFs";
import { applyEdits } from "./editOps";
import { collectResponsiveWarnings } from "./responsiveWarnings";
import type { AgentOutcome, AgentRequest } from "./protocol";
import {
  componentRoots, componentSetting, detach, usageCount, visitComponentTree,
} from "@webbuilder/site-runtime/projects/components";
import { elementUtils } from "@webbuilder/site-runtime/elements/lib/elementhelper";
import { buildElementTree } from "./readTree";
import { applyCodeToOpenPage, resolveAutoCreateComponents } from "./applyCodeToOpenPage";
import { runProjectTool } from "./projectToolRunner";
import {
  deleteVirtualFile,
  listVirtualFiles,
  readVirtualFile,
  writeVirtualFile,
  type VirtualFileToolsDeps,
} from "./virtualFileTools";
import type { AgentComponents, AgentHost } from "./types";

export type {
  AgentComponents,
  AgentHost,
  CreatedPageSummary,
  CreatePageOptions,
  ProjectStylePatch,
} from "./types";

const WRITE_TOOLS = new Set(["apply_edits", "set_code", "detach_component", "create_component"]);
const PROJECT_TOOLS = new Set(["open_page", "set_project_style", "create_page"]);
const MAX_CSS = 100_000;
const MAX_PAGE_NAME = 255;
const MAX_THEME_JSON = 20_000;
const REMEMBER = 50;

const error = (code: string, message: string, issues?: { path: string; message: string }[]): AgentOutcome => ({ ok: false, error: { code, message, ...(issues && { issues }) } });

/** Fields the code reads that its collections do not have; a hint for the CLI, never a failure. */
async function collectFieldWarnings(
  host: AgentHost,
  elements: readonly EditorElement[],
): Promise<{ fieldWarnings?: readonly string[] }> {
  if (!host.getCollectionSchemas) return {};
  try {
    const warnings = unknownFieldWarnings(elements, await host.getCollectionSchemas());
    return warnings.length > 0 ? { fieldWarnings: warnings } : {};
  } catch {
    return {};
  }
}

/** Tells the CLI that applied code will not run live, and why. */
function runtimeWarning(runtimeError: string | undefined): { runtimeWarning?: string } {
  return runtimeError ? { runtimeWarning: `The code was applied but cannot run live: ${runtimeError}` } : {};
}

function toRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = v;
  }
  return out;
}

function validateRawVirtualPath(
  raw: unknown,
): { readonly ok: true; readonly normalized: string } | { readonly ok: false; readonly message: string } {
  if (typeof raw !== "string" || !raw.trim()) {
    return { ok: false, message: "a file path is required" };
  }
  if (raw.includes("\0")) {
    return { ok: false, message: "File path must not contain null bytes" };
  }
  if (raw.length > 255) {
    return { ok: false, message: "File path must be 255 characters or fewer" };
  }
  const normalized = normalizeVirtualPath(raw);
  if (!normalized) {
    return { ok: false, message: "a file path is required" };
  }
  if (/^file:/i.test(normalized)) {
    return { ok: false, message: "File path must be relative (no file: URI)" };
  }
  if (normalized.startsWith("/")) {
    return { ok: false, message: "File path must be relative (no leading '/')" };
  }
  const segments = normalized.split("/");
  if (segments.some((seg) => seg === ".." || seg === ".")) {
    return { ok: false, message: "File path must not contain traversal segments" };
  }
  return { ok: true, normalized };
}

function buildCatalogFromSource(source: AgentComponents): ComponentCatalog {
  const roots = componentRoots(source);
  const catalogInputs: CatalogComponentInput[] = [];
  for (const cp of source.pages) {
    const root = roots.get(cp.id);
    if (root) catalogInputs.push({ pageId: cp.id, name: cp.name, root });
  }
  return buildComponentCatalog(catalogInputs);
}

export function createExecutor(host: AgentHost): (req: AgentRequest) => Promise<AgentOutcome> {
  const fieldWarningsFor = (elements: readonly EditorElement[]) => collectFieldWarnings(host, elements);
  // Requests can arrive twice (more than one API instance, a reconnect). The
  // first answer is the answer; applying twice would double the edit.
  const done = new Map<string, AgentOutcome>();
  const pending = new Map<string, Promise<AgentOutcome>>();
  const remember = (id: string, outcome: AgentOutcome): AgentOutcome => {
    done.set(id, outcome);
    if (done.size > REMEMBER) done.delete(done.keys().next().value as string);
    return outcome;
  };

  const applyCodeDeps = {
    host,
    error,
    buildCatalogFromSource,
    fieldWarningsFor,
  };

  const projectToolDeps = {
    host,
    maxCss: MAX_CSS,
    maxPageName: MAX_PAGE_NAME,
    maxThemeJson: MAX_THEME_JSON,
    error,
    toRecord,
  };

  const virtualFileDeps: VirtualFileToolsDeps = {
    host,
    maxCss: MAX_CSS,
    error,
    runtimeWarning,
    validateRawVirtualPath,
    buildCatalogFromSource,
    resolveAutoCreateComponents: (override) =>
      resolveAutoCreateComponents(override, { host, error }),
    applyCodeToOpenPage: (pageId, code, isCompPageOverride, autoCreateOverride) =>
      applyCodeToOpenPage(pageId, code, applyCodeDeps, isCompPageOverride, autoCreateOverride),
  };

  async function createComponent(args: Record<string, unknown>): Promise<AgentOutcome> {
    if (!host.canCreatePages()) return error("forbidden", "The user cannot create pages in this project.");
    const name = typeof args.name === "string" ? args.name.trim() : "";
    if (!name || name.length > MAX_PAGE_NAME) return error("invalid_edit", "Nothing was done.", [{ path: "name", message: "must be 1 to 255 characters" }]);
    const from = args.fromElementId;
    if (from !== undefined && (typeof from !== "string" || !elementUtils.findById(host.getElements(), from))) {
      return error("invalid_edit", "Nothing was done.", [{ path: "fromElementId", message: "must identify an element on the open page" }]);
    }
    const result = await host.createComponent(name, from);
    if (from) host.notifyChanged(`Component "${name}" created`);
    else host.notifyProjectChanged(`Component "${name}" created`);
    return { ok: true, result };
  }

  async function run(req: AgentRequest): Promise<AgentOutcome> {
    host.flushPlayback?.();
    const args = toRecord(req.args);
    if (req.tool === "list_files") return listVirtualFiles(virtualFileDeps);
    if (req.tool === "read_file") return readVirtualFile(args, virtualFileDeps);
    if (req.tool === "write_file") return writeVirtualFile(args, virtualFileDeps);
    if (req.tool === "delete_file") return deleteVirtualFile(args, virtualFileDeps);
    if (PROJECT_TOOLS.has(req.tool)) return runProjectTool(req, projectToolDeps);
    if (req.tool === "list_components") {
      const source = await host.getComponents();
      const roots = componentRoots(source);
      return { ok: true, result: { components: source.pages.map(({ id, name }) => {
        const root = roots.get(id);
        return { id, name, usage: usageCount(source.elements, id), root: root ? {
          id: root.id, type: root.type, ...(root.name && { name: root.name }), ...(root.content && { content: root.content }),
        } : null };
      }) } };
    }
    if (req.tool === "create_component" && args.fromElementId === undefined) {
      return createComponent(args);
    }
    const pageId = host.getPageId();
    if (req.pageId && pageId !== req.pageId) {
      return error("page_not_open", `Page ${req.pageId} is not the page open in the builder. Ask the user to open it, then try again.`);
    }
    if (!pageId) return error("page_not_open", "No page is open in the builder.");
    if (!host.isReady()) return error("editor_not_ready", "The page is still loading. Try again in a moment.");
    if (WRITE_TOOLS.has(req.tool) && !host.canEdit()) {
      const why = host.whyNotEditable?.();
      return error(why?.code ?? "forbidden", why?.message ?? "The user has read-only access to this project.");
    }
    switch (req.tool) {
      case "get_selection": {
        const id = host.getSelectedId();
        const found: { id: string; type: string; name?: string; content?: string }[] = [];
        const visit = (list: EditorElement[]) => {
          for (const e of list) {
            const r = e as unknown as { id: string; type: string; name?: string; content?: string; elements?: EditorElement[] };
            if (r.id === id) found.push({ id: r.id, type: r.type, name: r.name, content: r.content });
            if (r.elements) visit(r.elements);
          }
        };
        visit(host.getElements());
        return { ok: true, result: { elements: found } };
      }
      case "get_page": {
        let hasComponents = false;
        const elements = host.getElements();
        visitComponentTree(elements, (element) => { if (componentSetting(element)) hasComponents = true; });
        const names = hasComponents ? new Map((await host.getComponents()).pages.map(({ id, name }) => [id, name])) : undefined;
        return { ok: true, result: { pageId, source: "editor", elements: buildElementTree(elements, names) } };
      }
      case "create_component":
        return createComponent(args);
      case "detach_component": {
        const id = args.elementId;
        const source = await host.getComponents();
        if (host.getPageId() !== pageId || !host.isReady()) return error("page_not_open", "The open page changed.");
        if (!host.canEdit()) return error("forbidden", "The open page is no longer editable.");
        const tree = host.getElements();
        const element = typeof id === "string" && elementUtils.findById(tree, id);
        if (!element || !componentSetting(element)) return error("invalid_edit", "Select a component instance.", [{ path: "elementId", message: "must identify a component instance" }]);
        const local = detach(element, source.elements, source.pageIds);
        const next = elementUtils.mapUpdateById(tree, element.id, () => local);
        if (host.playTreeChange) {
          host.playTreeChange(tree, next, "Component detached");
        } else {
          host.replaceTree(next);
          host.notifyChanged("Component detached");
        }
        return { ok: true, result: { elementId: local.id } };
      }
      case "get_code":
        return { ok: true, result: { code: await host.generateCode() } };
      case "apply_edits": {
        const source = await host.getComponents();
        if (host.getPageId() !== pageId || !host.isReady()) return error("page_not_open", "The open page changed.");
        if (!host.canEdit()) return error("forbidden", "The open page is no longer editable.");
        const before = host.getElements();
        const result = applyEdits(before, args.operations, pageId, source);
        if (!result.ok) return error("invalid_edit", "Nothing was applied.", result.issues);
        const summary = `${result.changes} change${result.changes === 1 ? "" : "s"}`;
        if (host.playTreeChange) {
          host.playTreeChange(before, result.elements, summary);
        } else {
          host.replaceTree(result.elements);
          host.notifyChanged(summary);
        }
        const responsiveWarnings = collectResponsiveWarnings(result.elements);
        return {
          ok: true,
          result: {
            summary,
            created: result.created,
            ...(responsiveWarnings.length > 0 ? { responsiveWarnings } : {}),
          },
        };
      }
      case "set_code": {
        if (typeof args.code !== "string") return error("invalid_edit", "Nothing was applied.", [{ path: "code", message: "the code is empty" }]);
        const applied = await applyCodeToOpenPage(pageId, args.code, applyCodeDeps, undefined, args.autoCreateComponents);
        if (!applied.ok) return applied.outcome;
        return {
          ok: true,
          result: {
            summary: "code applied",
            ...(applied.createdComponents.length > 0
              ? { createdComponents: applied.createdComponents }
              : {}),
            ...runtimeWarning(applied.runtimeError),
            ...(applied.fieldWarnings ? { fieldWarnings: applied.fieldWarnings } : {}),
            ...(applied.responsiveWarnings ? { responsiveWarnings: applied.responsiveWarnings } : {}),
          },
        };
      }
      default:
        return error("unknown_tool", `Unknown tool "${req.tool}".`);
    }
  }

  return async (req: AgentRequest): Promise<AgentOutcome> => {
    const seen = done.get(req.requestId);
    if (seen) return seen;
    const inFlight = pending.get(req.requestId);
    if (inFlight) return inFlight;
    const reply = run(req)
      .catch((err) => error("internal", err instanceof Error ? err.message : "The editor failed to run the tool."))
      .then((outcome) => remember(req.requestId, outcome))
      .finally(() => { pending.delete(req.requestId); });
    pending.set(req.requestId, reply);
    return reply;
  };
}
