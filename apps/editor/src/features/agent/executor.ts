import type { CollectionSchema } from "@webbuilder/site-runtime/preview/collectionSchema";
import { unknownFieldWarnings } from "@/features/editor/lib/code/collectionTypes";
// $WEB/src/features/agent/executor.ts
/**
 * Runs the CLI's tool calls inside this editor tab. The tab is the only writer:
 * it validates, checks permission, applies through one replaceTree call (one
 * undo step) and answers. Pure apart from the injected host.
 */
import { isEqual } from "lodash-es";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import {
  buildComponentCatalog,
  type CatalogComponentInput,
  type ComponentCatalog,
} from "@/features/editor/lib/code/catalog";
import {
  bindExtractedComponentInstances,
  parseCode,
} from "@/features/editor/lib/code/parseCode";
import type { Preamble } from "@/features/editor/lib/code/customCode";
import { buildPersistOnCompileFailure, toPersistedCodePreamble } from "@/features/editor/lib/code/runtimePersistence";
import type { PersistedCodePreamble } from "@webbuilder/site-runtime/types/site";
import { generateThemeFile, parseThemeFile } from "@/features/editor/lib/workspace/themeFile";
import {
  buildVirtualFileTree,
  findVirtualFileByPath,
  normalizeVirtualPath,
  parseNewVirtualFilePath,
  VIRTUAL_CSS_PATH,
  VIRTUAL_INTERACTIONS_PATH,
  VIRTUAL_THEME_PATH,
  type WorkspacePageSummary,
} from "@/features/editor/lib/workspace/virtualFs";
import { applyEdits } from "./editOps";
import { collectResponsiveWarnings } from "./responsiveWarnings";
import { sanitizeProjectCss } from "@webbuilder/site-runtime/projects/project-css";
import {
  findColorPreset,
  PRESET_COLORS,
  validateThemePatchObject,
} from "@/features/projects/lib/theme-tokens";
import type { AgentOutcome, AgentRequest } from "./protocol";
import {
  componentRoots, componentSetting, detach, usageCount, visitComponentTree,
  type ComponentSource,
} from "@webbuilder/site-runtime/projects/components";
import { elementUtils } from "@webbuilder/site-runtime/elements/lib/elementhelper";
import { validatePageSlugPattern } from "@webbuilder/site-runtime/routing";
import { buildElementTree } from "./readTree";

/** A change to the project's shared styling and codegen flags. A null theme value removes that key. */
export interface ProjectStylePatch {
  css?: string;
  theme?: Record<string, unknown>;
  autoCreateComponents?: boolean;
}

export interface CreatePageOptions {
  readonly type?: "sp" | "dp";
  readonly slug?: string;
  readonly contentTypeId?: string;
  readonly requireAuth?: boolean;
  readonly allowedRoles?: readonly string[];
}

export interface CreatedPageSummary {
  readonly id: string;
  readonly name: string;
  readonly slug?: string;
  readonly type?: string;
  readonly contentTypeId?: string | null;
  readonly requireAuth?: boolean;
  readonly allowedRoles?: readonly string[];
}

interface AgentComponents extends ComponentSource {
  pages: { id: string; name: string }[];
}

