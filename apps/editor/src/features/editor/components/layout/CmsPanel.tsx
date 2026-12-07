import React, { useContext } from "react";
import { Database } from "lucide-react";
import PanelIntro from "@/components/PanelIntro";
import { EditorContext } from "@/features/editor/context/EditorContext";

const CMSManagerDialog = React.lazy(
  () => import("@/features/cms/components/CMSManagerDialog"),
);

export default function CmsPanel() {
  const editorContext = useContext(EditorContext);
  const projectId = editorContext?.projectId ?? undefined;
  const mcpConnectPanel = editorContext?.renderMcpConnectPanel?.();

  return (
    <PanelIntro
      icon={Database}
      title="Data"
      description="Keep items in collections, then show them with collection lists, dynamic pages and page code (useCollection), or read and write them over the API."
    >
      <CMSManagerDialog
        projectId={projectId}
        mcpConnectPanel={mcpConnectPanel}
      />
    </PanelIntro>
  );
}
