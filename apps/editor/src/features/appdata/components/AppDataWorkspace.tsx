import React, { useMemo, useState } from "react";
import { toast } from "sonner";
import { Database, GitBranch, Plus, Table2, Trash2 } from "lucide-react";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import { errorMessage } from "@webbuilder/site-runtime/api-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { StorefrontPageCode } from "./StorefrontPageCode";

interface Props {
  readonly projectId: string;
  readonly canEdit?: boolean;
}

type Pane = "columns" | "access" | "rows";
type ViewMode = "table" | "diagram";

/**
 * Schema designer, visual ER relations map, migration reviewer, and data browser for one project.
 */
export function AppDataWorkspace({ projectId, canEdit = true }: Props): React.ReactElement {
  const s = useAppSchema(projectId);
  const [viewMode, setViewMode] = useState<ViewMode>("diagram");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pane, setPane] = useState<Pane>("columns");
  const [newName, setNewName] = useState<string | null>(null);
  const [reviewPlan, setReviewPlan] = useState<SchemaPlan | null>(null);

  const table = s.draft.tables.find((t) => t.id === selectedId) ?? s.draft.tables[0] ?? null;
  const savedTable = table ? s.saved.tables.find((t) => t.id === table.id) ?? null : null;
  const diff = useMemo(() => summarizeSchemaDiff(s.saved, s.draft), [s.saved, s.draft]);
  const relationCount = useMemo(() => listSchemaRelations(s.draft).length, [s.draft]);
  const hasShopTables = useMemo(
    () => s.saved.tables.some((x) => x.name === "products") && s.saved.tables.some((x) => x.name === "orders"),
    [s.saved.tables],
  );

  if (s.isLoading) {
    return <div className="p-6 text-xs text-muted-foreground">Loading tables…</div>;
  }
  if (s.error) {
    return (
      <div className="flex flex-col items-start gap-2 p-6 text-xs">
        <p className="text-destructive">{errorMessage(s.error, "Could not load your tables")}</p>
        <Button type="button" size="sm" variant="outline" onClick={() => void s.reload()}>
          Try again
        </Button>
      </div>
    );
  }

  const openMigrationReview = async (): Promise<void> => {
    try {
      const plan = await s.plan.mutateAsync();
      setReviewPlan(plan);
    } catch (error) {
      toast.error(errorMessage(error, "Could not generate migration plan"));
    }
  };

  const applyMigration = async (confirmDestructive: boolean): Promise<void> => {
    try {
      const outcome = await s.save.mutateAsync(confirmDestructive);
      switch (outcome.kind) {
        case "saved":
          setReviewPlan(null);
          toast.success(`Migrated to schema v${outcome.version}`);
          return;
        case "needs_confirmation":
          setReviewPlan(outcome.plan);
          return;
        case "stale":
          setReviewPlan(null);
          toast.error("Someone else changed these tables. Reloading the latest version.");
          void s.reload();
          return;
        case "data_conflict":
          setReviewPlan(null);
          toast.error(
            outcome.rows !== undefined
              ? `${outcome.message} (${outcome.rows} rows)`
              : outcome.message,
          );
          return;
        case "invalid":
          setReviewPlan(null);
          toast.error(outcome.message);
      }
    } catch (error) {
      toast.error(errorMessage(error, "Could not apply migration"));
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
            <Database className="size-3.5 shrink-0 text-primary" />
            <span className="truncate text-xs font-semibold tracking-tight">App Database</span>
          </div>
          <Badge variant="outline" className="h-5 shrink-0 px-1.5 font-mono text-[10px]">
            v{s.version}
          </Badge>
        </div>

        <div className="flex flex-1 flex-col gap-1 overflow-y-auto p-2.5">
          {s.draft.tables.length > 0 && (
            <button
              type="button"
              onClick={() => setViewMode("diagram")}
              className={cn(
                "mb-2 flex items-center gap-2 rounded-lg border border-transparent px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-accent/70",
                viewMode === "diagram" && "border-primary/25 bg-primary/10 font-medium text-primary",
              )}
            >
              <GitBranch className="size-3.5 shrink-0" />
              <span className="truncate">Schema Map</span>
              {relationCount > 0 && (
                <span className="ml-auto rounded-full bg-background/80 px-1.5 font-mono text-[10px] text-muted-foreground">
                  {relationCount}
                </span>
              )}
            </button>
          )}

          <div className="flex items-center justify-between px-2 pt-1 pb-1">
            <span className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
              Tables
            </span>
            {canEdit && (
              <button
                type="button"
                onClick={() => setNewName("")}
                title="New table"
                aria-label="New table"
                className="flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <Plus className="size-3.5" />
              </button>
            )}
          </div>

          {s.draft.tables.map((t) => {
            const prev = s.saved.tables.find((x) => x.id === t.id);
            const isNew = !prev;
            const isEdited = Boolean(prev) && JSON.stringify(prev) !== JSON.stringify(t);
            const isActive = viewMode === "table" && t.id === table?.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => selectTable(t.id)}
                className={cn(
                  "flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-accent/70",
                  isActive ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Table2 className="size-3.5 shrink-0 opacity-70" />
                <span className="truncate">{t.label || t.name}</span>
                <span className="ml-auto flex items-center gap-1.5">
                  {isNew && <span className="size-1.5 rounded-full bg-sky-400" title="New table" />}
                  {isEdited && <span className="size-1.5 rounded-full bg-amber-400" title="Modified" />}
                  <span className="font-mono text-[10px] text-muted-foreground/70">{t.columns.length}</span>
                </span>
              </button>
            );
          })}

          {canEdit && newName !== null && (
            <form onSubmit={createTable} className="mt-1 flex flex-col gap-2 rounded-lg border border-border/70 bg-background p-2.5">
              <Input
                autoFocus
                className="h-7 text-xs"
                placeholder="Table name, e.g. Products"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
              <div className="flex justify-end gap-1.5">
                <Button type="button" variant="ghost" size="xs" onClick={() => setNewName(null)}>
                  Cancel
                </Button>
                <Button type="submit" size="xs">
                  Create
                </Button>
              </div>
            </form>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {s.draft.tables.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center text-xs text-muted-foreground">
            <p>No tables yet. Create one to start storing products, orders, bookings or anything else your app needs.</p>
            {canEdit &&
              TEMPLATES.map((template) => (
                <div key={template.id} className="flex max-w-sm flex-col items-center gap-2 rounded-lg border border-border/70 bg-card/40 p-4">
                  <span className="text-sm font-semibold text-foreground">{template.title}</span>
                  <span>{template.description}</span>
                  <span className="text-[11px]">{template.notIncluded}</span>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      s.edit(() => template.create());
                      setViewMode("diagram");
                    }}
                  >
                    Start with this
                  </Button>
                  {template.id === "shop" && <StorefrontPageCode showNotes />}
                </div>
              ))}
          </div>
        ) : viewMode === "diagram" ? (
          <>
            <header className="flex h-12 shrink-0 items-center justify-between gap-4 border-b border-border/60 bg-card/30 px-4">
              <div className="flex items-center gap-2">
                <GitBranch className="size-3.5 text-primary" />
                <h2 className="text-xs font-semibold tracking-tight">Schema Map</h2>
                <span className="hidden text-[11px] text-muted-foreground sm:inline">
                  Drag cards to arrange · Double-click to edit
                </span>
              </div>
              {hasShopTables && (
                <div className="flex items-center gap-2">
                  <StorefrontPageCode compact />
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
            <header className="flex h-12 shrink-0 items-center justify-between gap-4 border-b border-border/60 bg-card/30 px-4">
              <div className="flex min-w-0 flex-col">
                <Input
                  value={table.name}
                  disabled={!canEdit}
                  aria-label="Table name"
                  aria-invalid={tableProblem ? true : undefined}
                  onChange={(e) => s.edit((cur) => renameTable(cur, table.id, e.target.value))}
                  className="h-7 w-56 border-transparent bg-transparent px-1 font-mono text-sm font-semibold shadow-none focus-visible:border-input"
                />
                {tableProblem && <span className="px-1 text-[11px] text-destructive">{tableProblem}</span>}
              </div>
              <Tabs value={pane} onValueChange={(v) => setPane(v as Pane)}>
                <TabsList>
                  <TabsTrigger value="columns">Columns</TabsTrigger>
                  <TabsTrigger value="access">Who can do what</TabsTrigger>
                  <TabsTrigger value="rows" disabled={!savedTable}>Rows</TabsTrigger>
                </TabsList>
              </Tabs>
              {canEdit && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 text-muted-foreground hover:text-destructive"
                  title="Delete table"
                  aria-label={`Delete table ${table.name}`}
                  onClick={() => s.edit((cur) => removeTable(cur, table.id))}
                >
                  <Trash2 className="size-4" />
                </Button>
              )}
            </header>

            <div className="flex-1 overflow-y-auto p-5">
              {pane === "columns" && (
                <ColumnsEditor
                  table={table}
                  schema={s.draft}
                  onEdit={s.edit}
                  onSelectTable={selectTable}
                  disabled={!canEdit}
                />
              )}
              {pane === "access" && <AccessEditor table={table} onEdit={s.edit} disabled={!canEdit} />}
              {pane === "rows" && savedTable && (
                <RowsView
                  projectId={projectId}
                  table={savedTable}
                  schema={s.saved}
                  onSelectTable={selectTable}
                />
              )}
            </div>
          </>
        ) : null}

        {s.dirty && canEdit && (
          <footer className="flex shrink-0 items-center justify-between gap-4 border-t border-border/60 bg-card/70 px-5 py-3">
            <div className="flex min-w-0 items-center gap-2 text-xs">
              <Badge variant="outline" className="shrink-0 font-mono text-[10px]">
                v{s.version} draft
              </Badge>
              <span
                className={cn(
                  "min-w-0 truncate",
                  s.problems.length > 0 ? "text-destructive" : "text-muted-foreground",
                )}
              >
                {s.problems.length > 0 ? s.problems[0] : diff.summaryText}
              </span>
            </div>
            <div className="flex shrink-0 gap-2">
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
                size="sm"
                onClick={() => void openMigrationReview()}
                disabled={s.plan.isPending || s.save.isPending || s.problems.length > 0}
              >
                {s.plan.isPending ? "Planning…" : "Review migration"}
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
