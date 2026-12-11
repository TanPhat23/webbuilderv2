import type {
  AppColumn,
  AppRow,
  AppSchema,
  AppTable,
  JsonValue,
  OnDelete,
} from "../interfaces/appdata.interface";
import { toName } from "./schema-editing";

export interface RelationEdge {
  readonly id: string;
  readonly fromTableId: string;
  readonly fromTableName: string;
  readonly columnId: string;
  readonly columnName: string;
  readonly toTableId: string;
  readonly toTableName: string;
  readonly onDelete: OnDelete;
  readonly nullable: boolean;
}

export interface SchemaDiffSummary {
  readonly tablesAdded: number;
  readonly tablesRemoved: number;
  readonly tablesRenamed: number;
  readonly columnsAdded: number;
  readonly columnsRemoved: number;
  readonly columnsChanged: number;
  readonly accessChanged: number;
  readonly totalChanges: number;
  readonly summaryText: string;
}

/** Extracts every resolved foreign-key relation edge across all tables in the schema. */
export function listSchemaRelations(schema: AppSchema): RelationEdge[] {
  const byId = new Map<string, AppTable>();
  for (const t of schema.tables) {
    byId.set(t.id, t);
  }
  const edges: RelationEdge[] = [];
  for (const table of schema.tables) {
    for (const col of table.columns) {
      if (col.type !== "relation") continue;
      const targetId = col.config?.target;
      if (!targetId) continue;
      const target = byId.get(targetId);
      if (!target) continue;
      edges.push({
        id: `${table.id}:${col.id}->${target.id}`,
        fromTableId: table.id,
        fromTableName: table.name,
        columnId: col.id,
        columnName: col.name,
        toTableId: target.id,
        toTableName: target.name,
        onDelete: col.config?.onDelete ?? "set_null",
        nullable: col.nullable,
      });
    }
  }
  return edges;
}

/** Returns all relation edges pointing to the given table. */
export function incomingRelations(schema: AppSchema, tableId: string): RelationEdge[] {
  return listSchemaRelations(schema).filter((edge) => edge.toTableId === tableId);
}

/** Suggests a clean foreign-key column name such as "product_id" for "products". */
export function suggestRelationColumnName(targetTableName: string, takenNames: readonly string[]): string {
  const trimmed = targetTableName.trim().toLowerCase();
  const singular =
    trimmed.length > 3 && trimmed.endsWith("ies")
      ? `${trimmed.slice(0, -3)}y`
      : trimmed.length > 2 && trimmed.endsWith("s") && !trimmed.endsWith("ss")
        ? trimmed.slice(0, -1)
        : trimmed;
  const base = toName(`${singular}_id`);
  const taken = new Set(takenNames);
  if (!taken.has(base)) return base;
  for (let i = 2; i < 100; i++) {
    const candidate = toName(`${singular}_${i}_id`);
    if (!taken.has(candidate)) return candidate;
  }
  return toName(`${singular}_ref_id`);
}

function columnsEqual(a: AppColumn, b: AppColumn): boolean {
  return (
    a.name === b.name &&
    a.type === b.type &&
    a.nullable === b.nullable &&
    Boolean(a.unique) === Boolean(b.unique) &&
    JSON.stringify(a.config ?? {}) === JSON.stringify(b.config ?? {}) &&
    JSON.stringify(a.default ?? null) === JSON.stringify(b.default ?? null)
  );
}

