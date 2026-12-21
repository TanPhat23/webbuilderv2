import type { CollectionSchema } from "@webbuilder/site-runtime/preview/collectionSchema";
import type { ComponentSource } from "@webbuilder/site-runtime/projects/components";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import type { PersistedCodePreamble } from "@webbuilder/site-runtime/types/site";
import type { Preamble } from "@/features/editor/lib/code/customCode";
import type { WorkspacePageSummary } from "@/features/editor/lib/workspace/virtualFs";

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

export interface AgentComponents extends ComponentSource {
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
    onComplete?: () => void,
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
