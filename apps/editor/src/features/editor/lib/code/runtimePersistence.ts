import { isEqual } from "lodash-es";
import type { PersistedCodePreamble } from "@webbuilder/site-runtime/types/site";
import { CODE_PREAMBLE_VERSION } from "@webbuilder/site-runtime/preview/codeRuntimeContract";
import type { Page } from "@/features/pages";
import { emptyPreamble, isEmptyPreamble, type Preamble } from "./customCode";
import type { CodeDiagnostic } from "./parseCode";

/** What the server stores for a page: the preamble and its compiled bindings, or null when there is neither. */
export function toPersistedCodePreamble(preamble: Preamble, compiledJs: string): PersistedCodePreamble | null {
  if (isEmptyPreamble(preamble) && !compiledJs) return null;
  return {
    version: CODE_PREAMBLE_VERSION,
    imports: preamble.imports,
    top: preamble.top,
    body: preamble.body,
    ...(compiledJs ? { compiledJs } : {}),
  };
}

/** The page's stored code from the pages cache; undefined when the page or its code is not known. */
export function readPageCodePreamble(
  pages: readonly Page[] | undefined,
  pageId: string | undefined,
): PersistedCodePreamble | null | undefined {
  if (!pageId) return undefined;
  return pages?.find((page) => page.Id === pageId)?.CodePreamble;
}

/** The server's preamble when it has one for the page, otherwise the copy kept in this browser. */
export function resolveInitialPreamble(
  persisted: PersistedCodePreamble | null | undefined,
  readStored: () => Preamble,
): Preamble {
  if (persisted === undefined) return readStored();
  if (persisted === null) return emptyPreamble();
  return { imports: persisted.imports, top: persisted.top, body: persisted.body };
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