/** Computes a lightweight local summary of unsaved draft changes against the saved schema. */
export function summarizeSchemaDiff(saved: AppSchema, draft: AppSchema): SchemaDiffSummary {
  const savedById = new Map<string, AppTable>();
  for (const t of saved.tables) savedById.set(t.id, t);
  const draftById = new Map<string, AppTable>();
  for (const t of draft.tables) draftById.set(t.id, t);

  let tablesAdded = 0;
  let tablesRemoved = 0;
  let tablesRenamed = 0;
  let columnsAdded = 0;
  let columnsRemoved = 0;
  let columnsChanged = 0;
  let accessChanged = 0;

  for (const dt of draft.tables) {
    const st = savedById.get(dt.id);
    if (!st) {
      tablesAdded++;
      continue;
    }
    if (st.name !== dt.name) tablesRenamed++;
    if (JSON.stringify(st.access) !== JSON.stringify(dt.access)) accessChanged++;

    const savedCols = new Map<string, AppColumn>();
    for (const c of st.columns) savedCols.set(c.id, c);
    const draftCols = new Map<string, AppColumn>();
    for (const c of dt.columns) draftCols.set(c.id, c);

    for (const dc of dt.columns) {
      const sc = savedCols.get(dc.id);
      if (!sc) {
        columnsAdded++;
      } else if (!columnsEqual(sc, dc)) {
        columnsChanged++;
      }
    }
    for (const sc of st.columns) {
      if (!draftCols.has(sc.id)) columnsRemoved++;
    }
  }

  for (const st of saved.tables) {
    if (!draftById.has(st.id)) tablesRemoved++;
  }

  const parts: string[] = [];
  if (tablesAdded > 0) parts.push(`+${tablesAdded} ${tablesAdded === 1 ? "table" : "tables"}`);
  if (tablesRemoved > 0) parts.push(`-${tablesRemoved} ${tablesRemoved === 1 ? "table" : "tables"}`);
  if (tablesRenamed > 0) parts.push(`${tablesRenamed} renamed`);
  if (columnsAdded > 0) parts.push(`+${columnsAdded} ${columnsAdded === 1 ? "column" : "columns"}`);
  if (columnsRemoved > 0) parts.push(`-${columnsRemoved} ${columnsRemoved === 1 ? "column" : "columns"}`);
  if (columnsChanged > 0) parts.push(`~${columnsChanged} ${columnsChanged === 1 ? "column" : "columns"}`);
  if (accessChanged > 0) parts.push(`${accessChanged} access ${accessChanged === 1 ? "rule" : "rules"}`);

  const totalChanges =
    tablesAdded +
    tablesRemoved +
    tablesRenamed +
    columnsAdded +
    columnsRemoved +
    columnsChanged +
    accessChanged;

  return {
    tablesAdded,
    tablesRemoved,
    tablesRenamed,
    columnsAdded,
    columnsRemoved,
    columnsChanged,
    accessChanged,
    totalChanges,
    summaryText: parts.length > 0 ? parts.join(" · ") : "No pending changes",
  };
}

const PREFERRED_LABEL_COLUMNS = ["name", "title", "label", "slug", "email", "sku", "code", "customer_email"] as const;

function isRecord(value: JsonValue | undefined): value is Readonly<Record<string, JsonValue>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Picks a human-readable label for a row (or expanded relation object), falling back to a short ID. */
export function formatRowLabel(value: JsonValue | undefined, targetTable?: AppTable): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") {
    return value.length > 12 ? `${value.slice(0, 8)}…` : value;
  }
  if (!isRecord(value)) return String(value);

  for (const key of PREFERRED_LABEL_COLUMNS) {
    const candidate = value[key];
    if (typeof candidate === "string" && candidate.trim() !== "") {
      return candidate.trim();
    }
  }

  if (targetTable) {
    for (const col of targetTable.columns) {
      if (col.type === "text" || col.type === "enum") {
        const candidate = value[col.name];
        if (typeof candidate === "string" && candidate.trim() !== "") {
          return candidate.trim();
        }
      }
    }
  }

  for (const [key, v] of Object.entries(value)) {
    if (key === "id" || key === "owner_id" || key === "created_at" || key === "updated_at") continue;
    if (typeof v === "string" && v.trim() !== "") return v.trim();
  }

  const id = value.id;
  if (typeof id === "string" && id.length > 0) {
    return id.length > 12 ? `${id.slice(0, 8)}…` : id;
  }
  return "Linked row";
}

export function formatOptionLabel(row: AppRow, targetTable?: AppTable): string {
  const label = formatRowLabel(row, targetTable);
  const id = typeof row.id === "string" ? row.id : "";
  const shortId = id.length > 8 ? id.slice(0, 8) : id;
  if (!shortId || label.startsWith(shortId)) return label || shortId;
  return `${label} (${shortId}…)`;
}