export interface AgentHost {
  isComponentPage?(): boolean;
  getComponents(): Promise<AgentComponents>;
  createComponent(name: string, fromElementId?: string): Promise<{ id: string; name: string; rootId?: string }>;
  /** nodeIds maps the given tree's ids to the saved master's, when the host saves a copy under new ids. */
  createComponentFromTree?(
    name: string,
    root: EditorElement,
  ): Promise<{ id: string; name: string; rootId: string; nodeIds?: ReadonlyMap<string, string> }>;
  deleteComponentMaster?(pageId: string): Promise<void>;
  getElements(): EditorElement[];
  getPageId(): string | undefined;
  /** False while a page is loading or syncing, so the tree is not yet the page's. */
  isReady(): boolean;
  canEdit(): boolean;
  /** Why canEdit is false, in words the CLI can pass on; shown instead of a generic refusal. */
  whyNotEditable?(): { code: string; message: string } | undefined;
  canEditProject(): boolean;
  canCreatePages(): boolean;
  canDeletePages?(): boolean;
  getWorkspacePages?(): Promise<readonly WorkspacePageSummary[]>;
  getProjectStyles?(): Promise<{ readonly css: string; readonly theme: Record<string, unknown> }>;
  getAutoCreateComponents?(): Promise<boolean>;
  getInteractionsCode?(): Promise<string | null>;
  /** Creates an empty page in this project. */
  createPage(name: string, options?: CreatePageOptions): Promise<CreatedPageSummary>;
  deletePage?(pageId: string): Promise<void>;
  /** Switches the builder to another page of this project; false if the project has no such page. */
  openPage(pageId: string): Promise<boolean>;
  /** Applies the patch and returns the patch that restores what it replaced. */
  setProjectStyle(patch: ProjectStylePatch): Promise<ProjectStylePatch>;
  notifyProjectChanged(summary: string, undo?: () => void): void;
  /** One call is one undo step. */
  replaceTree(next: EditorElement[]): void;
  /** Play a gradual tree change (1 undo step) and notify on completion. */
  playTreeChange?(
    before: EditorElement[],
    next: EditorElement[],
    summary: string,
  ): void;
  /** Synchronously flush any in-flight gradual playback before reading or mutating. */
  flushPlayback?(): void;
  getSelectedId(): string | undefined;
  generateCode(): Promise<string>;
  getPreamble(): Preamble;
  setPreamble(next: Preamble): void;
  /** Saves the page's compiled code to the server so Preview and the live site run it; null clears it. */
  persistCodeRuntime?(pageId: string, codePreamble: PersistedCodePreamble | null): void;
  /** The page's stored code, so code that cannot run keeps the last compiled version; undefined when not known. */
  getPersistedCode?(pageId: string): PersistedCodePreamble | null | undefined;
  /** After a successful write: for the toast and the status badge. */
  notifyChanged(summary: string): void;
  /** The project's collections and their fields, to check what page code reads from them. */
  getCollectionSchemas?(): Promise<readonly CollectionSchema[]>;
}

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
  const remember = (id: string, outcome: AgentOutcome) => {
    done.set(id, outcome);
    if (done.size > REMEMBER) done.delete(done.keys().next().value as string);
    return outcome;
  };

  /** Tools about the project, not the open page: they work whichever page is open. */
  async function runProjectTool(req: AgentRequest): Promise<AgentOutcome> {
    const args = toRecord(req.args);
    if (req.tool === "create_page") {
      if (!host.canCreatePages()) return error("forbidden", "The user cannot create pages in this project.");
      const name = typeof args.name === "string" ? args.name.trim() : "";
      if (!name) return error("invalid_edit", "Nothing was done.", [{ path: "name", message: "a page name is required" }]);
      if (name.length > MAX_PAGE_NAME) return error("invalid_edit", "Nothing was done.", [{ path: "name", message: `longer than ${MAX_PAGE_NAME} characters` }]);
      if (args.open !== undefined && typeof args.open !== "boolean") return error("invalid_edit", "Nothing was done.", [{ path: "open", message: "must be true or false" }]);

      let pageType: "sp" | "dp" | undefined;
      if (args.type !== undefined) {
        if (args.type !== "sp" && args.type !== "dp") {
          return error("invalid_edit", "Nothing was done.", [{ path: "type", message: "must be 'sp' or 'dp'" }]);
        }
        pageType = args.type;
      }
      const isDynamic = pageType === "dp";

      let normalizedSlug: string | undefined;
      if (args.slug !== undefined) {
        if (typeof args.slug !== "string") {
          return error("invalid_edit", "Nothing was done.", [{ path: "slug", message: "must be a string" }]);
        }
        if (args.slug.trim().length > 0) {
          const checked = validatePageSlugPattern(args.slug, isDynamic);
          if (!checked.valid) {
            return error("invalid_edit", "Nothing was done.", [{ path: "slug", message: checked.error }]);
          }
          normalizedSlug = checked.normalized;
        }
      }

      let contentTypeId: string | undefined;
      if (args.contentTypeId !== undefined) {
        if (typeof args.contentTypeId !== "string") {
          return error("invalid_edit", "Nothing was done.", [{ path: "contentTypeId", message: "must be a string" }]);
        }
        const trimmedCt = args.contentTypeId.trim();
        if (trimmedCt.length > 0) {
          if (!isDynamic) {
            return error("invalid_edit", "Nothing was done.", [{ path: "contentTypeId", message: "binding a collection requires type 'dp'" }]);
          }
          if (trimmedCt.length > MAX_PAGE_NAME) {
            return error("invalid_edit", "Nothing was done.", [{ path: "contentTypeId", message: `longer than ${MAX_PAGE_NAME} characters` }]);
          }
          contentTypeId = trimmedCt;
        }
      }

      let requireAuth: boolean | undefined;
      if (args.requireAuth !== undefined) {
        if (typeof args.requireAuth !== "boolean") {
          return error("invalid_edit", "Nothing was done.", [{ path: "requireAuth", message: "must be true or false" }]);
        }
        requireAuth = args.requireAuth;
      }

      let allowedRoles: string[] | undefined;
      if (args.allowedRoles !== undefined) {
        if (!Array.isArray(args.allowedRoles) || args.allowedRoles.some((r) => typeof r !== "string" || !r.trim())) {
          return error("invalid_edit", "Nothing was done.", [{ path: "allowedRoles", message: "must be an array of non-empty role names" }]);
        }
        allowedRoles = [...new Set(args.allowedRoles.map((r) => r.trim().toLowerCase()))].slice(0, 20);
        if (allowedRoles.length > 0 && requireAuth === undefined) {
          requireAuth = true;
        }
      }

      const options: CreatePageOptions | undefined =
        pageType !== undefined ||
        normalizedSlug !== undefined ||
        contentTypeId !== undefined ||
        requireAuth !== undefined ||
        allowedRoles !== undefined
          ? {
              ...(pageType !== undefined ? { type: pageType } : {}),
              ...(normalizedSlug !== undefined ? { slug: normalizedSlug } : {}),
              ...(contentTypeId !== undefined ? { contentTypeId } : {}),
              ...(requireAuth !== undefined ? { requireAuth } : {}),
              ...(allowedRoles !== undefined ? { allowedRoles } : {}),
            }
          : undefined;

      const page = options
        ? await host.createPage(name, options)
        : await host.createPage(name);
      host.notifyProjectChanged(`Page "${page.name}" created`);
      const opened = args.open === true && (await host.openPage(page.id));
      return {
        ok: true,
        result: {
          pageId: page.id,
          name: page.name,
          ...(page.slug !== undefined ? { slug: page.slug } : {}),
          ...(page.type !== undefined ? { type: page.type } : {}),
          ...(page.contentTypeId ? { contentTypeId: page.contentTypeId } : {}),
          ...(page.requireAuth ? { requireAuth: true } : {}),
          ...(page.allowedRoles && page.allowedRoles.length > 0 ? { allowedRoles: page.allowedRoles } : {}),
          opened,
          note: opened
            ? "The editor is loading the new page. If the next call says editor_not_ready or no_editor_session, wait a moment and retry."
            : "The page is empty. Call open_page to work on it.",
        },
      };
    }
    if (req.tool === "open_page") {
      if (typeof args.pageId !== "string" || !args.pageId) return error("invalid_edit", "Nothing was done.", [{ path: "pageId", message: "a page id is required" }]);
      if (host.getPageId() === args.pageId) return { ok: true, result: { pageId: args.pageId, alreadyOpen: true } };
      if (!(await host.openPage(args.pageId))) return error("page_not_found", `This project has no page ${args.pageId}. Use list_pages.`);
      // The editor reloads for the new page, so the next call can briefly answer editor_not_ready.
      return { ok: true, result: { pageId: args.pageId, opened: true, note: "The editor is loading the page. If the next call says editor_not_ready or no_editor_session, wait a moment and retry." } };
    }
    // set_project_style
    if (!host.canEditProject()) return error("forbidden", "The user cannot change this project's settings.");
    const patch: ProjectStylePatch = {};
    let mergedTheme: Record<string, unknown> | undefined;

    if (args.css !== undefined) {
      if (typeof args.css !== "string") return error("invalid_edit", "Nothing was applied.", [{ path: "css", message: "must be a string" }]);
      if (args.css.length > MAX_CSS) return error("invalid_edit", "Nothing was applied.", [{ path: "css", message: `longer than ${MAX_CSS} characters` }]);
      patch.css = sanitizeProjectCss(args.css);
    }

    if (args.preset !== undefined) {
      if (typeof args.preset !== "string") {
        return error("invalid_edit", "Nothing was applied.", [{ path: "preset", message: "must be a preset name string" }]);
      }
      const preset = findColorPreset(args.preset);
      if (!preset) {
        const available = PRESET_COLORS.map((p) => p.name).join(", ");
        return error("invalid_edit", "Nothing was applied.", [{ path: "preset", message: `unknown preset "${args.preset}". Available: ${available}` }]);
      }
      mergedTheme = { ...preset.colors };
    }

    if (args.theme !== undefined) {
      const t = args.theme;
      if (typeof t !== "object" || t === null || Array.isArray(t)) return error("invalid_edit", "Nothing was applied.", [{ path: "theme", message: "must be an object" }]);
      if (JSON.stringify(t).length > MAX_THEME_JSON) return error("invalid_edit", "Nothing was applied.", [{ path: "theme", message: "too large" }]);
      const themeRecord = t as Record<string, unknown>;
      const issues = validateThemePatchObject(themeRecord, "theme");
      if (issues.length > 0) return error("invalid_edit", "Nothing was applied.", issues);
      mergedTheme = { ...(mergedTheme ?? {}), ...themeRecord };
    }

    if (args.autoCreateComponents !== undefined) {
      if (typeof args.autoCreateComponents !== "boolean") {
        return error("invalid_edit", "Nothing was applied.", [{ path: "autoCreateComponents", message: "must be true or false" }]);
      }
      patch.autoCreateComponents = args.autoCreateComponents;
    }

    if (mergedTheme !== undefined) {
      patch.theme = mergedTheme;
    }

    if (patch.css === undefined && patch.theme === undefined && patch.autoCreateComponents === undefined) {
      return error("invalid_edit", "Nothing was applied.", [{ path: "css", message: "send css, theme, preset, autoCreateComponents or a combination" }]);
    }
    const before = await host.setProjectStyle(patch);
    const summary = [
      patch.css !== undefined && "custom CSS",
      patch.theme && "theme",
      patch.autoCreateComponents !== undefined && `auto-create components ${patch.autoCreateComponents ? "enabled" : "disabled"}`,
    ].filter(Boolean).join(" and ") + " updated";
    host.notifyProjectChanged(summary, () => void host.setProjectStyle(before));
    return {
      ok: true,
      result: {
        summary,
        previousCss: before.css ?? "",
        ...(patch.autoCreateComponents !== undefined ? { autoCreateComponents: patch.autoCreateComponents } : {}),
      },
    };
  }

  async function resolveAutoCreateComponents(
    override: unknown,
  ): Promise<{ readonly ok: true; readonly value: boolean } | { readonly ok: false; readonly outcome: AgentOutcome }> {
    if (override !== undefined) {
      if (typeof override !== "boolean") {
        return {
          ok: false,
          outcome: error("invalid_edit", "Nothing was applied.", [{ path: "autoCreateComponents", message: "must be true or false" }]),
        };
      }
      return { ok: true, value: override };
    }
    return { ok: true, value: (await host.getAutoCreateComponents?.()) ?? true };
  }

  async function applyCodeToOpenPage(
    pageId: string,
    code: string,
    isCompPageOverride?: boolean,
    autoCreateOverride?: unknown,
  ): Promise<
    | { readonly ok: true; readonly createdComponents: readonly string[]; readonly runtimeError?: string; readonly fieldWarnings?: readonly string[]; readonly responsiveWarnings?: readonly string[] }
    | { readonly ok: false; readonly outcome: AgentOutcome }
  > {
    if (!code) {
      return { ok: false, outcome: error("invalid_edit", "Nothing was applied.", [{ path: "code", message: "the code is empty" }]) };
    }
    const autoCreateCheck = await resolveAutoCreateComponents(autoCreateOverride);
    if (!autoCreateCheck.ok) return autoCreateCheck;
    const source = await host.getComponents();
    if (host.getPageId() !== pageId || !host.isReady()) {
      return { ok: false, outcome: error("page_not_open", "The open page changed.") };
    }
    if (!host.canEdit()) {
      return { ok: false, outcome: error("forbidden", "The open page is no longer editable.") };
    }
    const before = host.getElements();
    const catalog = buildCatalogFromSource(source);
    const isCompPage = isCompPageOverride ?? (host.isComponentPage?.() ?? false);
    const currentComponentName = isCompPage
      ? source.pages.find((cp) => cp.id === pageId)?.name
      : undefined;
    const parsed = parseCode(code, before, pageId, {
      catalog,
      mode: "commit",
      autoCreateComponents: autoCreateCheck.value,
      isComponentPage: isCompPage,
      componentName: currentComponentName,
    });
    if (!parsed.ok) {
      const d = parsed.diagnostic;
      return {
        ok: false,
        outcome: error("invalid_edit", "Nothing was applied.", [{ path: `code:${d.line}:${d.column}`, message: d.message }]),
      };
    }
    if (isCompPage && parsed.elements.length > 1) {
      return {
        ok: false,
        outcome: error("invalid_edit", "Nothing was applied.", [{ path: "code", message: "a component page can have only one root" }]),
      };
    }
    // Babel loads on first use, so it stays out of the editor's initial chunk. Load it before changing
    // anything: in a tab opened before a deploy the chunk is gone, and a half-applied page is worse than none.
    let compilePageRuntime: (typeof import("@/features/editor/lib/code/compileRuntime"))["compilePageRuntime"];
    try {
      ({ compilePageRuntime } = await import("@/features/editor/lib/code/compileRuntime"));
    } catch {
      return {
        ok: false,
        outcome: error(
          "editor_outdated",
          "Nothing was applied: the editor was updated since this tab was opened. Ask the user to reload the editor tab, then try again.",
        ),
      };
    }
    if (host.getPageId() !== pageId || !host.isReady()) {
      return { ok: false, outcome: error("page_not_open", "The open page changed.") };
    }
    if (!host.canEdit()) {
      return { ok: false, outcome: error("forbidden", "The open page is no longer editable.") };
    }
    let finalElements = parsed.elements;
    if (parsed.extractedComponents.length > 0) {
      if (!host.canCreatePages()) {
        return { ok: false, outcome: error("forbidden", "The user cannot create components in this project.") };
      }
      if (!host.createComponentFromTree) {
        return { ok: false, outcome: error("internal", "Component creation from code is not supported by this editor session.") };
      }
      const createdIds: string[] = [];
      const createdMap = new Map<string, { pageId: string; rootId: string; nodeIds?: ReadonlyMap<string, string> }>();
      try {
        for (const spec of parsed.extractedComponents) {
          const created = await host.createComponentFromTree(spec.name, spec.root);
          createdIds.push(created.id);
          createdMap.set(spec.pascalName, { pageId: created.id, rootId: created.rootId, nodeIds: created.nodeIds });
        }
      } catch (err) {
        await Promise.allSettled(
          createdIds.map((cid) => host.deleteComponentMaster?.(cid) ?? Promise.resolve()),
        );
        return {
          ok: false,
          outcome: error("internal", err instanceof Error ? err.message : "Failed to create component master."),
        };
      }
      if (host.getPageId() !== pageId || !host.isReady() || !host.canEdit()) {
        await Promise.allSettled(
          createdIds.map((cid) => host.deleteComponentMaster?.(cid) ?? Promise.resolve()),
        );
        return {
          ok: false,
          outcome: host.getPageId() !== pageId || !host.isReady()
            ? error("page_not_open", "The open page changed.")
            : error("forbidden", "The open page is no longer editable."),
        };
      }
      finalElements = bindExtractedComponentInstances(parsed.elements, parsed.pendingInstances, createdMap);
    }
    if (!isEqual(parsed.preamble, host.getPreamble())) host.setPreamble(parsed.preamble);
    if (host.playTreeChange) {
      host.playTreeChange(before, finalElements, "code updated");
    } else {
      host.replaceTree(finalElements);
      host.notifyChanged("code updated");
    }
    const runtime = compilePageRuntime(parsed.runtimePreamble, finalElements);
    // Code that cannot run still saves its source, with the last compiled code that worked, as the code view does.
    host.persistCodeRuntime?.(
      pageId,
      runtime.ok
        ? toPersistedCodePreamble(parsed.preamble, runtime.compiledJs, runtime.program)
        : buildPersistOnCompileFailure(host.getPersistedCode?.(pageId), parsed.preamble),
    );
    const responsiveWarnings = collectResponsiveWarnings(finalElements);
    return {
      ok: true,
      createdComponents: parsed.extractedComponents.map((c) => c.name),
      ...(runtime.ok ? {} : { runtimeError: runtime.error }),
      ...(await fieldWarningsFor(finalElements)),
      ...(responsiveWarnings.length > 0 ? { responsiveWarnings } : {}),
    };
  }

  async function listVirtualFiles(): Promise<AgentOutcome> {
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

  async function readVirtualFile(args: Record<string, unknown>): Promise<AgentOutcome> {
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

  async function writeVirtualFile(args: Record<string, unknown>): Promise<AgentOutcome> {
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
      if (args.content.length > MAX_CSS) {
        return error("invalid_edit", "Nothing was applied.", [{ path: "content", message: `longer than ${MAX_CSS} characters` }]);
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
      host.notifyProjectChanged(`Component "${parsedPath.name}" created`);
      return {
        ok: true,
        result: {
          path: normalizedPath,
          pageId: created.id,
          created: true,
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

  async function deleteVirtualFile(args: Record<string, unknown>): Promise<AgentOutcome> {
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
    if (req.tool === "list_files") return listVirtualFiles();
    if (req.tool === "read_file") return readVirtualFile(args);
    if (req.tool === "write_file") return writeVirtualFile(args);
    if (req.tool === "delete_file") return deleteVirtualFile(args);
    if (PROJECT_TOOLS.has(req.tool)) return runProjectTool(req);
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
        const applied = await applyCodeToOpenPage(pageId, args.code, undefined, args.autoCreateComponents);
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
