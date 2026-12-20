import type { ReactNode } from "react";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import type { AppDataShopPagesActionContext } from "@/features/appdata";

/**
 * What the CMS workspace needs from the editor around it. The editor supplies it (see
 * CMSWorkspaceHost), so cms never imports the editor feature.
 */
export interface CMSEditorHost {
  readonly projectId: string | null;
  readonly pageId: string;
  readonly setMode: (mode: "editor" | "wireframe" | "cms") => void;
  readonly setEditingMode: (mode: "visual" | "code") => void;
  readonly renderMcpConnectPanel?: () => ReactNode;
  readonly renderShopPagesAction?: (ctx: AppDataShopPagesActionContext) => ReactNode;
  readonly renderUsersView?: () => ReactNode;
  readonly addElement: (...elements: EditorElement[]) => unknown;
  readonly setSelectedElement: (element: EditorElement | undefined) => void;
}
