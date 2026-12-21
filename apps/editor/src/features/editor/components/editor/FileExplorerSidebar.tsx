import { useMemo, useState, type FormEvent, type ReactElement } from "react";
import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  FileText,
  Folder,
  FolderOpen,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Trash2,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  parseNewVirtualFilePath,
  type VirtualFileEntry,
} from "../../lib/workspace/virtualFs";
import type {
  CreateWorkspaceFileResult,
  DeleteWorkspaceFileResult,
} from "../../hooks/useWorkspaceFiles";
import { useTranslation } from "@/features/i18n";

export interface FileExplorerSidebarProps {
  readonly files: readonly VirtualFileEntry[];
  readonly activePath: string;
  readonly canCreatePages: boolean;
  readonly canDeletePages: boolean;
  readonly onSelectFile: (path: string) => void;
  readonly onCreateFile: (rawPath: string) => Promise<CreateWorkspaceFileResult>;
  readonly onDeleteFile: (path: string) => Promise<DeleteWorkspaceFileResult>;
  readonly getComponentUsageCount: (pageIdOrPath: string) => number;
}

interface FolderGroup {
  readonly id: string;
  readonly label: string;
  readonly prefix: string;
  readonly entries: readonly VirtualFileEntry[];
}

function displayLabel(entry: VirtualFileEntry, prefix: string): string {
  if (prefix && entry.path.startsWith(prefix)) {
    return entry.path.slice(prefix.length);
  }
  return entry.label;
}

/**
 * Collapsible VS Code-style sidebar displaying the virtual React workspace
 * (`src/pages`, `src/components`, `src/styles`, `src/theme.ts`, `src/interactions.ts`).
 */
