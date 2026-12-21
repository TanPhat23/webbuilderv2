import { useEffect, useRef, useState } from "react";
import { isApiError } from "@webbuilder/site-runtime/api-error";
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
import { useTranslation } from "@/features/i18n";

const TOKEN_HELP_URL = "https://help.figma.com/hc/en-us/articles/8085703771159-Manage-personal-access-tokens";

export function FigmaImportButton() {
  const { t } = useTranslation();
  const { editor, editingMode } = useEditorContext();
  const [open, setOpen] = useState(false);
  const canAdd =
    editingMode !== "code" && !editor.isReadOnly && !editor.isLocked && editor.permissions.canCreateElements;
  return (
    <>
      <Button variant="outline" size="sm" className="w-full" disabled={!canAdd} onClick={() => setOpen(true)}>
        {t("editor.figma.importButton")}
      </Button>
      {open && <FigmaImportDialog onClose={() => setOpen(false)} />}
    </>
  );
}

const RECONNECT_CODES = new Set(["figma_not_connected", "figma_token_invalid"]);

function FigmaImportDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { projectId, pageId } = useEditorContext();
  const actions = useSectionActions(pageId);
  const selected = useSelectedElement();
  const [status, setStatus] = useState<FigmaStatus | null>(null);
  const [token, setToken] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The import awaits up to ~75 s; read the page, sections and selection as they are
  // when it finishes, not as they were at submit.
  const live = useRef({ pageId, actions, selectedId: selected?.id });
  useEffect(() => {
    live.current = { pageId, actions, selectedId: selected?.id };
  });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const loadStatus = () => figmaService.status().then(setStatus, (e) => setError(figmaErrorMessage(e)));
  useEffect(() => {
    void loadStatus();
  }, []);

  const retryStatus = () => {
    setError(null);
    void loadStatus();
  };

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      if (!mounted.current) return;
      if (!isApiError(e)) console.error("[figma import]", e);
      setError(figmaErrorMessage(e));
      if (isApiError(e) && RECONNECT_CODES.has(e.message)) setStatus({ connected: false, available: true });
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const connect = () =>
    run(async () => {
      setStatus(await figmaService.connect(token.trim()));
      setToken("");
    });

  const disconnect = () =>
    run(async () => {
      await figmaService.disconnect();
      setStatus({ connected: false, available: true });
    });

  const runImport = () => {
    const parsed = parseFigmaUrl(url);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    if (!projectId) return;
    const submittedPageId = pageId;
    return run(async () => {
      const res = await figmaService.importNode(projectId, parsed.target);
      if (!mounted.current) return;
      const { template, warnings, fonts } = figmaToTemplate(res.document, res.assets);
      // A font lookup failure must not fail the import; just skip the font warning.
      let loaded = new Set<string>();
      try {
        loaded = new Set(await projectService.getFonts());
      } catch (e) {
        console.error("[figma import] couldn't load project fonts", e);
      }
      if (!mounted.current) return;
      const now = live.current;
      if (now.pageId !== submittedPageId) {
        setError("The page changed while importing. Please try again.");
        return;
      }
      const inserted = now.actions.insertTemplateAt(template, insertIndexAfter(now.actions.sections, now.selectedId), {
        explicitTailwind: true,
      });
      if (!inserted) {
        setError("Couldn't add the imported section to the page.");
        return;
      }
      const summary = importSummary(warnings, res.warnings ?? [], fonts.filter((f) => !loaded.has(f)));
      if (summary) toast.warning(t("editor.figma.importedToast"), { description: summary });
      else toast.success(t("editor.figma.importedToast"));
      onClose();
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("editor.figma.title")}</DialogTitle>
          <DialogDescription>
            {status?.available === false
              ? t("editor.figma.notAvailable")
              : status?.connected
              ? t("editor.figma.pasteHint")
              : t("editor.figma.connectHint")}
          </DialogDescription>
        </DialogHeader>

        {status === null && !error && <p className="text-sm text-muted-foreground">{t("editor.figma.checking")}</p>}

        {status && status.available && !status.connected && (
          <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void connect(); }}>
            <Input type="password" autoComplete="off" placeholder="figd_…" value={token} onChange={(e) => setToken(e.target.value)} disabled={busy} />
            <a className="text-xs text-muted-foreground underline" href={TOKEN_HELP_URL} target="_blank" rel="noreferrer">
              {t("editor.figma.howToToken")}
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
        {status === null && error && (
          <Button type="button" variant="outline" size="sm" onClick={retryStatus}>Retry</Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
