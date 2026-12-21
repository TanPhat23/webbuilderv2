import React, { useMemo, useState } from "react";
import { toast } from "sonner";
import { Database, GitBranch, Layers, Plus, Store, Table2, Trash2 } from "lucide-react";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import { errorMessage } from "@webbuilder/site-runtime/api-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useTranslation } from "@/features/i18n";
import type { SchemaPlan } from "../interfaces/appdata.interface";
import { useAppSchema } from "../hooks/useAppSchema";
import { addTable, nameProblem, removeTable, renameTable, toName } from "../lib/schema-editing";
import { listSchemaRelations, summarizeSchemaDiff } from "../lib/schema-relations";
import { TEMPLATES } from "../lib/templates";
import { AccessEditor } from "./AccessEditor";
import { ColumnsEditor } from "./ColumnsEditor";
import { MigrationPlanDialog } from "./MigrationPlanDialog";
import { PayOSSettingsDialog } from "./PayOSSettingsDialog";
import { RowsView } from "./RowsView";
import { SchemaDiagramView } from "./SchemaDiagramView";

export interface AppDataShopPagesActionContext {
  readonly projectId: string;
  readonly canEdit: boolean;
}

interface Props {
  readonly projectId: string;
  readonly canEdit?: boolean;
  readonly renderShopPagesAction?: (ctx: AppDataShopPagesActionContext) => React.ReactNode;
  readonly onManageUsers?: () => void;
}

type Pane = "rows" | "columns" | "access";
type ViewMode = "table" | "diagram";

/**
 * Business-first data manager with 1-click Online Store setup, instant safe saves,
 * and an Advanced interactive Schema Map + Migration Plan reviewer for builders.
 */
