import React, { useMemo, useState } from "react";
import { toast } from "sonner";
import { Link2, Plus, Trash2 } from "lucide-react";
import { errorMessage } from "@webbuilder/site-runtime/api-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AppColumn, AppSchema, AppTable } from "../interfaces/appdata.interface";
import { useAppRows } from "../hooks/useAppRows";
import { buildRowValues, displayValue } from "../lib/row-values";
import { formatOptionLabel, formatRowLabel } from "../lib/schema-relations";

interface Props {
  readonly projectId: string;
  /** The saved table: rows exist only for what the database already has. */
  readonly table: AppTable;
  readonly schema: AppSchema;
  readonly onSelectTable?: (tableId: string) => void;
}

function RelationFieldSelect({
  projectId,
  column,
  targetTable,
  value,
  onChange,
}: {
  readonly projectId: string;
  readonly column: AppColumn;
  readonly targetTable: AppTable;
  readonly value: string;
  readonly onChange: (next: string) => void;
}): React.ReactElement {
  const { rows } = useAppRows(projectId, targetTable.name, {
    sort: [{ column: "created_at", desc: true }],
    limit: 50,
  });

  const options = rows.data?.rows ?? [];
  const placeholder = rows.isLoading
    ? `Loading ${targetTable.name}…`
    : options.length === 0
      ? `No rows in ${targetTable.name}`
      : `Choose ${targetTable.name}`;

  return (
    <Select value={value} onValueChange={onChange} disabled={rows.isLoading || options.length === 0}>
      <SelectTrigger className="h-8 text-xs" aria-label={column.name}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((row) => {
          const rowId = typeof row.id === "string" ? row.id : String(row.id ?? "");
          if (!rowId) return null;
          return (
            <SelectItem key={rowId} value={rowId} className="text-xs">
              {formatOptionLabel(row, targetTable)}
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}

export function RowsView({ projectId, table, schema, onSelectTable }: Props): React.ReactElement {
  const expandCols = useMemo(
    () => table.columns.filter((c) => c.type === "relation" && c.config?.target).map((c) => c.name),
    [table.columns],
  );

  const { rows, insert, remove } = useAppRows(projectId, table.name, {
    sort: [{ column: "created_at", desc: true }],
    limit: 50,
    ...(expandCols.length > 0 ? { expand: expandCols } : {}),
  });
  const [fields, setFields] = useState<Record<string, string>>({});

  const tableById = useMemo(() => {
    const map = new Map<string, AppTable>();
    for (const t of schema.tables) map.set(t.id, t);
    return map;
  }, [schema.tables]);

  const submit = (e: React.FormEvent): void => {
    e.preventDefault();
    let values;
    try {
      values = buildRowValues(table.columns, fields);
    } catch (error) {
      toast.error(errorMessage(error));
      return;
    }
    insert.mutate(values, {
      onSuccess: () => setFields({}),
      onError: (error) => toast.error(errorMessage(error, "Could not add the row")),
    });
  };

  if (table.columns.length === 0) {
    return <p className="text-xs text-muted-foreground">Add and save at least one column to start adding rows.</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={submit} className="flex flex-col gap-2 rounded-lg border border-border/70 bg-card/40 p-3">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-2">
          {table.columns.map((c) => {
            const targetTable =
              c.type === "relation" && c.config?.target ? tableById.get(c.config.target) : undefined;
            return (
              <label key={c.id} className="flex flex-col gap-1 text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1">
                  {targetTable && <Link2 className="size-3 text-primary" />}
                  {c.name}
                  {targetTable && <span className="font-mono text-[10px] text-primary">→ {targetTable.name}</span>}
                </span>
                {targetTable ? (
                  <RelationFieldSelect
                    projectId={projectId}
                    column={c}
                    targetTable={targetTable}
                    value={fields[c.id] ?? ""}
                    onChange={(v) => setFields((f) => ({ ...f, [c.id]: v }))}
                  />
                ) : c.type === "enum" ? (
                  <Select value={fields[c.id] ?? ""} onValueChange={(v) => setFields((f) => ({ ...f, [c.id]: v }))}>
                    <SelectTrigger className="h-8 text-xs" aria-label={c.name}>
                      <SelectValue placeholder="Choose" />
                    </SelectTrigger>
                    <SelectContent>
                      {(c.config?.enumValues ?? []).map((v) => (
                        <SelectItem key={v} value={v} className="text-xs">
                          {v}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : c.type === "bool" ? (
                  <Select value={fields[c.id] ?? ""} onValueChange={(v) => setFields((f) => ({ ...f, [c.id]: v }))}>
                    <SelectTrigger className="h-8 text-xs" aria-label={c.name}>
                      <SelectValue placeholder="Choose" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="true" className="text-xs">Yes</SelectItem>
                      <SelectItem value="false" className="text-xs">No</SelectItem>
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    className="h-8 text-xs"
                    value={fields[c.id] ?? ""}
                    placeholder={c.nullable ? "optional" : "required"}
                    onChange={(e) => setFields((f) => ({ ...f, [c.id]: e.target.value }))}
                  />
                )}
              </label>
            );
          })}
        </div>
        <Button type="submit" size="sm" className="self-start" disabled={insert.isPending}>
          <Plus className="size-3.5" /> Add row
        </Button>
      </form>

      {rows.isLoading ? (
        <p className="text-xs text-muted-foreground">Loading…</p>
      ) : rows.error ? (
        <p className="text-xs text-destructive">{errorMessage(rows.error, "Could not load rows")}</p>
      ) : (rows.data?.rows.length ?? 0) === 0 ? (
        <p className="text-xs text-muted-foreground">No rows yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border/70">
          <Table>
            <TableHeader>
              <TableRow>
                {table.columns.map((c) => {
                  const targetTable =
                    c.type === "relation" && c.config?.target ? tableById.get(c.config.target) : undefined;
                  return (
                    <TableHead key={c.id} className="text-xs">
                      <span className="inline-flex items-center gap-1">
                        {targetTable && <Link2 className="size-3 text-primary" />}
                        {c.name}
                      </span>
                    </TableHead>
                  );
                })}
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.data?.rows.map((row) => (
                <TableRow key={String(row.id)}>
                  {table.columns.map((c) => {
                    const targetTable =
                      c.type === "relation" && c.config?.target ? tableById.get(c.config.target) : undefined;
                    const cellVal = row[c.name];
                    return (
                      <TableCell key={c.id} className="max-w-64 truncate font-mono text-xs">
                        {targetTable && cellVal !== null && cellVal !== undefined ? (
                          <button
                            type="button"
                            onClick={() => onSelectTable?.(targetTable.id)}
                            className="inline-flex max-w-full items-center gap-1 truncate rounded bg-primary/10 px-1.5 py-0.5 font-sans text-[11px] text-primary hover:bg-primary/20"
                            title={`Open ${targetTable.name}`}
                          >
                            <Link2 className="size-3 shrink-0" />
                            <span className="truncate">{formatRowLabel(cellVal, targetTable)}</span>
                          </button>
                        ) : (
                          displayValue(cellVal)
                        )}
                      </TableCell>
                    );
                  })}
                  <TableCell>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-7 text-muted-foreground hover:text-destructive"
                      aria-label="Delete row"
                      disabled={remove.isPending}
                      onClick={() =>
                        remove.mutate(String(row.id), {
                          onError: (error) => toast.error(errorMessage(error, "Could not delete the row")),
                        })
                      }
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