export default function FileExplorerSidebar({
  files,
  activePath,
  canCreatePages,
  canDeletePages,
  onSelectFile,
  onCreateFile,
  onDeleteFile,
  getComponentUsageCount,
}: FileExplorerSidebarProps): ReactElement {
  const [collapsed, setCollapsed] = useState(false);
  const [openGroups, setOpenGroups] = useState<Readonly<Record<string, boolean>>>({
    pages: true,
    components: true,
    styles: true,
  });
  const [isCreating, setIsCreating] = useState(false);
  const { t } = useTranslation();
  const [draftPath, setDraftPath] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<VirtualFileEntry | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const pageFiles = useMemo(
    () => files.filter((entry) => entry.kind === "page"),
    [files],
  );
  const componentFiles = useMemo(
    () => files.filter((entry) => entry.kind === "component"),
    [files],
  );
  const styleFiles = useMemo(
    () => files.filter((entry) => entry.kind === "css"),
    [files],
  );
  const rootConfigFiles = useMemo(
    () =>
      files.filter(
        (entry) => entry.kind === "theme" || entry.kind === "interactions",
      ),
    [files],
  );

  const groups: readonly FolderGroup[] = useMemo(
    () => [
      { id: "pages", label: "src/pages", prefix: "src/pages/", entries: pageFiles },
      {
        id: "components",
        label: "src/components",
        prefix: "src/components/",
        entries: componentFiles,
      },
      { id: "styles", label: "src/styles", prefix: "src/styles/", entries: styleFiles },
    ],
    [pageFiles, componentFiles, styleFiles],
  );

  const liveValidationError = useMemo(() => {
    const trimmed = draftPath.trim();
    if (!trimmed) return null;
    const parsed = parseNewVirtualFilePath(trimmed);
    return parsed.ok ? null : parsed.message;
  }, [draftPath]);

  const inlineHint = submitError ?? liveValidationError;

  const toggleGroup = (id: string): void => {
    setOpenGroups((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }));
  };

  const resetCreateForm = (): void => {
    setIsCreating(false);
    setDraftPath("");
    setSubmitError(null);
  };

  const handleCreateSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (isSubmitting) return;
    const trimmed = draftPath.trim();
    const parsed = parseNewVirtualFilePath(trimmed);
    if (!parsed.ok) {
      setSubmitError(parsed.message);
      return;
    }
    setIsSubmitting(true);
    setSubmitError(null);
    const result = await onCreateFile(trimmed);
    setIsSubmitting(false);
    if (!result.ok) {
      setSubmitError(result.error);
      return;
    }
    resetCreateForm();
  };

  const handleConfirmDelete = async (): Promise<void> => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    const result = await onDeleteFile(deleteTarget.path);
    setIsDeleting(false);
    if (result.ok) {
      setDeleteTarget(null);
    }
  };

  const canDeleteEntry = (entry: VirtualFileEntry): boolean => {
    if (!canDeletePages) return false;
    if (entry.kind === "component") return true;
    if (entry.kind === "page") return pageFiles.length > 1;
    return false;
  };

  const deleteUsageCount =
    deleteTarget?.kind === "component" && deleteTarget.pageId
      ? getComponentUsageCount(deleteTarget.pageId)
      : 0;

  if (collapsed) {
    return (
      <aside
        aria-label="Workspace file explorer"
        className="flex w-9 shrink-0 flex-col items-center border-r border-zinc-800 bg-zinc-950 py-2 text-zinc-400"
      >
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          aria-label="Expand file explorer"
          title="Expand file explorer"
          className="rounded p-1 hover:bg-zinc-800 hover:text-zinc-100"
        >
          <PanelLeftOpen className="h-4 w-4" />
        </button>
      </aside>
    );
  }

  return (
    <aside
      aria-label={t("editor.code.explorerAria")}
      className="flex w-[200px] shrink-0 select-none flex-col border-r border-zinc-800 bg-zinc-950 text-xs text-zinc-300"
    >
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-zinc-800 px-2.5">
        <span className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
          {t("editor.code.explorer")}
        </span>
        <div className="flex items-center gap-0.5">
          {canCreatePages ? (
            <button
              type="button"
              onClick={() => {
                setIsCreating((prev) => !prev);
                setSubmitError(null);
              }}
              aria-label={t("editor.code.newFile")}
              title={t("editor.code.newFileTitle")}
              className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            aria-label={t("editor.code.collapseExplorer")}
            title={t("editor.code.collapseExplorer")}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <PanelLeftClose className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {isCreating ? (
        <form
          onSubmit={(event) => void handleCreateSubmit(event)}
          className="border-b border-zinc-800 bg-zinc-900/70 p-2"
        >
          <input
            type="text"
            autoFocus
            value={draftPath}
            disabled={isSubmitting}
            onChange={(event) => {
              setDraftPath(event.target.value);
              setSubmitError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                resetCreateForm();
              }
            }}
            placeholder="src/pages/about.tsx"
            aria-label="New virtual file path"
            className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 font-mono text-[11px] text-zinc-100 outline-none placeholder:text-zinc-500 focus:border-blue-500"
          />
          {inlineHint ? (
            <p role="alert" className="mt-1 text-[10px] leading-snug text-rose-400">
              {inlineHint}
            </p>
          ) : (
            <p className="mt-1 text-[10px] leading-snug text-zinc-500">
              src/pages/*.tsx or src/components/Name.tsx
            </p>
          )}
        </form>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto py-1.5">
        {groups.map((group) => {
          const isOpen = openGroups[group.id] ?? true;
          return (
            <div key={group.id} className="mb-1">
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                aria-expanded={isOpen}
                className="flex w-full items-center gap-1.5 px-2 py-1 text-left text-[11px] font-medium text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
              >
                {isOpen ? (
                  <ChevronDown className="h-3 w-3 shrink-0" />
                ) : (
                  <ChevronRight className="h-3 w-3 shrink-0" />
                )}
                {isOpen ? (
                  <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-400/80" />
                ) : (
                  <Folder className="h-3.5 w-3.5 shrink-0 text-amber-400/80" />
                )}
                <span className="truncate font-mono">{group.label}</span>
              </button>

              {isOpen ? (
                <ul className="mt-0.5 space-y-0.5">
                  {group.entries.map((entry) => {
                    const isActive = entry.path === activePath;
                    const deletable = canDeleteEntry(entry);
                    const FileIcon = entry.language === "css" ? FileText : FileCode2;
                    return (
                      <li key={entry.path} className="group relative flex items-center">
                        <button
                          type="button"
                          onClick={() => onSelectFile(entry.path)}
                          aria-current={isActive ? "page" : undefined}
                          title={entry.path}
                          className={`flex w-full items-center gap-1.5 py-1 pl-6 pr-7 text-left font-mono text-[11px] transition-colors ${
                            isActive
                              ? "bg-zinc-800 font-medium text-white"
                              : "text-zinc-300 hover:bg-zinc-900 hover:text-white"
                          }`}
                        >
                          <FileIcon className="h-3.5 w-3.5 shrink-0 text-sky-400/80" />
                          <span className="truncate">
                            {displayLabel(entry, group.prefix)}
                          </span>
                          {entry.readOnly ? (
                            <Lock
                              className="ml-auto h-2.5 w-2.5 shrink-0 text-zinc-500"
                              aria-label={t("editor.code.readOnly")}
                            />
                          ) : null}
                        </button>
                        {deletable ? (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(entry)}
                            aria-label={t("editor.code.deleteFile", { path: entry.path })}
                            title={t("editor.code.deleteFile", { path: entry.path })}
                            className="absolute right-1.5 rounded p-0.5 text-zinc-500 opacity-0 transition-opacity hover:bg-zinc-700 hover:text-rose-400 focus:opacity-100 group-hover:opacity-100"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        ) : null}
                      </li>
                    );
                  })}
                  {group.entries.length === 0 ? (
                    <li className="py-1 pl-7 pr-2 text-[10px] italic text-zinc-600">
                      {t("editor.code.empty")}
                    </li>
                  ) : null}
                </ul>
              ) : null}
            </div>
          );
        })}

        {rootConfigFiles.length > 0 ? (
          <div className="mt-1 border-t border-zinc-800/80 pt-1">
            <ul className="space-y-0.5">
              {rootConfigFiles.map((entry) => {
                const isActive = entry.path === activePath;
                return (
                  <li key={entry.path}>
                    <button
                      type="button"
                      onClick={() => onSelectFile(entry.path)}
                      aria-current={isActive ? "page" : undefined}
                      title={entry.path}
                      className={`flex w-full items-center gap-1.5 px-3 py-1 text-left font-mono text-[11px] transition-colors ${
                        isActive
                          ? "bg-zinc-800 font-medium text-white"
                          : "text-zinc-300 hover:bg-zinc-900 hover:text-white"
                      }`}
                    >
                      <FileCode2 className="h-3.5 w-3.5 shrink-0 text-emerald-400/80" />
                      <span className="truncate">{entry.label}</span>
                      {entry.readOnly ? (
                        <Lock
                          className="ml-auto h-2.5 w-2.5 shrink-0 text-zinc-500"
                          aria-label="Read-only"
                        />
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </div>

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {deleteTarget?.kind === "component" ? "Delete component" : "Delete page"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget?.kind === "component"
                ? `Delete ${deleteTarget.path}? ${
                    deleteUsageCount === 1
                      ? "1 linked instance will"
                      : `${deleteUsageCount} linked instances will`
                  } show “Missing component”.`
                : `Delete ${deleteTarget?.path ?? ""}? This action cannot be undone.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={isDeleting}
              onClick={(event) => {
                event.preventDefault();
                void handleConfirmDelete();
              }}
            >
              {isDeleting ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </aside>
  );
}
