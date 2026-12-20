import type { ReactElement, ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { ProjectSettings, type SettingsTabId } from "./ProjectSettings";

interface ProjectSettingsDialogProps {
  readonly projectId: string;
  readonly open: boolean;
  readonly initialTab?: SettingsTabId;
  readonly onOpenChange: (open: boolean) => void;
  readonly mcpConnectPanel?: ReactNode;
}

export function ProjectSettingsDialog({
  projectId,
  open,
  initialTab,
  onOpenChange,
  mcpConnectPanel,
}: ProjectSettingsDialogProps): ReactElement {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="flex h-[90vh] max-h-[900px] w-[95vw] max-w-7xl flex-col gap-0 overflow-hidden p-0 sm:max-w-7xl"
      >
        <DialogTitle className="sr-only">Project Settings</DialogTitle>
        <DialogDescription className="sr-only">
          Customize project identity, theme design system, publishing, custom CSS, and MCP integration.
        </DialogDescription>
        {open && projectId && (
          <ProjectSettings
            key={initialTab ?? "general"}
            projectId={projectId}
            embedded
            initialTab={initialTab}
            mcpConnectPanel={mcpConnectPanel}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
