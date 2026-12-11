import React, { useState } from "react";
import { toast } from "sonner";
import { Database, Plus, Table2, Trash2 } from "lucide-react";
import { errorMessage } from "@webbuilder/site-runtime/api-error";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import type { SchemaPlan } from "../interfaces/appdata.interface";
import { useAppSchema, type SaveOutcome } from "../hooks/useAppSchema";
import { addTable, nameProblem, removeTable, renameTable, toName } from "../lib/schema-editing";
import { TEMPLATES } from "../lib/templates";
import { AccessEditor } from "./AccessEditor";
import { ColumnsEditor } from "./ColumnsEditor";
import { RowsView } from "./RowsView";
import { StorefrontPageCode } from "./StorefrontPageCode";
import { PayOSSettingsDialog } from "./PayOSSettingsDialog";

type Pane = "columns" | "access" | "rows";

interface Props {
  readonly projectId: string;
  /** Whether the user may change the schema and rows (the cms:edit permission). */
  readonly canEdit?: boolean;
}

export function AppDataWorkspace({ projectId, canEdit = true }: Props): React.ReactElement {
  const s = useAppSchema(projectId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pane, setPane] = useState<Pane>("columns");
  const [newName, setNewName] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<SchemaPlan | null>(null);

  const table = s.draft.tables.find((t) => t.id === selectedId) ?? s.draft.tables[0];
  const savedTable = s.saved.tables.find((t) => t.id === table?.id);

  if (s.isLoading) return <p className="p-6 text-xs text-muted-foreground">Loading…</p>;
  if (s.error) {
    return <p className="p-6 text-xs text-destructive">{errorMessage(s.error, "Could not load the data tables")}</p>;
  }

  const report = (outcome: SaveOutcome): void => {
    switch (outcome.kind) {
      case "saved":
        toast.success("Tables saved");
        setConfirm(null);
        break;
      case "needs_confirmation":
        setConfirm(outcome.plan);
        break;
      case "stale":
        toast.error("Someone else changed these tables. Reload to see their changes.");
        break;
      case "data_conflict":
        toast.error(outcome.message);
        break;
      case "invalid":
        toast.error(outcome.message);
        break;
    }
  };

  const save = (confirmDestructive: boolean): void =>
    s.save.mutate(confirmDestructive, {
      onSuccess: report,
      onError: (error) => toast.error(errorMessage(error, "Could not save the tables")),
    });

  const createTable = (e: React.FormEvent): void => {
    e.preventDefault();
    const name = toName(newName ?? "");
    const problem = nameProblem(name, s.draft.tables.map((t) => t.name), "table");
    if (problem) {
      toast.error(problem);
      return;
    }
    const added = addTable(s.draft, name, (newName ?? "").trim());
    s.edit(() => added.schema);
    setSelectedId(added.table.id);
    setPane("columns");
    setNewName(null);
  };

  const tableProblem = table
    ? nameProblem(table.name, s.draft.tables.filter((t) => t.id !== table.id).map((t) => t.name), "table")
    : undefined;

  return (
    <div className="flex h-full w-full min-h-0 flex-row overflow-hidden bg-background text-foreground">
      <aside className="flex w-64 shrink-0 flex-col border-r border-border/60 bg-card/50">
        <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-border/50 px-4">
          <div className="flex size-7 items-center justify-center rounded-lg bg-primary/15 text-primary">
            <Database className="size-4" />
          </div>
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-semibold tracking-tight">Tables</span>
            <span className="truncate text-[11px] text-muted-foreground">Your app&apos;s database</span>
          </div>
        </div>
        <div className="flex flex-1 flex-col gap-1 overflow-y-auto p-3">
          {s.draft.tables.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSelectedId(t.id)}
              className={cn(
                "flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-accent",
                t.id === table?.id && "bg-accent font-medium",
              )}
            >
              <Table2 className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">{t.label || t.name}</span>
              {!s.saved.tables.some((x) => x.id === t.id) && (
                <span className="ml-auto rounded bg-primary/15 px-1.5 text-[10px] text-primary">new</span>
              )}
            </button>
          ))}
          {s.saved.tables.some((x) => x.name === "products") && s.saved.tables.some((x) => x.name === "orders") && (
            <>
              <StorefrontPageCode />
              <PayOSSettingsDialog projectId={projectId} canEdit={canEdit} />
            </>
          )}
          {canEdit &&
            (newName === null ? (
              <Button type="button" variant="ghost" size="sm" className="justify-start" onClick={() => setNewName("")}>
                <Plus className="size-3.5" /> New table
              </Button>
            ) : (
              <form onSubmit={createTable} className="flex flex-col gap-2 rounded-lg border border-border/70 bg-background p-2.5">
                <Input autoFocus className="h-8 text-xs" placeholder="Table name, e.g. Products" value={newName} onChange={(e) => setNewName(e.target.value)} />
                <div className="flex justify-end gap-1.5">
                  <Button type="button" variant="ghost" size="xs" onClick={() => setNewName(null)}>Cancel</Button>
                  <Button type="submit" size="xs">Create</Button>
                </div>
              </form>
            ))}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {!table ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center text-xs text-muted-foreground">
            <p>No tables yet. Create one to start storing products, orders, bookings or anything else your app needs.</p>
            {canEdit &&
              TEMPLATES.map((template) => (
                <div key={template.id} className="flex max-w-sm flex-col items-center gap-2 rounded-lg border border-border/70 bg-card/40 p-4">
                  <span className="text-sm font-semibold text-foreground">{template.title}</span>
                  <span>{template.description}</span>
                  <span className="text-[11px]">{template.notIncluded}</span>
                  <Button type="button" size="sm" onClick={() => s.edit(() => template.create())}>
                    Start with this
                  </Button>
                  {template.id === "shop" && <StorefrontPageCode showNotes />}
                </div>
              ))}
          </div>
        ) : (
          <>
            <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border/60 px-5">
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
              {pane === "columns" && <ColumnsEditor table={table} schema={s.draft} onEdit={s.edit} disabled={!canEdit} />}
              {pane === "access" && <AccessEditor table={table} onEdit={s.edit} disabled={!canEdit} />}
              {pane === "rows" && savedTable && <RowsView projectId={projectId} table={savedTable} />}
            </div>
          </>
        )}

        {s.dirty && canEdit && (
          <footer className="flex shrink-0 items-center justify-between gap-4 border-t border-border/60 bg-card/60 px-5 py-3">
            <span className={cn("min-w-0 truncate text-xs", s.problems.length > 0 ? "text-destructive" : "text-muted-foreground")}>
              {s.problems.length > 0 ? s.problems[0] : "You have unsaved changes to your tables."}
            </span>
            <div className="flex shrink-0 gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={s.discard} disabled={s.save.isPending}>
                Discard
              </Button>
              <Button type="button" size="sm" onClick={() => save(false)} disabled={s.save.isPending || s.problems.length > 0}>
                {s.save.isPending ? "Saving…" : "Save changes"}
              </Button>
            </div>
          </footer>
        )}
      </div>

      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove data from your app?</AlertDialogTitle>
            <AlertDialogDescription>
              These changes hide tables or columns. The data is kept for a while, then deleted for good.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="flex flex-col gap-1.5 text-xs">
            {confirm?.steps
              .filter((step) => step.class === "destructive")
              .map((step) => (
                <li key={step.description} className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2">
                  {step.description}
                  {step.affectedRows !== undefined && (
                    <span className="ml-1 text-muted-foreground">
                      ({step.affectedRows} {step.affectedRows === 1 ? "row" : "rows"})
                    </span>
                  )}
                </li>
              ))}
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep my data</AlertDialogCancel>
            <AlertDialogAction onClick={() => save(true)}>Remove it</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
