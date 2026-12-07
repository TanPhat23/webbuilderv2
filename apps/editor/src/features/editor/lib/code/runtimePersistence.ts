import { isEqual } from "lodash-es";
import type { PersistedCodePreamble } from "@webbuilder/site-runtime/types/site";
import {
  CODE_PREAMBLE_VERSION,
  MAX_CODE_PREAMBLE_BYTES,
  codePreambleByteLength,
} from "@webbuilder/site-runtime/preview/codeRuntimeContract";
import type { PageProgram } from "@webbuilder/site-runtime/program/types";
import type { Page } from "@/features/pages";
import { emptyPreamble, isEmptyPreamble, type Preamble } from "./customCode";
import type { CodeDiagnostic } from "./parseCode";

/**
 * What the server stores for a page: the preamble, its compiled bindings and its program, or null
 * when there is none of them. The program is left out when it would push the whole past the cap.
 */
export function toPersistedCodePreamble(
  preamble: Preamble,
  compiledJs: string,
  program?: PageProgram,
): PersistedCodePreamble | null {
  if (isEmptyPreamble(preamble) && !compiledJs) return null;
  const persisted: PersistedCodePreamble = {
    version: CODE_PREAMBLE_VERSION,
    imports: preamble.imports,
    top: preamble.top,
    body: preamble.body,
    ...(compiledJs ? { compiledJs } : {}),
  };
  if (!program || !compiledJs) return persisted;
  const withProgram = { ...persisted, program };
  return codePreambleByteLength(withProgram) <= MAX_CODE_PREAMBLE_BYTES ? withProgram : persisted;
}

/** The page's stored code from the pages cache; undefined when the page or its code is not known. */
export function readPageCodePreamble(
  pages: readonly Page[] | undefined,
  pageId: string | undefined,
): PersistedCodePreamble | null | undefined {
  if (!pageId) return undefined;
  return pages?.find((page) => page.Id === pageId)?.CodePreamble;
}

/** True when the server has code source for the page; null, undefined and an all-blank preamble mean it has none. */
function hasServerSource(persisted: PersistedCodePreamble | null | undefined): persisted is PersistedCodePreamble {
  if (!persisted) return false;
  return !isEmptyPreamble({ imports: persisted.imports, top: persisted.top, body: persisted.body });
}

/** The server's preamble when it has source for the page, otherwise the copy kept in this browser. */
export function resolveInitialPreamble(
  persisted: PersistedCodePreamble | null | undefined,
  readStored: () => Preamble,
): Preamble {
  if (!hasServerSource(persisted)) return readStored();
  return { imports: persisted.imports, top: persisted.top, body: persisted.body };
}

/** A page's preamble from the pages cache (server copy first), falling back to the browser copy. */
export function resolvePagePreamble(
  pages: readonly Page[] | undefined,
  pageId: string | undefined,
  readStored: (pageId: string | undefined) => Preamble,
): Preamble {
  return resolveInitialPreamble(readPageCodePreamble(pages, pageId), () => readStored(pageId));
}

/**
 * What to store when the page's code parses but does not compile: the new source,
 * so it is never lost, with the last compiled code that worked, so the live site
 * keeps running it. No compiled code is stored when there never was any.
 */
export function buildPersistOnCompileFailure(
  current: PersistedCodePreamble | null | undefined,
  nextSource: Preamble,
): PersistedCodePreamble | null {
  return toPersistedCodePreamble(nextSource, current?.compiledJs ?? "", current?.program);
}

/** Where the editor's preamble came from, and whether the user has applied an edit since. */
export interface PreambleSync {
  /** True when the browser's copy was used because the server's was not loaded yet. */
  readonly fromStorage: boolean;
  readonly edited: boolean;
}

/**
 * The server's preamble to switch to once it arrives, or null to keep the current one.
 * Only an unedited browser-copy fallback is replaced, so edits are never clobbered.
 */
export function adoptServerPreamble(
  sync: PreambleSync,
  persisted: PersistedCodePreamble | null | undefined,
  current: Preamble,
): Preamble | null {
  if (!sync.fromStorage || sync.edited || !hasServerSource(persisted)) return null;
  const next = resolveInitialPreamble(persisted, emptyPreamble);
  return isEqual(next, current) ? null : next;
}

/** The sonner id shared by the code view and the CLI agent, so a failed save shows one toast. */
export const SAVE_FAILED_TOAST_ID = "page-code-save-failed";

/** Tracks a run of failed saves so the user is told once, not on every apply. */
export function nextSaveFailureStreak(
  failing: boolean,
  outcome: "saved" | "failed",
): { readonly notify: boolean; readonly failing: boolean } {
  if (outcome === "saved") return { notify: false, failing: false };
  return { notify: !failing, failing: true };
}

/** True when saving next would not change what the server has. */
export function sameCodePreamble(
  current: PersistedCodePreamble | null | undefined,
  next: PersistedCodePreamble | null,
): boolean {
  return isEqual(current ?? null, next);
}

/** The pages cache with one page's code replaced; a cleared preamble is stored as an explicit null. */
export function withPageCodePreamble(
  pages: Page[] | undefined,
  pageId: string,
  codePreamble: PersistedCodePreamble | null,
): Page[] | undefined {
  return pages?.map((page) => (page.Id === pageId ? { ...page, CodePreamble: codePreamble } : page));
}

/** A Monaco marker for code that parsed but cannot run live. Section lines differ from editor lines, so it sits on line 1. */
export function runtimeCompileDiagnostic(error: string): CodeDiagnostic {
  return { message: `This code cannot run live: ${error}`, line: 1, column: 1, endLine: 1, endColumn: 2 };
}
