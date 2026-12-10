import React, { useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { errorMessage } from "@webbuilder/site-runtime/api-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AppTable } from "../interfaces/appdata.interface";
import { useAppRows } from "../hooks/useAppRows";
import { buildRowValues, displayValue } from "../lib/row-values";

interface Props {
  readonly projectId: string;
  /** The saved table: rows exist only for what the database already has. */
  readonly table: AppTable;
}

export function RowsView({ projectId, table }: Props): React.ReactElement {
  const { rows, insert, remove } = useAppRows(projectId, table.name, {
    sort: [{ column: "created_at", desc: true }],
    limit: 50,
  });
  const [fields, setFields] = useState<Record<string, string>>({});

  const submit = (e: React.FormEvent) => {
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
          {table.columns.map((c) => (
            <label key={c.id} className="flex flex-col gap-1 text-[11px] text-muted-foreground">
              {c.name}
              {c.type === "enum" ? (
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
          ))}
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
                {table.columns.map((c) => (
                  <TableHead key={c.id} className="text-xs">{c.name}</TableHead>
                ))}
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.data?.rows.map((row) => (
                <TableRow key={String(row.id)}>
                  {table.columns.map((c) => (
                    <TableCell key={c.id} className="max-w-64 truncate font-mono text-xs">
                      {displayValue(row[c.name])}
                    </TableCell>
                  ))}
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
