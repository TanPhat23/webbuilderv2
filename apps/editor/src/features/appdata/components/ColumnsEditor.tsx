import React from "react";
import {
  Braces,
  Calendar,
  Clock,
  DollarSign,
  FileImage,
  Fingerprint,
  Hash,
  KeyRound,
  Link2,
  ListChecks,
  Plus,
  Sparkles,
  ToggleLeft,
  Trash2,
  Type,
  X,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  COLUMN_TYPES,
  type AppColumn,
  type AppIndex,
  type AppSchema,
  type AppTable,
  type ColumnType,
  type OnDelete,
} from "../interfaces/appdata.interface";
import {
  addColumn,
  addIndex,
  defaultColumn,
  hasSingleColumnIndex,
  MAX_INDEX_COLUMNS,
  nameProblem,
  removeColumn,
  removeIndex,
  toggleSingleColumnIndex,
  toName,
  updateColumn,
  updateIndex,
} from "../lib/schema-editing";
import { incomingRelations, suggestRelationColumnName } from "../lib/schema-relations";

const TYPE_LABELS: Record<ColumnType, string> = {
  text: "Short text",
  longtext: "Long text",
  int: "Number (whole)",
  bigint: "Number (large)",
  decimal: "Number (decimal)",
  money: "Money",
  bool: "Yes / no",
  date: "Date",
  timestamptz: "Date & time",
  uuid: "UUID",
  json: "JSON",
  enum: "Choice",
  file: "File / image",
  relation: "Relation",
};

const ON_DELETE_LABELS: Record<OnDelete, string> = {
  set_null: "On delete: clear link (set null)",
  restrict: "On delete: block delete (restrict)",
  cascade: "On delete: delete linked rows (cascade)",
};

function TypeIcon({ type }: { readonly type: ColumnType }): React.ReactElement {
  const cls = "size-3.5 shrink-0 text-muted-foreground";
  switch (type) {
    case "text":
    case "longtext":
      return <Type className={cls} />;
    case "int":
    case "bigint":
    case "decimal":
      return <Hash className={cls} />;
    case "money":
      return <DollarSign className={cls} />;
    case "bool":
      return <ToggleLeft className={cls} />;
    case "date":
      return <Calendar className={cls} />;
    case "timestamptz":
      return <Clock className={cls} />;
    case "uuid":
      return <Fingerprint className={cls} />;
    case "json":
      return <Braces className={cls} />;
    case "enum":
      return <ListChecks className={cls} />;
    case "file":
      return <FileImage className={cls} />;
    case "relation":
      return <Link2 className="size-3.5 shrink-0 text-primary" />;
  }
}

interface Props {
  readonly table: AppTable;
  readonly schema: AppSchema;
  readonly onEdit: (fn: (current: AppSchema) => AppSchema) => void;
  readonly onSelectTable?: (tableId: string) => void;
  readonly disabled?: boolean;
}

