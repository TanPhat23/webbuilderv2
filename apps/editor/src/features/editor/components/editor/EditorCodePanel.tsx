import { Fragment, useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import Editor, { type Monaco, type OnMount } from "@monaco-editor/react";
import { ChevronRight, X } from "lucide-react";
import type * as monacoEditor from "monaco-editor";
import { useMonacoEditor } from "@/features/editor/hooks/useMonacoEditor";
import { useWorkspaceFiles } from "@/features/editor/hooks/useWorkspaceFiles";
import type { CodeDiagnostic } from "@/features/editor/lib/code/astLiterals";
import {
  VIRTUAL_CSS_PATH,
  VIRTUAL_INTERACTIONS_PATH,
  VIRTUAL_THEME_PATH,
} from "@/features/editor/lib/workspace/virtualFs";
import FileExplorerSidebar from "./FileExplorerSidebar";

const THEME_MARKER_OWNER = "webbuilder-theme";

function applyThemeDiagnosticMarkers(
  monaco: Monaco | null,
  editor: monacoEditor.editor.IStandaloneCodeEditor | null,
  diagnostic: CodeDiagnostic | null,
): void {
  if (!monaco) return;
  const model =
    editor?.getModel() ??
    monaco.editor.getModel(monaco.Uri.parse(`file:///${VIRTUAL_THEME_PATH}`));
  if (!model) return;
  if (!diagnostic) {
    monaco.editor.setModelMarkers(model, THEME_MARKER_OWNER, []);
    return;
  }
  monaco.editor.setModelMarkers(model, THEME_MARKER_OWNER, [
    {
      severity: monaco.MarkerSeverity.Error,
      message: diagnostic.message,
      startLineNumber: diagnostic.line,
      startColumn: diagnostic.column,
      endLineNumber: diagnostic.endLine,
      endColumn: Math.max(diagnostic.endColumn, diagnostic.column + 1),
    },
  ]);
}

export interface EditorCodePanelProps {
  readonly onClose?: () => void;
}

/**
 * Multi-file Monaco IDE panel combining the virtual workspace explorer,
 * breadcrumb toolbar, TSX page/component editor, `globals.css`, `theme.ts`,
 * and read-only `interactions.ts`.
 */
export default function EditorCodePanel({
  onClose,
}: EditorCodePanelProps = {}): ReactElement {
  const {
    value,
    handleValueChange,
    handleBeforeMount,
    handleMount,
    cancelGeneration,
    isFetching,
    generated,
    canEdit,
    canEditProject,
    autoCreateComponents,
    isUpdatingAutoCreate,
    toggleAutoCreateComponents,
    pendingComponentNames,
    commitComponents,
    isCommitting,
  } = useMonacoEditor();

  const interactions = generated?.interactions ?? null;
  const {
    files,
    activeFile,
    activePageFile,
    cssValue,
    themeValue,
    themeDiagnostic,
    canCreatePages,
    canDeletePages,
    openFile,
    createFile,
    deleteFile,
    getComponentUsageCount,
    handleCssChange,
    handleThemeChange,
  } = useWorkspaceFiles(Boolean(interactions));

  const themeEditorRef = useRef<monacoEditor.editor.IStandaloneCodeEditor | null>(null);
  const themeMonacoRef = useRef<Monaco | null>(null);
  const [themeMountCount, setThemeMountCount] = useState(0);

  const handleThemeMount = useCallback<OnMount>((editor, monaco) => {
    themeEditorRef.current = editor;
    themeMonacoRef.current = monaco;
    setThemeMountCount((count) => count + 1);
  }, []);

  useEffect(() => {
    applyThemeDiagnosticMarkers(
      themeMonacoRef.current,
      themeEditorRef.current,
      themeDiagnostic,
    );
  }, [themeDiagnostic, activeFile.kind, themeMountCount]);

  const isEditingTsx =
    activeFile.kind === "page" || activeFile.kind === "component";
  const tsxEntry = isEditingTsx
    ? activeFile
    : activePageFile ??
      files.find((entry) => entry.kind === "page") ??
      files.find((entry) => entry.kind === "component");
  const tsxModelPath = tsxEntry ? `file:///${tsxEntry.path}` : "file:///src/pages/index.tsx";
  const breadcrumbSegments = activeFile.path.split("/");

  return (
    <div className="flex h-full w-full overflow-hidden bg-zinc-950">
      <FileExplorerSidebar
        files={files}
        activePath={activeFile.path}
        canCreatePages={canCreatePages}
        canDeletePages={canDeletePages}
        onSelectFile={openFile}
        onCreateFile={createFile}
        onDeleteFile={deleteFile}
        getComponentUsageCount={getComponentUsageCount}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/90 px-3 text-xs text-zinc-300">
          <div className="flex min-w-0 items-center gap-1 font-mono">
            {breadcrumbSegments.map((segment, index) => (
              <Fragment key={`${segment}-${index}`}>
                {index > 0 ? (
                  <ChevronRight className="h-3 w-3 shrink-0 text-zinc-500" />
                ) : null}
                <span
                  className={
                    index === breadcrumbSegments.length - 1
                      ? "truncate font-medium text-zinc-100"
                      : "truncate text-zinc-400"
                  }
                >
                  {segment}
                </span>
              </Fragment>
            ))}
            {activeFile.readOnly ? (
              <span className="ml-2 shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">
                Read-only
              </span>
            ) : null}
            {activeFile.kind === "theme" && themeDiagnostic ? (
              <span
                title={themeDiagnostic.message}
                className="ml-2 truncate rounded bg-rose-950/80 px-1.5 py-0.5 text-[10px] text-rose-300"
              >
                {themeDiagnostic.message}
              </span>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {isEditingTsx ? (
              <button
                type="button"
                role="switch"
                aria-checked={autoCreateComponents}
                disabled={!canEditProject || isUpdatingAutoCreate}
                title={
                  autoCreateComponents
                    ? "Auto-create project components from local helper components in TSX (click to inline instead)"
                    : "Local helper components stay inline as ordinary elements (click to auto-create project components)"
                }
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void toggleAutoCreateComponents()}
                className={
                  autoCreateComponents
                    ? "flex items-center gap-1.5 rounded border border-emerald-700/60 bg-emerald-950/60 px-2 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-900/60 disabled:opacity-50"
                    : "flex items-center gap-1.5 rounded border border-zinc-700 bg-zinc-800/80 px-2 py-1 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 disabled:opacity-50"
                }
              >
                <span
                  className={
                    autoCreateComponents
                      ? "inline-block h-1.5 w-1.5 rounded-full bg-emerald-400"
                      : "inline-block h-1.5 w-1.5 rounded-full bg-zinc-500"
                  }
                />
                <span>{autoCreateComponents ? "Auto-create comps: On" : "Auto-create comps: Off"}</span>
              </button>
            ) : null}
            {isEditingTsx && pendingComponentNames.length > 0 && canEdit ? (
              <button
                type="button"
                disabled={isCommitting}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void commitComponents()}
                className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {isCommitting
                  ? "Saving…"
                  : `Port ${pendingComponentNames.length} component${pendingComponentNames.length === 1 ? "" : "s"} (⌘S)`}
              </button>
            ) : null}
            {isEditingTsx && isFetching ? (
              <button
                type="button"
                onClick={() => cancelGeneration()}
                className="rounded bg-red-600 px-2.5 py-1 text-xs text-white hover:bg-red-700"
              >
                Cancel
              </button>
            ) : null}
            {onClose ? (
              <button
                type="button"
                aria-label="Close code panel"
                title="Close code (⌘J)"
                onClick={onClose}
                className="inline-flex h-6 w-6 items-center justify-center rounded text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </div>

        <div className="relative min-h-0 flex-1">
          <div className={isEditingTsx ? "h-full w-full" : "hidden"}>
            <Editor
              height="100%"
              width="100%"
              theme="vs-dark"
              defaultLanguage="typescript"
              path={tsxModelPath}
              value={value}
              onChange={handleValueChange}
              beforeMount={handleBeforeMount}
              onMount={handleMount}
              options={{
                readOnly: !canEdit || (isEditingTsx && activeFile.readOnly),
                smoothScrolling: true,
                padding: { top: 10 },
                minimap: { enabled: false },
                formatOnPaste: true,
                formatOnType: true,
                automaticLayout: true,
                fontSize: 14,
                fixedOverflowWidgets: true,
              }}
            />
          </div>

          {activeFile.kind === "css" ? (
            <div className="h-full w-full">
              <Editor
                height="100%"
                width="100%"
                theme="vs-dark"
                language="css"
                path={`file:///${VIRTUAL_CSS_PATH}`}
                value={cssValue}
                onChange={handleCssChange}
                options={{
                  readOnly: activeFile.readOnly,
                  smoothScrolling: true,
                  padding: { top: 10 },
                  minimap: { enabled: false },
                  automaticLayout: true,
                  fontSize: 14,
                  fixedOverflowWidgets: true,
                }}
              />
            </div>
          ) : null}

          {activeFile.kind === "theme" ? (
            <div className="h-full w-full">
              <Editor
                height="100%"
                width="100%"
                theme="vs-dark"
                language="typescript"
                path={`file:///${VIRTUAL_THEME_PATH}`}
                value={themeValue}
                onChange={handleThemeChange}
                onMount={handleThemeMount}
                options={{
                  readOnly: activeFile.readOnly,
                  smoothScrolling: true,
                  padding: { top: 10 },
                  minimap: { enabled: false },
                  automaticLayout: true,
                  fontSize: 14,
                  fixedOverflowWidgets: true,
                }}
              />
            </div>
          ) : null}

          {activeFile.kind === "interactions" && interactions ? (
            <div className="h-full w-full">
              <Editor
                height="100%"
                width="100%"
                theme="vs-dark"
                language="typescript"
                path={`file:///${VIRTUAL_INTERACTIONS_PATH}`}
                value={interactions}
                options={{
                  readOnly: true,
                  minimap: { enabled: false },
                  fontSize: 14,
                  padding: { top: 10 },
                  automaticLayout: true,
                }}
              />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
