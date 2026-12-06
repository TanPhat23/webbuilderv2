import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { useSelectedElement } from "@/features/editor";
import { useEditorContext } from "@/features/editor/context/EditorContext";
import { projectService } from "@/features/projects";
import { useSectionActions } from "../wireframe/useSectionActions";
import { figmaService, type FigmaStatus } from "../../services/figma.service";
import { figmaErrorMessage } from "../../lib/figma/figmaErrors";
import { figmaToTemplate } from "../../lib/figma/figmaToTemplate";
import { importSummary, insertIndexAfter } from "../../lib/figma/importResult";
import { parseFigmaUrl } from "../../lib/figma/parseFigmaUrl";

const TOKEN_HELP_URL = "https://help.figma.com/hc/en-us/articles/8085703771159-Manage-personal-access-tokens";

export function FigmaImportButton() {
  const { editor, editingMode } = useEditorContext();
  const [open, setOpen] = useState(false);
  const canAdd =
    editingMode !== "code" && !editor.isReadOnly && !editor.isLocked && editor.permissions.canCreateElements;
  return (
    <>
      <Button variant="outline" size="sm" className="w-full" disabled={!canAdd} onClick={() => setOpen(true)}>
        Import from Figma
      </Button>
      {open && <FigmaImportDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function FigmaImportDialog({ onClose }: { onClose: () => void }) {
  const { projectId, pageId } = useEditorContext();
  const actions = useSectionActions(pageId);
  const selected = useSelectedElement();
  const [status, setStatus] = useState<FigmaStatus | null>(null);
  const [token, setToken] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    figmaService.status().then(setStatus, (e) => setError(figmaErrorMessage(e)));
  }, []);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(figmaErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const connect = () =>
    run(async () => {
      setStatus(await figmaService.connect(token));
      setToken("");
    });

  const disconnect = () =>
    run(async () => {
      await figmaService.disconnect();
      setStatus({ connected: false });
    });

  const runImport = () => {
    const parsed = parseFigmaUrl(url);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    if (!projectId) return;
    return run(async () => {
      const res = await figmaService.importNode(projectId, parsed.target);
      const { template, warnings, fonts } = figmaToTemplate(res.document, res.assets);
      actions.insertTemplateAt(template, insertIndexAfter(actions.sections, selected?.id));
      const loaded = new Set(await projectService.getFonts());
      const summary = importSummary(warnings, res.warnings ?? [], fonts.filter((f) => !loaded.has(f)));
      if (summary) toast.warning("Imported from Figma", { description: summary });
      else toast.success("Imported from Figma");
      onClose();
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Import from Figma</DialogTitle>
          <DialogDescription>
            {status?.connected
              ? "Paste a link to a frame. In Figma: right-click the frame, Copy/Paste as, Copy link to selection."
              : "Connect your Figma account with a personal access token (read access to files is enough)."}
          </DialogDescription>
        </DialogHeader>

        {status === null && !error && <p className="text-sm text-muted-foreground">Checking connection…</p>}

        {status && !status.connected && (
          <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void connect(); }}>
            <Input type="password" autoComplete="off" placeholder="figd_…" value={token} onChange={(e) => setToken(e.target.value)} disabled={busy} />
            <a className="text-xs text-muted-foreground underline" href={TOKEN_HELP_URL} target="_blank" rel="noreferrer">
              How to create a token
            </a>
            <DialogFooter>
              <Button type="submit" disabled={busy || !token.trim()}>{busy ? "Connecting…" : "Connect"}</Button>
            </DialogFooter>
          </form>
        )}

        {status?.connected && (
          <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void runImport(); }}>
            <Input placeholder="https://www.figma.com/design/…?node-id=…" value={url} onChange={(e) => setUrl(e.target.value)} disabled={busy} autoFocus />
            <p className="text-xs text-muted-foreground">
              Connected{status.accountHandle ? ` as ${status.accountHandle}` : ""}.{" "}
              <button type="button" className="underline" onClick={() => void disconnect()} disabled={busy}>Disconnect</button>
            </p>
            <DialogFooter>
              <Button type="submit" disabled={busy || !url.trim()}>{busy ? "Fetching from Figma…" : "Import"}</Button>
            </DialogFooter>
          </form>
        )}

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}
