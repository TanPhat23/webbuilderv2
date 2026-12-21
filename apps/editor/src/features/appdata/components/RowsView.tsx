import React, { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Copy,
  Link2,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { errorMessage } from "@webbuilder/site-runtime/api-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable } from "@/components/ui/data-table";
import { useTranslation } from "@/features/i18n";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import type { AppColumn, AppRow, AppSchema, AppTable, JsonValue } from "../interfaces/appdata.interface";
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

function getRowIdString(row: AppRow): string {
  return typeof row.id === "string" ? row.id : String(row.id ?? "");
}

function isImageUrl(value: string): boolean {
  return /^https?:\/\/.+\.(png|jpe?g|webp|gif|avif|svg)(\?.*)?$/i.test(value) || value.startsWith("https://images.");
}

function rowToFieldValues(columns: readonly AppColumn[], row: AppRow): Record<string, string> {
  const out: Record<string, string> = {};
  for (const col of columns) {
    const val = row[col.name];
    if (val === null || val === undefined) {
      out[col.id] = "";
      continue;
    }
    if (col.type === "relation" && typeof val === "object" && !Array.isArray(val)) {
      const targetId = val.id;
      out[col.id] = typeof targetId === "string" ? targetId : String(targetId ?? "");
      continue;
    }
    if (col.type === "bool") {
      out[col.id] = val === true ? "true" : val === false ? "false" : "";
      continue;
    }
    if (col.type === "json" && typeof val === "object") {
      out[col.id] = JSON.stringify(val, null, 2);
      continue;
    }
    out[col.id] = String(val);
  }
  return out;
}

function formatMoneyValue(value: JsonValue, currency?: string): string {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return displayValue(value);
  const formatted = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(num);
  return currency ? `${formatted} ${currency}` : formatted;
}

function formatDateValue(value: JsonValue, withTime: boolean): string {
  if (typeof value !== "string") return displayValue(value);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return withTime ? date.toLocaleString() : date.toLocaleDateString();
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
    ? `Loading ${targetTable.label || targetTable.name}…`
    : options.length === 0
      ? `No records in ${targetTable.label || targetTable.name}`
      : `Choose ${targetTable.label || targetTable.name}`;

  return (
    <Select value={value} onValueChange={onChange} disabled={rows.isLoading || options.length === 0}>
      <SelectTrigger className="h-9 text-xs" aria-label={column.label || column.name}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {options.map((row) => {
            const rowId = getRowIdString(row);
            if (!rowId) return null;
            return (
              <SelectItem key={rowId} value={rowId} className="text-xs">
                {formatOptionLabel(row, targetTable)}
              </SelectItem>
            );
          })}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

function CellValue({
  column,
  value,
  targetTable,
  onSelectTable,
}: {
  readonly column: AppColumn;
  readonly value: JsonValue | undefined;
  readonly targetTable?: AppTable;
  readonly onSelectTable?: (tableId: string) => void;
}): React.ReactElement {
  if (value === null || value === undefined || value === "") {
    return <span className="text-muted-foreground/50">—</span>;
  }

  if (targetTable) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onSelectTable?.(targetTable.id);
        }}
        className="inline-flex max-w-48 items-center gap-1 truncate rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/20"
        title={`Open ${targetTable.label || targetTable.name}`}
      >
        <Link2 className="size-3 shrink-0" />
        <span className="truncate">{formatRowLabel(value, targetTable)}</span>
      </button>
    );
  }

  if (column.type === "bool") {
    const yes = value === true;
    return <Badge variant={yes ? "secondary" : "outline"}>{yes ? "Yes" : "No"}</Badge>;
  }

  if (column.type === "enum") {
    return <Badge variant="secondary">{displayValue(value)}</Badge>;
  }

  if (column.type === "money") {
    return <span className="font-mono tabular-nums">{formatMoneyValue(value, column.config?.currency)}</span>;
  }

  if (column.type === "int" || column.type === "bigint" || column.type === "decimal") {
    return <span className="font-mono tabular-nums">{displayValue(value)}</span>;
  }

  if (column.type === "date" || column.type === "timestamptz") {
    return <span className="tabular-nums text-muted-foreground">{formatDateValue(value, column.type === "timestamptz")}</span>;
  }

  if (column.type === "file" && typeof value === "string") {
    if (isImageUrl(value)) {
      return (
        <div className="flex items-center gap-2">
          <img src={value} alt="" className="size-6 shrink-0 rounded border border-border object-cover" />
          <span className="max-w-40 truncate text-muted-foreground" title={value}>
            {value}
          </span>
        </div>
      );
    }
    return (
      <span className="block max-w-48 truncate text-muted-foreground" title={value}>
        {value}
      </span>
    );
  }

  const text = displayValue(value);
  return (
    <span className="block max-w-60 truncate" title={text}>
      {text}
    </span>
  );
}

