import React, { useContext } from "react";
import { Database } from "lucide-react";
import PanelIntro from "@/components/PanelIntro";
import { Button } from "@/components/ui/button";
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
      title="Data & CMS"
      description="Manage typed collections in the full-screen spreadsheet, then bind them onto pages in one click."
    >
      <div className="flex flex-col gap-2">
        <Button
          type="button"
          size="sm"
          onClick={() => {
            editorContext?.setEditingMode("visual");
            editorContext?.setMode("cms");
          }}
          className="w-full gap-1.5"
        >
          <Database className="size-3.5" />
          Open CMS Workspace
        </Button>
        <CMSManagerDialog
          projectId={projectId}
          mcpConnectPanel={mcpConnectPanel}
        />
      </div>
    </PanelIntro>
  );
}