export function AppDataWorkspace({
  projectId,
  canEdit = true,
  renderShopPagesAction,
  onManageUsers,
}: Props): React.ReactElement {
  const s = useAppSchema(projectId);
  const { t } = useTranslation();
  const [viewMode, setViewMode] = useState<ViewMode>("table");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pane, setPane] = useState<Pane>("rows");
  const [newName, setNewName] = useState<string | null>(null);
  const [reviewPlan, setReviewPlan] = useState<SchemaPlan | null>(null);

  const table = s.draft.tables.find((t) => t.id === selectedId) ?? s.draft.tables[0] ?? null;
  const savedTable = table ? s.saved.tables.find((t) => t.id === table.id) ?? null : null;
  // Unsaved new tables have no rows yet, so show their Fields tab automatically.
  const activePane: Pane = pane === "rows" && !savedTable ? "columns" : pane;

  const diff = useMemo(() => summarizeSchemaDiff(s.saved, s.draft), [s.saved, s.draft]);
  const relationCount = useMemo(() => listSchemaRelations(s.draft).length, [s.draft]);
  const hasShopTables = useMemo(
    () => s.saved.tables.some((x) => x.name === "products") && s.saved.tables.some((x) => x.name === "orders"),
    [s.saved.tables],
  );

  if (s.isLoading) {
    return <div className="p-6 text-xs text-muted-foreground">{t("appdata.loading")}</div>;
  }
  if (s.error) {
    return (
      <div className="flex flex-col items-start gap-2 p-6 text-xs">
        <p className="text-destructive">{errorMessage(s.error, t("appdata.loadError"))}</p>
        <Button type="button" size="sm" variant="outline" onClick={() => void s.reload()}>
          {t("appdata.tryAgain")}
        </Button>
      </div>
    );
  }

  const openMigrationReview = async (): Promise<void> => {
    try {
      const plan = await s.plan.mutateAsync();
      setReviewPlan(plan);
    } catch (error) {
      toast.error(errorMessage(error, t("appdata.previewError")));
    }
  };

  const applyMigration = async (confirmDestructive: boolean): Promise<void> => {
    try {
      const outcome = await s.save.mutateAsync(confirmDestructive);
      switch (outcome.kind) {
        case "saved":
          setReviewPlan(null);
          toast.success(t("appdata.saveSuccess"));
          return;
        case "needs_confirmation":
          setReviewPlan(outcome.plan);
          return;
        case "stale":
          setReviewPlan(null);
          toast.error(t("appdata.staleError"));
          void s.reload();
          return;
        case "data_conflict":
          setReviewPlan(null);
          toast.error(
            outcome.rows !== undefined
              ? `${outcome.message} (${outcome.rows} items)`
              : outcome.message,
          );
          return;
        case "invalid":
          setReviewPlan(null);
          toast.error(outcome.message);
      }
    } catch (error) {
      toast.error(errorMessage(error, t("appdata.saveError")));
    }
  };

  const createTable = (e: React.FormEvent): void => {
    e.preventDefault();
    const raw = (newName ?? "").trim();
    if (!raw) return;
    const name = toName(raw);
    const problem = nameProblem(name, s.draft.tables.map((t) => t.name), "table");
    if (problem) {
      toast.error(problem);
      return;
    }
    let createdId = "";
    s.edit((cur) => {
      const res = addTable(cur, name, raw !== name ? raw : undefined);
      createdId = res.table.id;
      return res.schema;
    });
    setSelectedId(createdId);
    setViewMode("table");
    setPane("columns");
    setNewName(null);
  };

  const selectTable = (tableId: string): void => {
    setSelectedId(tableId);
    setViewMode("table");
    const isSaved = s.saved.tables.some((t) => t.id === tableId);
    setPane(isSaved ? "rows" : "columns");
  };

  const tableProblem = table
    ? nameProblem(
        table.name,
        s.draft.tables.filter((t) => t.id !== table.id).map((t) => t.name),
        "table",
      )
    : undefined;

  return (
    <div className="flex h-full w-full min-h-0 flex-row overflow-hidden bg-background text-foreground">
      <aside className="flex w-56 shrink-0 flex-col border-r border-border/60 bg-card/35">
        <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border/50 px-3.5">
          <div className="flex min-w-0 items-center gap-2">
            {hasShopTables ? (
              <Store className="size-3.5 shrink-0 text-primary" />
            ) : (
              <Database className="size-3.5 shrink-0 text-primary" />
            )}
            <span className="truncate text-xs font-semibold tracking-tight">
              {hasShopTables ? t("appdata.storeAndData") : t("appdata.appData")}
            </span>
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-1 overflow-y-auto p-2.5">
          <div className="flex items-center justify-between px-2 pt-1 pb-1">
            <span className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
              {t("appdata.dataLists")}
            </span>
            {canEdit && (
              <button
                type="button"
                onClick={() => setNewName("")}
                title={t("appdata.createNewList")}
                aria-label={t("appdata.createNewList")}
                className="flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <Plus className="size-3.5" />
              </button>
            )}
          </div>

          {s.draft.tables.map((tbl) => {
            const prev = s.saved.tables.find((x) => x.id === tbl.id);
            const isNew = !prev;
            const isEdited = Boolean(prev) && JSON.stringify(prev) !== JSON.stringify(tbl);
            const isActive = viewMode === "table" && tbl.id === table?.id;
            return (
              <button
                key={tbl.id}
                type="button"
                onClick={() => selectTable(tbl.id)}
                className={cn(
                  "flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-accent/70",
                  isActive ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Table2 className="size-3.5 shrink-0 opacity-70" />
                <span className="truncate">{tbl.label || tbl.name}</span>
                <span className="ml-auto flex items-center gap-1.5">
                  {isNew && <span className="size-1.5 rounded-full bg-sky-400" title={t("appdata.notSavedYet")} />}
                  {isEdited && <span className="size-1.5 rounded-full bg-amber-400" title={t("appdata.unsavedChanges")} />}
                </span>
              </button>
            );
          })}

          {canEdit && newName !== null && (
            <form onSubmit={createTable} className="mt-1 flex flex-col gap-2 rounded-lg border border-border/70 bg-background p-2.5">
              <Input
                autoFocus
                className="h-7 text-xs"
                placeholder={t("appdata.newNamePlaceholder")}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
              <div className="flex justify-end gap-1.5">
                <Button type="button" variant="ghost" size="xs" onClick={() => setNewName(null)}>
                  {t("appdata.cancel")}
                </Button>
                <Button type="submit" size="xs">
                  {t("appdata.create")}
                </Button>
              </div>
            </form>
          )}
        </div>

        {/* Advanced section tucked neatly at the bottom for builders/developers */}
        {s.draft.tables.length > 0 && (
          <div className="border-t border-border/50 p-2.5">
            <span className="block px-2 pb-1 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
              {t("appdata.advanced")}
            </span>
            <button
              type="button"
              onClick={() => setViewMode("diagram")}
              className={cn(
                "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-accent/70",
                viewMode === "diagram"
                  ? "bg-primary/10 font-medium text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <GitBranch className="size-3.5 shrink-0" />
              <span className="truncate">{t("appdata.schemaMap")}</span>
              {relationCount > 0 && (
                <span className="ml-auto rounded-full bg-background/80 px-1.5 font-mono text-[10px] text-muted-foreground">
                  {relationCount}
                </span>
              )}
            </button>
          </div>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {s.draft.tables.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
            <div className="flex max-w-md flex-col gap-1.5">
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                {t("appdata.empty.title")}
              </h2>
              <p className="text-xs text-muted-foreground">
                {t("appdata.empty.description")}
              </p>
            </div>
            {canEdit && (
              <div className="grid w-full max-w-2xl grid-cols-1 gap-4 sm:grid-cols-2">
                {TEMPLATES.map((template) => (
                  <div
                    key={template.id}
                    className="flex flex-col items-start justify-between gap-4 rounded-xl border border-border/70 bg-card/50 p-5 text-left transition-colors hover:border-primary/40"
                  >
                    <div className="flex flex-col gap-2">
                      <div className="flex size-9 items-center justify-center rounded-lg bg-primary/15 text-primary">
                        <Store className="size-4" />
                      </div>
                      <span className="text-sm font-semibold text-foreground">{template.title}</span>
                      <p className="text-xs leading-relaxed text-muted-foreground">{template.description}</p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      className="w-full"
                      onClick={() => {
                        const created = template.create();
                        s.edit(() => created);
                        setSelectedId(created.tables.find((t) => t.name === "products")?.id ?? created.tables[0]?.id ?? null);
                        setViewMode("table");
                        setPane("columns");
                      }}
                    >
                      {t("appdata.empty.setupTemplate", { title: template.title })}
                    </Button>
                  </div>
                ))}

                <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-dashed border-border/70 bg-card/25 p-5 text-left transition-colors hover:border-border">
                  <div className="flex flex-col gap-2">
                    <div className="flex size-9 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                      <Layers className="size-4" />
                    </div>
                    <span className="text-sm font-semibold text-foreground">
                      {t("appdata.empty.customList")}
                    </span>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {t("appdata.empty.customListDescription")}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="w-full"
                    onClick={() => setNewName("")}
                  >
                    <Plus className="size-3.5" /> {t("appdata.empty.createCustomList")}
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : viewMode === "diagram" ? (
          <>
            <header className="flex h-12 shrink-0 items-center justify-between gap-4 border-b border-border/60 bg-card/30 px-4">
              <div className="flex items-center gap-2">
                <GitBranch className="size-3.5 text-primary" />
                <h2 className="text-xs font-semibold tracking-tight">{t("appdata.schemaMap")}</h2>
                <Badge variant="outline" className="h-5 px-1.5 font-mono text-[10px]">
                  v{s.version}
                </Badge>
                <span className="hidden text-[11px] text-muted-foreground md:inline">
                  {t("appdata.schemaMapHint")}
                </span>
              </div>
              {hasShopTables && (
                <div className="flex items-center gap-2">
                  {renderShopPagesAction?.({ projectId, canEdit })}
                  <PayOSSettingsDialog projectId={projectId} canEdit={canEdit} />
                </div>
              )}
            </header>
            <div className="min-h-0 flex-1 overflow-hidden">
              <SchemaDiagramView
                saved={s.saved}
                draft={s.draft}
                canEdit={canEdit}
                onSelectTable={selectTable}
                onEdit={s.edit}
              />
            </div>
          </>
        ) : table ? (
          <>
            <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border/60 bg-card/30 px-4">
              <div className="flex min-w-0 items-center gap-2">
                <Input
                  value={table.name}
                  disabled={!canEdit}
                  aria-label={t("appdata.listNameAria")}
                  aria-invalid={tableProblem ? true : undefined}
                  onChange={(e) => s.edit((cur) => renameTable(cur, table.id, e.target.value))}
                  className="h-7 w-44 border-transparent bg-transparent px-1.5 font-mono text-xs font-semibold shadow-none focus-visible:border-input"
                />
                {tableProblem && <span className="text-[11px] text-destructive">{tableProblem}</span>}
              </div>

              <Tabs value={activePane} onValueChange={(v) => setPane(v as Pane)}>
                <TabsList className="h-8">
                  <TabsTrigger value="rows" disabled={!savedTable} className="text-xs">
                    {t("appdata.tabs.records")}
                  </TabsTrigger>
                  <TabsTrigger value="columns" className="text-xs">
                    {t("appdata.tabs.fields", { count: table.columns.length })}
                  </TabsTrigger>
                  <TabsTrigger value="access" className="text-xs">
                    {t("appdata.tabs.permissions")}
                  </TabsTrigger>
                </TabsList>
              </Tabs>

              <div className="flex shrink-0 items-center gap-1.5">
                {hasShopTables && (
                  <>
                    {renderShopPagesAction?.({ projectId, canEdit })}
                    <PayOSSettingsDialog projectId={projectId} canEdit={canEdit} />
                  </>
                )}
                {canEdit && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 text-muted-foreground hover:text-destructive"
                    title={t("appdata.deleteList")}
                    aria-label={`Delete ${table.name}`}
                    onClick={() => s.edit((cur) => removeTable(cur, table.id))}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                )}
              </div>
            </header>

            <div className="flex-1 overflow-y-auto p-5">
              {activePane === "rows" && savedTable && (
                <RowsView
                  projectId={projectId}
                  table={savedTable}
                  schema={s.saved}
                  onSelectTable={selectTable}
                />
              )}
              {activePane === "columns" && (
                <ColumnsEditor
                  table={table}
                  schema={s.draft}
                  onEdit={s.edit}
                  onSelectTable={selectTable}
                  disabled={!canEdit}
                />
              )}
              {activePane === "access" && (
                <AccessEditor
                  table={table}
                  onEdit={s.edit}
                  disabled={!canEdit}
                  onManageUsers={onManageUsers}
                />
              )}
            </div>
          </>
        ) : null}

        {s.dirty && canEdit && (
          <footer className="flex shrink-0 items-center justify-between gap-4 border-t border-border/60 bg-card/75 px-5 py-3">
            <span
              className={cn(
                "min-w-0 truncate text-xs",
                s.problems.length > 0 ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {s.problems.length > 0 ? s.problems[0] : `Unsaved changes: ${diff.summaryText}`}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={s.discard}
                disabled={s.plan.isPending || s.save.isPending}
              >
                Discard
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void openMigrationReview()}
                disabled={s.plan.isPending || s.save.isPending || s.problems.length > 0}
              >
                {s.plan.isPending ? "Checking…" : "Preview changes"}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => void applyMigration(false)}
                disabled={s.plan.isPending || s.save.isPending || s.problems.length > 0}
              >
                {s.save.isPending ? "Saving…" : "Save changes"}
              </Button>
            </div>
          </footer>
        )}
      </div>

      <MigrationPlanDialog
        open={reviewPlan !== null}
        plan={reviewPlan}
        isApplying={s.save.isPending}
        onClose={() => setReviewPlan(null)}
        onApply={(confirmDestructive) => void applyMigration(confirmDestructive)}
      />
    </div>
  );
}