export function RowsView({ projectId, table, schema, onSelectTable }: Props): React.ReactElement {
  const { t } = useTranslation();
  const expandCols = useMemo(
    () => table.columns.filter((c) => c.type === "relation" && c.config?.target).map((c) => c.name),
    [table.columns],
  );

  const { rows, insert, update, remove } = useAppRows(projectId, table.name, {
    sort: [{ column: "created_at", desc: true }],
    limit: 200,
    ...(expandCols.length > 0 ? { expand: expandCols } : {}),
  });

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<AppRow | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const tableById = useMemo(() => {
    const map = new Map<string, AppTable>();
    for (const t of schema.tables) map.set(t.id, t);
    return map;
  }, [schema.tables]);

  const openCreateSheet = (): void => {
    setEditingRow(null);
    setFields({});
    setSheetOpen(true);
  };

  const openEditSheet = (row: AppRow): void => {
    setEditingRow(row);
    setFields(rowToFieldValues(table.columns, row));
    setSheetOpen(true);
  };

  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    let values: AppRow;
    try {
      values = buildRowValues(table.columns, fields);
    } catch (error) {
      toast.error(errorMessage(error));
      return;
    }

    if (editingRow) {
      const id = getRowIdString(editingRow);
      update.mutate(
        { id, values },
        {
          onSuccess: () => {
            toast.success("Record updated");
            setSheetOpen(false);
            setEditingRow(null);
            setFields({});
          },
          onError: (error) => toast.error(errorMessage(error, "Could not update record")),
        },
      );
      return;
    }

    insert.mutate(values, {
      onSuccess: () => {
        toast.success("Record added");
        setSheetOpen(false);
        setFields({});
      },
      onError: (error) => toast.error(errorMessage(error, "Could not add record")),
    });
  };

  const handleBulkDelete = async (selected: AppRow[], clearSelection: () => void): Promise<void> => {
    if (selected.length === 0) return;
    setBulkDeleting(true);
    try {
      const ids = selected.map(getRowIdString).filter(Boolean);
      await Promise.all(ids.map((id) => remove.mutateAsync(id)));
      clearSelection();
      toast.success(`Deleted ${ids.length} ${ids.length === 1 ? "record" : "records"}`);
    } catch (error) {
      toast.error(errorMessage(error, "Could not delete selected records"));
    } finally {
      setBulkDeleting(false);
    }
  };

  const columns = useMemo<ColumnDef<AppRow, JsonValue | undefined>[]>(() => {
    const selectCol: ColumnDef<AppRow, JsonValue | undefined> = {
      id: "select",
      enableSorting: false,
      enableHiding: false,
      header: ({ table: t }) => (
        <Checkbox
          checked={t.getIsAllPageRowsSelected() || (t.getIsSomePageRowsSelected() && "indeterminate")}
          onCheckedChange={(value) => t.toggleAllPageRowsSelected(Boolean(value))}
          aria-label="Select all rows"
        />
      ),
      cell: ({ row }) => (
        <div onClick={(e) => e.stopPropagation()}>
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(Boolean(value))}
            aria-label="Select row"
          />
        </div>
      ),
    };

    const dataCols: ColumnDef<AppRow, JsonValue | undefined>[] = table.columns.map((col) => {
      const targetTable =
        col.type === "relation" && col.config?.target ? tableById.get(col.config.target) : undefined;
      const heading = col.label || col.name;

      return {
        id: col.name,
        accessorFn: (row) => {
          const raw = row[col.name];
          if (targetTable && raw !== null && raw !== undefined) {
            return formatRowLabel(raw, targetTable);
          }
          return raw;
        },
        header: ({ column: c }) => {
          const sorted = c.getIsSorted();
          return (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="-ml-2 h-7 px-2 text-xs font-medium text-muted-foreground hover:text-foreground"
              onClick={() => c.toggleSorting(sorted === "asc")}
            >
              {targetTable && <Link2 data-icon="inline-start" className="text-primary" />}
              <span>{heading}</span>
              {sorted === "asc" ? (
                <ArrowUp data-icon="inline-end" />
              ) : sorted === "desc" ? (
                <ArrowDown data-icon="inline-end" />
              ) : (
                <ArrowUpDown data-icon="inline-end" className="opacity-40" />
              )}
            </Button>
          );
        },
        cell: ({ row }) => (
          <CellValue
            column={col}
            value={row.original[col.name]}
            targetTable={targetTable}
            onSelectTable={onSelectTable}
          />
        ),
      };
    });

    const actionsCol: ColumnDef<AppRow, JsonValue | undefined> = {
      id: "actions",
      enableSorting: false,
      enableHiding: false,
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row }) => {
        const rowId = getRowIdString(row.original);
        return (
          <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="icon" className="size-7" aria-label="Row actions">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuGroup>
                  <DropdownMenuItem onSelect={() => openEditSheet(row.original)}>
                    <Pencil />
                    Edit record
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => {
                      void navigator.clipboard?.writeText(rowId);
                      toast.success("Record ID copied");
                    }}
                  >
                    <Copy />
                    Copy ID
                  </DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuItem
                    variant="destructive"
                    disabled={remove.isPending}
                    onSelect={() =>
                      remove.mutate(rowId, {
                        onError: (error) => toast.error(errorMessage(error, "Could not delete record")),
                      })
                    }
                  >
                    <Trash2 />
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      },
    };

    return [selectCol, ...dataCols, actionsCol];
  }, [table.columns, tableById, onSelectTable, remove]);

  if (table.columns.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">Add and save at least one field to start adding records.</p>
    );
  }

  if (rows.error) {
    return <p className="text-xs text-destructive">{errorMessage(rows.error, t("appdata.rows.loadError"))}</p>;
  }

  const tableLabel = table.label || table.name;
  const isSaving = insert.isPending || update.isPending;

  return (
    <>
      <DataTable
        columns={columns}
        data={rows.data?.rows ?? []}
        getRowId={(row) => getRowIdString(row)}
        isLoading={rows.isLoading}
        searchPlaceholder={t("appdata.rows.filterPlaceholder", { name: tableLabel.toLowerCase() })}
        emptyTitle={t("appdata.rows.emptyTitle", { name: tableLabel.toLowerCase() })}
        emptyDescription={t("appdata.rows.emptyDesc")}
        onRowClick={openEditSheet}
        renderBulkActions={(selected, clearSelection) => (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="h-8 text-xs"
            disabled={bulkDeleting}
            onClick={() => void handleBulkDelete(selected, clearSelection)}
          >
            <Trash2 data-icon="inline-start" />
            {t("appdata.rows.deleteCount", { count: selected.length })}
          </Button>
        )}
        toolbarActions={
          <Button type="button" size="sm" className="h-8 text-xs" onClick={openCreateSheet}>
            <Plus data-icon="inline-start" />
            {t("appdata.rows.addRecord")}
          </Button>
        }
      />

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="right" className="flex flex-col gap-0 p-0 sm:max-w-md">
          <SheetHeader className="border-b border-border px-5 py-4">
            <SheetTitle className="text-base">
              {editingRow
                ? t("appdata.rows.editTitle", { name: tableLabel })
                : t("appdata.rows.newTitle", { name: tableLabel })}
            </SheetTitle>
            <SheetDescription className="text-xs">
              {editingRow ? t("appdata.rows.editDesc") : t("appdata.rows.newDesc")}
            </SheetDescription>
          </SheetHeader>

          <form id="appdata-record-form" onSubmit={handleSubmit} className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
            {table.columns.map((c) => {
              const targetTable =
                c.type === "relation" && c.config?.target ? tableById.get(c.config.target) : undefined;
              const fieldLabel = c.label || c.name;
              return (
                <div key={c.id} className="flex flex-col gap-1.5">
                  <Label htmlFor={`field-${c.id}`} className="flex items-center gap-1.5 text-xs">
                    {targetTable && <Link2 className="size-3 text-primary" />}
                    <span>{fieldLabel}</span>
                    {!c.nullable && <span className="text-destructive">*</span>}
                    {targetTable && (
                      <span className="font-mono text-[10px] font-normal text-primary">
                        → {targetTable.label || targetTable.name}
                      </span>
                    )}
                  </Label>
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
                      <SelectTrigger id={`field-${c.id}`} className="h-9 text-xs" aria-label={fieldLabel}>
                        <SelectValue placeholder="Choose" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {(c.config?.enumValues ?? []).map((v) => (
                            <SelectItem key={v} value={v} className="text-xs">
                              {v}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  ) : c.type === "bool" ? (
                    <Select value={fields[c.id] ?? ""} onValueChange={(v) => setFields((f) => ({ ...f, [c.id]: v }))}>
                      <SelectTrigger id={`field-${c.id}`} className="h-9 text-xs" aria-label={fieldLabel}>
                        <SelectValue placeholder="Choose" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value="true" className="text-xs">
                            Yes
                          </SelectItem>
                          <SelectItem value="false" className="text-xs">
                            No
                          </SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  ) : c.type === "longtext" || c.type === "json" ? (
                    <Textarea
                      id={`field-${c.id}`}
                      rows={c.type === "json" ? 4 : 3}
                      className={c.type === "json" ? "font-mono text-xs" : "text-xs"}
                      value={fields[c.id] ?? ""}
                      placeholder={c.nullable ? "Optional" : "Required"}
                      onChange={(e) => setFields((f) => ({ ...f, [c.id]: e.target.value }))}
                    />
                  ) : (
                    <Input
                      id={`field-${c.id}`}
                      className="h-9 text-xs"
                      value={fields[c.id] ?? ""}
                      placeholder={c.nullable ? "Optional" : "Required"}
                      onChange={(e) => setFields((f) => ({ ...f, [c.id]: e.target.value }))}
                    />
                  )}
                </div>
              );
            })}
          </form>

          <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
            <Button type="button" variant="outline" size="sm" onClick={() => setSheetOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="appdata-record-form" size="sm" disabled={isSaving}>
              {editingRow ? "Save changes" : "Add record"}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
