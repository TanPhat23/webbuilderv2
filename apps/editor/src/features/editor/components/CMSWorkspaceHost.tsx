import React from "react";
import CMSWorkspace from "@/features/cms/components/CMSWorkspace";
import { useEditorContext } from "../context/EditorContext";
import { useAddElement } from "../store/selectors/element-selectors";
import { useSetSelectedElement } from "../store/selectors/selection-selectors";
import { CreateShopPagesButton } from "./CreateShopPagesButton";

/** Gives the CMS workspace the editor state it needs, so the cms feature does not import the editor. */
export default function CMSWorkspaceHost(): React.ReactElement {
  const { projectId, pageId, setMode, setEditingMode, renderMcpConnectPanel } = useEditorContext();
  const addElement = useAddElement();
  const setSelectedElement = useSetSelectedElement();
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
        addElement,
        setSelectedElement,
      }}
    />
  );
}
