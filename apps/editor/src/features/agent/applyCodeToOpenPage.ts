import { isEqual } from "lodash-es";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import type { ComponentCatalog } from "@/features/editor/lib/code/catalog";
import {
  bindExtractedComponentInstances,
  parseCode,
} from "@/features/editor/lib/code/parseCode";
import {
  buildPersistOnCompileFailure,
  toPersistedCodePreamble,
} from "@/features/editor/lib/code/runtimePersistence";
import { collectResponsiveWarnings } from "./responsiveWarnings";
import type { AgentComponents, AgentHost } from "./types";
import type { AgentOutcome } from "./protocol";

export interface ApplyCodeDeps {
  readonly host: AgentHost;
  readonly error: (
    code: string,
    message: string,
    issues?: { path: string; message: string }[],
  ) => AgentOutcome;
  readonly buildCatalogFromSource: (source: AgentComponents) => ComponentCatalog;
  readonly fieldWarningsFor: (
    elements: readonly EditorElement[],
  ) => Promise<{ fieldWarnings?: readonly string[] }>;
}

export type ResolveAutoCreateResult =
  | { readonly ok: true; readonly value: boolean }
  | { readonly ok: false; readonly outcome: AgentOutcome };

export type ApplyCodeResult =
  | {
      readonly ok: true;
      readonly createdComponents: readonly string[];
      readonly runtimeError?: string;
      readonly fieldWarnings?: readonly string[];
      readonly responsiveWarnings?: readonly string[];
    }
  | { readonly ok: false; readonly outcome: AgentOutcome };

export async function resolveAutoCreateComponents(
  override: unknown,
  deps: Pick<ApplyCodeDeps, "host" | "error">,
): Promise<ResolveAutoCreateResult> {
  const { host, error } = deps;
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

export async function applyCodeToOpenPage(
  pageId: string,
  code: string,
  deps: ApplyCodeDeps,
  isCompPageOverride?: boolean,
  autoCreateOverride?: unknown,
): Promise<ApplyCodeResult> {
  const { host, error, buildCatalogFromSource, fieldWarningsFor } = deps;
  if (!code) {
    return { ok: false, outcome: error("invalid_edit", "Nothing was applied.", [{ path: "code", message: "the code is empty" }]) };
  }
  const autoCreateCheck = await resolveAutoCreateComponents(autoCreateOverride, { host, error });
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
  const runtime = compilePageRuntime(parsed.runtimePreamble, finalElements);
  // Defer persisting compiled bindings until finalElements are committed to the tree so
  // page.codePreamble can never reference element IDs that were never flushed/saved.
  const persistRuntime = (): void => {
    host.persistCodeRuntime?.(
      pageId,
      runtime.ok
        ? toPersistedCodePreamble(parsed.preamble, runtime.compiledJs, runtime.program)
        : buildPersistOnCompileFailure(host.getPersistedCode?.(pageId), parsed.preamble),
    );
  };
  if (host.playTreeChange) {
    host.playTreeChange(before, finalElements, "code updated", persistRuntime);
  } else {
    host.replaceTree(finalElements);
    persistRuntime();
    host.notifyChanged("code updated");
  }
  const responsiveWarnings = collectResponsiveWarnings(finalElements);
  return {
    ok: true,
    createdComponents: parsed.extractedComponents.map((c) => c.name),
    ...(runtime.ok ? {} : { runtimeError: runtime.error }),
    ...(await fieldWarningsFor(finalElements)),
    ...(responsiveWarnings.length > 0 ? { responsiveWarnings } : {}),
  };
}
