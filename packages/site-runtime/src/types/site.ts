import type { PageProgram } from "../program/types";

export type SitePageType = "sp" | "dp" | "cp" | "page" | string;

export interface PersistedCodePreamble {
  readonly version?: number;
  readonly imports: string;
  readonly top: string;
  readonly body: string;
  readonly compiledJs?: string;
  /** The code's first frame as data, for rendering bindings on the server; see program/types. */
  readonly program?: PageProgram;
}

/** Page as serialized by the Go API (camelCase). */
export interface SiteApiPage {
  readonly id: string;
  readonly projectId: string;
  readonly name: string;
  readonly slug?: string;
  readonly type: SitePageType;
  readonly contentTypeId?: string | null;
  readonly requireAuth?: boolean;
  readonly allowedRoles?: readonly string[];
  readonly styles?: unknown;
  /** Interaction logic (variables and flows); absent until the page has some. */
  readonly logic?: unknown;
  /** Code-view preamble and compiled bindings, raw from the API; read it with readPersistedCodePreamble. Absent when the page has none. */
  readonly codePreamble?: unknown;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly deletedAt?: string | null;
}
