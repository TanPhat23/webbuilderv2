import React from "react";
import CMSWorkspace from "@/features/cms/components/CMSWorkspace";
import { ProjectUsersPanel } from "@/features/projectsettings";
import { useEditorContext } from "../context/EditorContext";
import { useEditorChromeStore } from "../store/editor-chrome-store";
import { useAddElement } from "../store/selectors/element-selectors";
import { useSetSelectedElement } from "../store/selectors/selection-selectors";
import { CreateShopPagesButton } from "./CreateShopPagesButton";

/** Gives the CMS workspace the editor state it needs, so the cms feature does not import the editor. */
export default function CMSWorkspaceHost(): React.ReactElement {
  const { projectId, pageId, setMode, setEditingMode, renderMcpConnectPanel } = useEditorContext();
  const addElement = useAddElement();
  const setSelectedElement = useSetSelectedElement();
  const openSettingsTab = useEditorChromeStore((s) => s.openSettingsTab);
  return (
    <CMSWorkspace
      host={{
        projectId,
        pageId,
        setMode,
        setEditingMode,
        renderMcpConnectPanel,
        renderShopPagesAction: ({ projectId: targetProjectId, canEdit }) => (
          <CreateShopPagesButton projectId={targetProjectId} canEdit={canEdit} />
        ),
        renderUsersView: () =>
          projectId ? (
            <ProjectUsersPanel
              projectId={projectId}
              onOpenAuthSettings={() => openSettingsTab("auth")}
            />
          ) : null,
        addElement,
        setSelectedElement,
      }}
    />
  );
}