export function ColumnsEditor({ table, schema, onEdit, onSelectTable, disabled }: Props): React.ReactElement {
  const patch = (c: AppColumn, p: Partial<Omit<AppColumn, "id">>): void =>
    onEdit((s) => updateColumn(s, table.id, c.id, p));
  const incoming = incomingRelations(schema, table.id);
  const defaultRelationTarget =
    schema.tables.find((t) => t.id !== table.id) ?? schema.tables[0];
  const indexes = table.indexes ?? [];
  const colById = new Map<string, AppColumn>(table.columns.map((c) => [c.id, c]));

  const unindexedRelations = table.columns.filter(
    (c) => c.type === "relation" && !hasSingleColumnIndex(table, c.id) && !c.unique,
  );

  const handleAddColumn = (): void => {
    const taken = new Set(table.columns.map((c) => c.name));
    let name = "new_column";
    for (let i = 2; taken.has(name); i++) name = `new_column_${i}`;
    onEdit((s) => addColumn(s, table.id, defaultColumn("text", toName(name))));
  };

  const handleAddRelation = (): void => {
    if (!defaultRelationTarget) return;
    const name = suggestRelationColumnName(
      defaultRelationTarget.name,
      table.columns.map((c) => c.name),
    );
    const col = defaultColumn("relation", name);
    onEdit((s) => {
      const next = addColumn(s, table.id, {
        ...col,
        config: { target: defaultRelationTarget.id, onDelete: "restrict" },
      });
      return addIndex(next, table.id, [col.id], false);
    });
  };

  const handleIndexAllForeignKeys = (): void => {
    onEdit((s) => {
      let next = s;
      for (const rel of unindexedRelations) {
        next = addIndex(next, table.id, [rel.id], false);
      }
      return next;
    });
  };

  const handleAddIndex = (): void => {
    const firstCol = table.columns.find((c) => c.type !== "json") ?? table.columns[0];
    if (!firstCol) return;
    onEdit((s) => addIndex(s, table.id, [firstCol.id], false));
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>System fields included automatically:</span>
          <span className="inline-flex flex-wrap items-center gap-1">
            {(["id", "created_at", "updated_at", "owner_id"] as const).map((sys) => (
              <Badge key={sys} variant="secondary" className="h-5 px-1.5 font-mono text-[10px] font-normal">
                {sys}
              </Badge>
            ))}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" className="h-7 text-xs" disabled={disabled} onClick={handleAddColumn}>
            <Plus className="size-3.5" /> Add field
          </Button>
          {defaultRelationTarget && (
            <Button type="button" variant="outline" size="sm" className="h-7 text-xs" disabled={disabled} onClick={handleAddRelation}>
              <Link2 className="size-3.5" /> Add relation
            </Button>
          )}
        </div>
      </div>

      {incoming.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border/60 bg-muted/25 px-3 py-2 text-xs text-muted-foreground">
          <Link2 className="size-3.5 shrink-0 text-primary" />
          <span>Referenced by:</span>
          {incoming.map((edge) => (
            <button
              key={edge.id}
              type="button"
              onClick={() => onSelectTable?.(edge.fromTableId)}
              className="rounded border border-border/60 bg-background px-2 py-0.5 font-mono text-[11px] text-foreground transition-colors hover:border-primary/50 hover:text-primary"
            >
              {edge.fromTableName}.{edge.columnName} ({edge.onDelete})
            </button>
          ))}
        </div>
      )}

      {table.columns.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border/70 p-6 text-center text-xs text-muted-foreground">
          No fields yet. Add a field or relation above.
        </div>
      ) : (
        <div className="divide-y divide-border/60 overflow-hidden rounded-lg border border-border/70 bg-card/30">
          {table.columns.map((c) => {
            const others = table.columns.filter((x) => x.id !== c.id).map((x) => x.name);
            const problem = nameProblem(c.name, others, "column");
            const isIndexed = c.unique === true || hasSingleColumnIndex(table, c.id);
            const hasExtraSettings =
              c.type === "text" ||
              c.type === "decimal" ||
              c.type === "money" ||
              c.type === "enum" ||
              c.type === "relation";

            return (
              <div key={c.id} className="flex flex-col gap-2.5 px-3.5 py-3 transition-colors hover:bg-muted/20">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex min-w-[180px] flex-1 items-center gap-2">
                    <TypeIcon type={c.type} />
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <Input
                        value={c.name}
                        disabled={disabled}
                        aria-label="Column name"
                        aria-invalid={problem ? true : undefined}
                        onChange={(e) => patch(c, { name: e.target.value })}
                        className="h-8 font-mono text-xs"
                      />
                      {problem && <span className="text-[11px] text-destructive">{problem}</span>}
                    </div>
                  </div>

                  <Select
                    value={c.type}
                    disabled={disabled}
                    onValueChange={(type) => onEdit((s) => retype(s, table.id, c, type as ColumnType))}
                  >
                    <SelectTrigger className="h-8 w-44 text-xs" aria-label="Column type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {COLUMN_TYPES.map((t) => (
                        <SelectItem key={t} value={t} className="text-xs">
                          {TYPE_LABELS[t]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <div className="flex flex-wrap items-center gap-3 pl-1 text-xs">
                    <label className="flex cursor-pointer items-center gap-1.5 text-muted-foreground hover:text-foreground">
                      <Switch
                        checked={!c.nullable}
                        disabled={disabled}
                        onCheckedChange={(required) => {
                          if (required && c.type === "relation" && c.config?.onDelete === "set_null") {
                            patch(c, { nullable: false, config: { ...c.config, onDelete: "restrict" } });
                          } else {
                            patch(c, { nullable: !required });
                          }
                        }}
                      />
                      <span>Required</span>
                    </label>

                    {c.type !== "json" && c.type !== "bool" && (
                      <label className="flex cursor-pointer items-center gap-1.5 text-muted-foreground hover:text-foreground">
                        <Switch
                          checked={c.unique === true}
                          disabled={disabled}
                          onCheckedChange={(unique) => patch(c, { unique })}
                        />
                        <span>Unique</span>
                      </label>
                    )}

                    {c.type !== "json" && (
                      <label
                        className="flex cursor-pointer items-center gap-1.5 text-muted-foreground hover:text-foreground"
                        title={
                          c.unique
                            ? "Unique columns are automatically indexed"
                            : "Create a database index on this column for fast queries"
                        }
                      >
                        <Switch
                          checked={isIndexed}
                          disabled={disabled || c.unique === true}
                          onCheckedChange={(indexed) =>
                            onEdit((s) => toggleSingleColumnIndex(s, table.id, c.id, indexed))
                          }
                        />
                        <span>Indexed</span>
                      </label>
                    )}
                  </div>

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="ml-auto size-8 shrink-0 text-muted-foreground hover:text-destructive"
                    title="Remove column"
                    aria-label={`Remove column ${c.name}`}
                    disabled={disabled}
                    onClick={() => onEdit((s) => removeColumn(s, table.id, c.id))}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>

                {hasExtraSettings && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pl-5.5 text-xs text-muted-foreground">
                    <TypeSettings
                      column={c}
                      schema={schema}
                      disabled={disabled}
                      onChange={(config) => patch(c, { config })}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Indexes Section */}
      <div className="flex flex-col gap-2.5 rounded-lg border border-border/70 bg-card/30 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
              <Zap className="size-3.5 text-primary" />
              <span>Indexes</span>
              <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                {indexes.length}
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Speed up filtering, sorting, and joins — or enforce multi-column uniqueness (up to {MAX_INDEX_COLUMNS} columns).
            </p>
          </div>
          <div className="flex items-center gap-2">
            {unindexedRelations.length > 0 && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-7 gap-1 text-xs"
                disabled={disabled}
                onClick={handleIndexAllForeignKeys}
              >
                <Sparkles className="size-3" />
                Index {unindexedRelations.length} foreign {unindexedRelations.length === 1 ? "key" : "keys"}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              disabled={disabled || table.columns.length === 0}
              onClick={handleAddIndex}
            >
              <Plus className="size-3.5" /> Add index
            </Button>
          </div>
        </div>

        {indexes.length === 0 ? (
          <div className="rounded-md border border-dashed border-border/60 px-3 py-3 text-center text-xs text-muted-foreground">
            No custom indexes yet. Toggle <span className="font-medium text-foreground">Indexed</span> on any field or add a composite index here.
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {indexes.map((ix) => (
              <IndexRow
                key={ix.id}
                index={ix}
                columns={table.columns}
                colById={colById}
                disabled={disabled}
                onUpdate={(p) => onEdit((s) => updateIndex(s, table.id, ix.id, p))}
                onRemove={() => onEdit((s) => removeIndex(s, table.id, ix.id))}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function IndexRow({
  index,
  columns,
  colById,
  disabled,
  onUpdate,
  onRemove,
}: {
  readonly index: AppIndex;
  readonly columns: readonly AppColumn[];
  readonly colById: ReadonlyMap<string, AppColumn>;
  readonly disabled?: boolean;
  readonly onUpdate: (patch: Partial<Omit<AppIndex, "id">>) => void;
  readonly onRemove: () => void;
}): React.ReactElement {
  const available = columns.filter((c) => !index.columns.includes(c.id));
  const canAddMore = available.length > 0 && index.columns.length < MAX_INDEX_COLUMNS;

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-border/60 bg-background/60 px-2.5 py-2">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        {index.columns.map((cid, idx) => {
          const col = colById.get(cid);
          return (
            <Badge
              key={cid}
              variant="secondary"
              className="h-6 gap-1 pl-2 pr-1 font-mono text-[11px] font-normal"
            >
              <span className="text-[10px] text-muted-foreground">{idx + 1}.</span>
              <span>{col?.name ?? cid}</span>
              {index.columns.length > 1 && (
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={`Remove ${col?.name ?? cid} from index`}
                  onClick={() => onUpdate({ columns: index.columns.filter((x) => x !== cid) })}
                  className="ml-0.5 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-3" />
                </button>
              )}
            </Badge>
          );
        })}

        {canAddMore && (
          <Select
            value=""
            disabled={disabled}
            onValueChange={(colId) => onUpdate({ columns: [...index.columns, colId] })}
          >
            <SelectTrigger className="h-6 w-auto min-w-32 gap-1 border-dashed px-2 text-[11px] text-muted-foreground">
              <SelectValue placeholder="+ Add column" />
            </SelectTrigger>
            <SelectContent>
              {available.map((col) => (
                <SelectItem key={col.id} value={col.id} className="font-mono text-xs">
                  {col.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
        <Switch
          checked={index.unique === true}
          disabled={disabled}
          onCheckedChange={(unique) => onUpdate({ unique })}
        />
        <KeyRound className="size-3" />
        <span>Unique</span>
      </label>

      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-7 text-muted-foreground hover:text-destructive"
        title="Remove index"
        aria-label="Remove index"
        disabled={disabled}
        onClick={onRemove}
      >
        <Trash2 className="size-3.5" />
      </Button>
    </div>
  );
}

/** Changing a type starts from that type's defaults, because the old settings no longer apply. */
function retype(schema: AppSchema, tableId: string, column: AppColumn, type: ColumnType): AppSchema {
  if (type === column.type) return schema;
  const fresh = defaultColumn(type, column.name);
  return updateColumn(schema, tableId, column.id, { type, config: fresh.config, default: undefined });
}

function TypeSettings({
  column: c,
  schema,
  disabled,
  onChange,
}: {
  readonly column: AppColumn;
  readonly schema: AppSchema;
  readonly disabled?: boolean;
  readonly onChange: (config: NonNullable<AppColumn["config"]>) => void;
}): React.ReactElement | null {
  const config = c.config ?? {};
  const set = (p: NonNullable<AppColumn["config"]>): void => onChange({ ...config, ...p });
  const num = (v: string): number | undefined => {
    if (v.trim() === "") return undefined;
    const parsed = Number.parseInt(v, 10);
    return Number.isNaN(parsed) ? undefined : parsed;
  };

  switch (c.type) {
    case "text":
      return (
        <label className="flex items-center gap-2">
          <span>Max length</span>
          <Input
            type="number"
            min={1}
            max={10000}
            placeholder="Unlimited"
            disabled={disabled}
            value={config.maxLength ?? ""}
            onChange={(e) => set({ maxLength: num(e.target.value) })}
            className="h-7 w-28 text-xs"
          />
          <span className="text-[11px]">chars</span>
        </label>
      );
    case "decimal":
      return (
        <span className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5">
            <span>Precision</span>
            <Input
              type="number"
              min={1}
              max={38}
              placeholder="12"
              disabled={disabled}
              value={config.precision ?? ""}
              onChange={(e) => set({ precision: num(e.target.value) })}
              className="h-7 w-20 text-xs"
            />
          </label>
          <label className="flex items-center gap-1.5">
            <span>Decimals</span>
            <Input
              type="number"
              min={0}
              max={30}
              placeholder="2"
              disabled={disabled}
              value={config.scale ?? ""}
              onChange={(e) => set({ scale: num(e.target.value) })}
              className="h-7 w-20 text-xs"
            />
          </label>
        </span>
      );
    case "money":
      return (
        <label className="flex items-center gap-2">
          <span>Currency</span>
          <Input
            disabled={disabled}
            placeholder="USD"
            value={config.currency ?? ""}
            maxLength={3}
            onChange={(e) => set({ currency: e.target.value.toUpperCase() })}
            className="h-7 w-20 font-mono text-xs uppercase"
          />
        </label>
      );
    case "enum":
      return (
        <label className="flex min-w-0 flex-1 items-center gap-2">
          <span>Options</span>
          <Input
            disabled={disabled}
            value={(config.enumValues ?? []).join(", ")}
            placeholder="draft, live, archived"
            onChange={(e) =>
              set({ enumValues: e.target.value.split(",").map((v) => v.trim()).filter((v) => v !== "") })
            }
            className="h-7 min-w-44 flex-1 text-xs"
          />
        </label>
      );
    case "relation":
      return (
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-[11px]">Points to</span>
          <Select value={config.target ?? ""} disabled={disabled} onValueChange={(target) => set({ target })}>
            <SelectTrigger className="h-7 w-auto min-w-40 text-xs" aria-label="Linked table">
              <SelectValue placeholder="Choose a table" />
            </SelectTrigger>
            <SelectContent>
              {schema.tables.map((t) => (
                <SelectItem key={t.id} value={t.id} className="font-mono text-xs">
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={config.onDelete ?? "set_null"}
            disabled={disabled}
            onValueChange={(v) => set({ onDelete: v as OnDelete })}
          >
            <SelectTrigger className="h-7 w-auto min-w-60 text-xs" aria-label="When the linked row is deleted">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(["set_null", "restrict", "cascade"] as const).map((action) => (
                <SelectItem
                  key={action}
                  value={action}
                  disabled={action === "set_null" && !c.nullable}
                  className="text-xs"
                >
                  {ON_DELETE_LABELS[action]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </span>
      );
    default:
      return null;
  }
}
