import { Fragment, useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import Editor, { type Monaco, type OnMount } from "@monaco-editor/react";
import { ChevronRight, X } from "lucide-react";
import type * as monacoEditor from "monaco-editor";
import { useMonacoEditor } from "@/features/editor/hooks/useMonacoEditor";
import { useWorkspaceFiles } from "@/features/editor/hooks/useWorkspaceFiles";
import { useSelectedElementId } from "@/features/editor/store/selectors/selection-selectors";
import type { CodeDiagnostic } from "@/features/editor/lib/code/astLiterals";
import {
  VIRTUAL_CSS_PATH,
  VIRTUAL_INTERACTIONS_PATH,
  VIRTUAL_THEME_PATH,
} from "@/features/editor/lib/workspace/virtualFs";
import FileExplorerSidebar from "./FileExplorerSidebar";
import { useTranslation } from "@/features/i18n";

const THEME_MARKER_OWNER = "webbuilder-theme";
const SELECTED_LINE_CLASS = "wb-code-selected-line";

/** Finds the 1-based line number containing `data-element-id="<elementId>"`. */
export function findElementIdLine(source: string, elementId: string): number | null {
  if (!elementId) return null;
  const marker = `data-element-id="${elementId}"`;
  const index = source.indexOf(marker);
  if (index === -1) return null;
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (source.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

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
  const { t } = useTranslation();
  const {
    value,
    editorRef,
    handleValueChange,
    handleBeforeMount,
    handleMount,
    cancelGeneration,
    isFetching,
    generationError,
    retryGeneration,
    generated,
    canEdit,
    canEditProject,
    autoCreateComponents,
    isUpdatingAutoCreate,
    toggleAutoCreateComponents,
    pendingComponentNames,
    hasParseError,
    hasPendingCanvasUpdate,
    syncPendingCode,
    codeScope,
    setCodeScope,
    scopedElementName,
    hasSelectedElement,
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

  const selectedElementId = useSelectedElementId();
  const themeEditorRef = useRef<monacoEditor.editor.IStandaloneCodeEditor | null>(null);
  const themeMonacoRef = useRef<Monaco | null>(null);
  const [themeMountCount, setThemeMountCount] = useState(0);
  const [tsxMountCount, setTsxMountCount] = useState(0);
  const selectionDecorationsRef = useRef<string[]>([]);
  const lastRevealedIdRef = useRef<string | undefined>(undefined);

  const handleTsxMount = useCallback<OnMount>(
    (editor, monaco) => {
      handleMount(editor, monaco);
      setTsxMountCount((count) => count + 1);
    },
    [handleMount],
  );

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

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (!isEditingTsx || !selectedElementId) {
      selectionDecorationsRef.current = editor.deltaDecorations(
        selectionDecorationsRef.current,
        [],
      );
      lastRevealedIdRef.current = undefined;
      return;
    }
    const model = editor.getModel();
    if (!model) return;
    const line = findElementIdLine(model.getValue(), selectedElementId);
    if (line === null) {
      selectionDecorationsRef.current = editor.deltaDecorations(
        selectionDecorationsRef.current,
        [],
      );
      return;
    }
    selectionDecorationsRef.current = editor.deltaDecorations(
      selectionDecorationsRef.current,
      [
        {
          range: {
            startLineNumber: line,
            startColumn: 1,
            endLineNumber: line,
            endColumn: 1,
          },
          options: {
            isWholeLine: true,
            className: SELECTED_LINE_CLASS,
          },
        },
      ],
    );
    if (lastRevealedIdRef.current !== selectedElementId) {
      lastRevealedIdRef.current = selectedElementId;
      editor.revealLineInCenterIfOutsideViewport(line, 0);
    }
  }, [editorRef, isEditingTsx, selectedElementId, value, tsxMountCount]);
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
            {activeFile.kind === "page" ? (
              <div
                role="group"
                aria-label={t("editor.code.scopeAria")}
                className="flex items-center rounded border border-zinc-700 bg-zinc-950 p-0.5 text-[11px]"
              >
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setCodeScope("page")}
                  className={
                    codeScope === "page"
                      ? "rounded bg-zinc-700 px-1.5 py-0.5 font-medium text-zinc-100"
                      : "rounded px-1.5 py-0.5 text-zinc-400 hover:text-zinc-200"
                  }
                >
                  {t("editor.code.scopePage")}
                </button>
                <button
                  type="button"
                  disabled={!hasSelectedElement && codeScope !== "selected"}
                  title={
                    scopedElementName
                      ? t("editor.code.scopeSelectedTitle", { name: scopedElementName })
                      : t("editor.code.scopeSelectHint")
                  }
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setCodeScope("selected")}
                  className={
                    codeScope === "selected"
                      ? "max-w-[110px] truncate rounded bg-sky-600 px-1.5 py-0.5 font-medium text-white"
                      : "max-w-[110px] truncate rounded px-1.5 py-0.5 text-zinc-400 hover:text-zinc-200 disabled:opacity-40"
                  }
                >
                  {codeScope === "selected" && scopedElementName
                    ? scopedElementName
                    : t("editor.code.scopeSelected")}
                </button>
              </div>
            ) : null}
            {isEditingTsx ? (
              <button
                type="button"
                role="switch"
                aria-checked={autoCreateComponents}
                disabled={!canEditProject || isUpdatingAutoCreate}
                title={
                  autoCreateComponents
                    ? t("editor.code.autoCreateOnTitle")
                    : t("editor.code.autoCreateOffTitle")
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
                <span>{autoCreateComponents ? t("editor.code.autoCreateOn") : t("editor.code.autoCreateOff")}</span>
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
                  ? t("editor.code.saving")
                  : t("editor.code.portComponents", { count: pendingComponentNames.length })}
              </button>
            ) : null}
            {isEditingTsx && isFetching ? (
              <button
                type="button"
                onClick={() => cancelGeneration()}
                className="rounded bg-red-600 px-2.5 py-1 text-xs text-white hover:bg-red-700"
              >
                {t("editor.code.cancel")}
              </button>
            ) : null}
            {onClose ? (
              <button
                type="button"
                aria-label={t("editor.code.closePanel")}
                title={t("editor.code.closePanelTitle")}
                onClick={onClose}
                className="inline-flex h-6 w-6 items-center justify-center rounded text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </div>

        {isEditingTsx && hasParseError ? (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-500/40 bg-amber-950/60 px-3 py-1.5 text-xs">
            <div className="min-w-0 flex-1">
              <p className="font-medium text-amber-200">
                {hasPendingCanvasUpdate
                  ? t("editor.code.outOfSyncTitle")
                  : t("editor.code.syntaxErrorTitle")}
              </p>
              <p className="truncate text-[11px] text-amber-200/75">
                {hasPendingCanvasUpdate
                  ? t("editor.code.outOfSyncDesc")
                  : t("editor.code.syntaxErrorDesc")}
              </p>
            </div>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={syncPendingCode}
              className="shrink-0 rounded bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-zinc-950 hover:bg-amber-400"
            >
              {t("editor.code.syncCode")}
            </button>
          </div>
        ) : null}

        <div className="relative min-h-0 flex-1">
          <style>{`.${SELECTED_LINE_CLASS}{background-color:rgba(56,189,248,0.14);border-left:2px solid rgba(56,189,248,0.85)}`}</style>
          {isEditingTsx && value.trim() === "" && (isFetching || generationError) ? (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-zinc-950/90 px-4 text-center text-xs">
              {generationError ? (
                <>
                  <p className="font-medium text-rose-300">{t("editor.code.error")}</p>
                  <p className="max-w-xs text-[11px] text-zinc-400">{generationError}</p>
                  <button
                    type="button"
                    onClick={retryGeneration}
                    className="mt-1 rounded bg-zinc-800 px-3 py-1 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
                  >
                    {t("editor.code.retry")}
                  </button>
                </>
              ) : (
                <p className="text-zinc-400">{t("editor.code.loading")}</p>
              )}
            </div>
          ) : null}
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
              onMount={handleTsxMount}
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
