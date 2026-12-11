import React from "react";
import { Link2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  COLUMN_TYPES,
  type AppColumn,
  type AppSchema,
  type AppTable,
  type ColumnType,
  type OnDelete,
} from "../interfaces/appdata.interface";
import { addColumn, defaultColumn, nameProblem, removeColumn, toName, updateColumn } from "../lib/schema-editing";
import { incomingRelations, suggestRelationColumnName } from "../lib/schema-relations";

const TYPE_LABELS: Record<ColumnType, string> = {
  text: "Short text",
  longtext: "Long text",
  int: "Number (whole)",
  bigint: "Number (large whole)",
  decimal: "Number (decimal)",
  money: "Money",
  bool: "Yes / no",
  date: "Date",
  timestamptz: "Date and time",
  uuid: "ID",
  json: "JSON",
  enum: "Choice",
  file: "File or image",
  relation: "Link to another table",
};

interface Props {
  readonly table: AppTable;
  readonly schema: AppSchema;
  readonly onEdit: (fn: (current: AppSchema) => AppSchema) => void;
  readonly onSelectTable?: (tableId: string) => void;
  readonly disabled?: boolean;
}

export function ColumnsEditor({ table, schema, onEdit, onSelectTable, disabled }: Props): React.ReactElement {
  const patch = (c: AppColumn, p: Partial<Omit<AppColumn, "id">>) =>
    onEdit((s) => updateColumn(s, table.id, c.id, p));
  const incoming = incomingRelations(schema, table.id);
  const defaultRelationTarget =
    schema.tables.find((t) => t.id !== table.id) ?? schema.tables[0];

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        Every table also has <code>id</code>, <code>created_at</code>, <code>updated_at</code> and{" "}
        <code>owner_id</code>, added automatically.
      </p>
      {incoming.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          <Link2 className="size-3.5 shrink-0 text-primary" />
          <span>Referenced by:</span>
          {incoming.map((edge) => (
            <button
              key={edge.id}
              type="button"
              onClick={() => onSelectTable?.(edge.fromTableId)}
              className="rounded bg-background px-2 py-0.5 font-mono text-[11px] text-foreground transition-colors hover:text-primary"
            >
              {edge.fromTableName}.{edge.columnName} ({edge.onDelete})
            </button>
          ))}
        </div>
      )}
      {table.columns.length === 0 && (
        <p className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
          No columns yet. Add the first one below.
        </p>
      )}
      {table.columns.map((c) => {
        const others = table.columns.filter((x) => x.id !== c.id).map((x) => x.name);
        const problem = nameProblem(c.name, others, "column");
        return (
          <div key={c.id} className="flex flex-col gap-2 rounded-lg border border-border/70 bg-card/40 p-3">
            <div className="flex items-start gap-2">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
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
              <Select
                value={c.type}
                disabled={disabled}
                onValueChange={(type) => onEdit((s) => retype(s, table.id, c, type as ColumnType))}
              >
                <SelectTrigger className="h-8 w-52 text-xs" aria-label="Column type">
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
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 text-muted-foreground hover:text-destructive"
                title="Remove column"
                aria-label={`Remove column ${c.name}`}
                disabled={disabled}
                onClick={() => onEdit((s) => removeColumn(s, table.id, c.id))}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
              <label className="flex items-center gap-2">
                <Switch
                  checked={!c.nullable}
                  disabled={disabled}
                  onCheckedChange={(required) => patch(c, { nullable: !required })}
                />
                Required
              </label>
              {c.type !== "json" && c.type !== "bool" && (
                <label className="flex items-center gap-2">
                  <Switch
                    checked={c.unique === true}
                    disabled={disabled}
                    onCheckedChange={(unique) => patch(c, { unique })}
                  />
                  Must be unique
                </label>
              )}
              <TypeSettings column={c} schema={schema} disabled={disabled} onChange={(config) => patch(c, { config })} />
            </div>
          </div>
        );
      })}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => {
            const taken = new Set(table.columns.map((c) => c.name));
            let name = "new_column";
            for (let i = 2; taken.has(name); i++) name = `new_column_${i}`;
            onEdit((s) => addColumn(s, table.id, defaultColumn("text", toName(name))));
          }}
        >
          <Plus className="size-3.5" /> Add column
        </Button>
        {defaultRelationTarget && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => {
              const name = suggestRelationColumnName(
                defaultRelationTarget.name,
                table.columns.map((c) => c.name),
              );
              const col = defaultColumn("relation", name);
              onEdit((s) =>
                addColumn(s, table.id, {
                  ...col,
                  config: { target: defaultRelationTarget.id, onDelete: "restrict" },
                }),
              );
            }}
          >
            <Link2 className="size-3.5" /> Add relation
          </Button>
        )}
      </div>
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
  column: AppColumn;
  schema: AppSchema;
  disabled?: boolean;
  onChange: (config: NonNullable<AppColumn["config"]>) => void;
}): React.ReactElement | null {
  const config = c.config ?? {};
  const set = (p: NonNullable<AppColumn["config"]>) => onChange({ ...config, ...p });
  const num = (v: string): number | undefined => (v === "" ? undefined : Number.parseInt(v, 10));

  switch (c.type) {
    case "text":
      return (
        <label className="flex items-center gap-2">
          Up to
          <Input
            type="number"
            min={1}
            max={10000}
            disabled={disabled}
            value={config.maxLength ?? ""}
            onChange={(e) => set({ maxLength: num(e.target.value) })}
            className="h-7 w-20 text-xs"
          />
          characters
        </label>
      );
    case "decimal":
      return (
        <span className="flex items-center gap-2">
          <label className="flex items-center gap-1.5">
            Digits
            <Input type="number" min={1} max={38} disabled={disabled} value={config.precision ?? ""} onChange={(e) => set({ precision: num(e.target.value) })} className="h-7 w-16 text-xs" />
          </label>
          <label className="flex items-center gap-1.5">
            After the point
            <Input type="number" min={0} max={30} disabled={disabled} value={config.scale ?? ""} onChange={(e) => set({ scale: num(e.target.value) })} className="h-7 w-16 text-xs" />
          </label>
        </span>
      );
    case "money":
      return (
        <label className="flex items-center gap-2">
          Currency
          <Input
            disabled={disabled}
            value={config.currency ?? ""}
            maxLength={3}
            onChange={(e) => set({ currency: e.target.value.toUpperCase() })}
            className="h-7 w-16 text-xs uppercase"
          />
        </label>
      );
    case "enum":
      return (
        <label className="flex min-w-0 flex-1 items-center gap-2">
          Options
          <Input
            disabled={disabled}
            value={(config.enumValues ?? []).join(", ")}
            placeholder="draft, live, archived"
            onChange={(e) =>
              set({ enumValues: e.target.value.split(",").map((v) => v.trim()).filter((v) => v !== "") })
            }
            className="h-7 min-w-40 flex-1 text-xs"
          />
        </label>
      );
    case "relation":
      return (
        <span className="flex items-center gap-2">
          <Select value={config.target ?? ""} disabled={disabled} onValueChange={(target) => set({ target })}>
            <SelectTrigger className="h-7 w-44 text-xs" aria-label="Linked table">
              <SelectValue placeholder="Choose a table" />
            </SelectTrigger>
            <SelectContent>
              {schema.tables.map((t) => (
                <SelectItem key={t.id} value={t.id} className="text-xs">
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={config.onDelete ?? "set_null"} disabled={disabled} onValueChange={(v) => set({ onDelete: v as OnDelete })}>
            <SelectTrigger className="h-7 w-52 text-xs" aria-label="When the linked row is deleted">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="set_null" className="text-xs">When deleted: clear the link</SelectItem>
              <SelectItem value="restrict" className="text-xs">When deleted: block the delete</SelectItem>
              <SelectItem value="cascade" className="text-xs">When deleted: delete these too</SelectItem>
            </SelectContent>
          </Select>
        </span>
      );
    default:
      return null;
  }
}
