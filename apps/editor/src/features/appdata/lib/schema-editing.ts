import type {
  AccessMode,
  AppColumn,
  AppIndex,
  AppSchema,
  AppTable,
  ColumnType,
  TableAccess,
} from "../interfaces/appdata.interface";

/** The rules the server enforces on names; checking early gives instant feedback. */
export const NAME_PATTERN = /^[a-z][a-z0-9_]{0,40}$/;

/** Mirrors `reserved` in webbuilder.api.go internal/appdata/identifier.go. */
const RESERVED = new Set([
  "all", "analyse", "analyze", "and", "any", "array", "as", "asc", "asymmetric", "both", "case",
  "cast", "check", "collate", "column", "constraint", "create", "current_catalog", "current_date",
  "current_role", "current_time", "current_timestamp", "current_user", "default", "deferrable",
  "desc", "distinct", "do", "else", "end", "except", "false", "fetch", "for", "foreign", "from",
  "grant", "group", "having", "in", "initially", "intersect", "into", "lateral", "leading",
  "limit", "localtime", "localtimestamp", "not", "null", "offset", "on", "only", "or", "order",
  "placing", "primary", "references", "returning", "select", "session_user", "some", "symmetric",
  "system_user", "table", "then", "to", "trailing", "true", "union", "unique", "user", "using",
  "variadic", "when", "where", "window", "with", "tableoid", "cmin", "cmax", "xmin", "xmax",
  "ctid",
]);

/** Columns every table has; users cannot define them. */
export const SYSTEM_COLUMNS = ["id", "created_at", "updated_at", "owner_id"] as const;

export function newId(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Turns "Product Name!" into a valid name such as "product_name". */
export function toName(label: string): string {
  const name = label
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (name === "") return "item";
  const named = /^[a-z]/.test(name) ? name : `t_${name}`;
  return named.slice(0, 41).replace(/_+$/, "");
}

export function isValidName(name: string): boolean {
  return NAME_PATTERN.test(name) && !RESERVED.has(name) && !name.startsWith("pg_");
}

/** Why `name` cannot be used for a table or column, or undefined when it can. */
export function nameProblem(
  name: string,
  taken: readonly string[],
  kind: "table" | "column",
): string | undefined {
  if (name === "") return `Give the ${kind} a name`;
  if (!NAME_PATTERN.test(name)) {
    return "Use lowercase letters, digits and underscores, starting with a letter (up to 41 characters)";
  }
  if (RESERVED.has(name) || name.startsWith("pg_")) return `"${name}" is reserved`;
  if (kind === "column" && (SYSTEM_COLUMNS as readonly string[]).includes(name)) {
    return `"${name}" is added to every table automatically`;
  }
  if (taken.includes(name)) return `There is already a ${kind} called "${name}"`;
  return undefined;
}

/** Closed until someone opens it: the safe starting point. */
export function privateAccess(): TableAccess {
  return { read: { mode: "none" }, create: { mode: "none" }, update: { mode: "none" }, delete: { mode: "none" } };
}

export function addTable(schema: AppSchema, name: string, label?: string): { schema: AppSchema; table: AppTable } {
  const table: AppTable = {
    id: newId(),
    name,
    ...(label ? { label } : {}),
    columns: [],
    access: privateAccess(),
  };
  return { schema: { tables: [...schema.tables, table] }, table };
}

function mapTable(schema: AppSchema, tableId: string, fn: (t: AppTable) => AppTable): AppSchema {
  return { tables: schema.tables.map((t) => (t.id === tableId ? fn(t) : t)) };
}

export function renameTable(schema: AppSchema, tableId: string, name: string): AppSchema {
  return mapTable(schema, tableId, (t) => ({ ...t, name }));
}

/**
 * Removes a table, and with it every relation column in other tables that pointed at it (the
 * server would reject a dangling target).
 */
export function removeTable(schema: AppSchema, tableId: string): AppSchema {
  return {
    tables: schema.tables
      .filter((t) => t.id !== tableId)
      .map((t) => ({
        ...t,
        columns: t.columns.filter((c) => !(c.type === "relation" && c.config?.target === tableId)),
      })),
  };
}

export function defaultColumn(type: ColumnType, name: string): AppColumn {
  const base: AppColumn = { id: newId(), name, type, nullable: true };
  switch (type) {
    case "text":
      return { ...base, config: { maxLength: 255 } };
    case "decimal":
      return { ...base, config: { precision: 12, scale: 2 } };
    case "money":
      return { ...base, config: { currency: "USD" } };
    case "enum":
      return { ...base, config: { enumValues: ["option_1"] } };
    case "relation":
      return { ...base, config: { onDelete: "set_null" } };
    default:
      return base;
  }
}

export function addColumn(schema: AppSchema, tableId: string, column: AppColumn): AppSchema {
  return mapTable(schema, tableId, (t) => ({ ...t, columns: [...t.columns, column] }));
}

export function updateColumn(
  schema: AppSchema,
  tableId: string,
  columnId: string,
  patch: Partial<Omit<AppColumn, "id">>,
): AppSchema {
  return mapTable(schema, tableId, (t) => ({
    ...t,
    columns: t.columns.map((c) => (c.id === columnId ? { ...c, ...patch } : c)),
  }));
}

/** Removes a column and any index that used it. */
export function removeColumn(schema: AppSchema, tableId: string, columnId: string): AppSchema {
  return mapTable(schema, tableId, (t) => ({
    ...t,
    columns: t.columns.filter((c) => c.id !== columnId),
    indexes: (t.indexes ?? []).filter((i) => !i.columns.includes(columnId)),
  }));
}

export const MAX_INDEX_COLUMNS = 8;

/** Adds an index over 1..8 unique column IDs. */
export function addIndex(
  schema: AppSchema,
  tableId: string,
  columns: readonly string[],
  unique = false,
): AppSchema {
  const deduped = Array.from(new Set(columns)).slice(0, MAX_INDEX_COLUMNS);
  if (deduped.length === 0) return schema;
  const index: AppIndex = { id: newId(), columns: deduped, ...(unique ? { unique: true } : {}) };
  return mapTable(schema, tableId, (t) => ({
    ...t,
    indexes: [...(t.indexes ?? []), index],
  }));
}

/** Updates an index's columns or uniqueness. */
export function updateIndex(
  schema: AppSchema,
  tableId: string,
  indexId: string,
  patch: Partial<Omit<AppIndex, "id">>,
): AppSchema {
  return mapTable(schema, tableId, (t) => ({
    ...t,
    indexes: (t.indexes ?? []).map((ix) => {
      if (ix.id !== indexId) return ix;
      const nextColumns = patch.columns
        ? Array.from(new Set(patch.columns)).slice(0, MAX_INDEX_COLUMNS)
        : ix.columns;
      return {
        ...ix,
        ...patch,
        columns: nextColumns,
      };
    }),
  }));
}

/** Removes an index by ID. */
export function removeIndex(schema: AppSchema, tableId: string, indexId: string): AppSchema {
  return mapTable(schema, tableId, (t) => ({
    ...t,
    indexes: (t.indexes ?? []).filter((ix) => ix.id !== indexId),
  }));
}

/** Returns true when `table` already has a single-column index on `columnId`. */
export function hasSingleColumnIndex(table: AppTable, columnId: string): boolean {
  return (table.indexes ?? []).some(
    (ix) => ix.columns.length === 1 && ix.columns[0] === columnId,
  );
}

/** Toggles a single-column index for `columnId` (leaving composite indexes intact). */
export function toggleSingleColumnIndex(
  schema: AppSchema,
  tableId: string,
  columnId: string,
  indexed: boolean,
): AppSchema {
  const table = schema.tables.find((t) => t.id === tableId);
  if (!table) return schema;
  const existing = (table.indexes ?? []).find(
    (ix) => ix.columns.length === 1 && ix.columns[0] === columnId,
  );
  if (indexed) {
    return existing ? schema : addIndex(schema, tableId, [columnId], false);
  }
  return existing ? removeIndex(schema, tableId, existing.id) : schema;
}

/** Modes that carry a list of roles. */
export function usesRoles(mode: AccessMode | undefined): boolean {
  return mode === "roles" || mode === "owner_or_roles";
}

export function setAccess(
  schema: AppSchema,
  tableId: string,
  operation: keyof TableAccess,
  mode: AccessMode,
  roles: string[] = [],
): AppSchema {
  return mapTable(schema, tableId, (t) => ({
    ...t,
    access: { ...t.access, [operation]: usesRoles(mode) ? { mode, roles } : { mode } },
  }));
}

/** Problems that would make the server reject the schema, found without a round trip. */
export function validateSchema(schema: AppSchema): string[] {
  const problems: string[] = [];
  const tableNames: string[] = [];
  for (const t of schema.tables) {
    const tp = nameProblem(t.name, tableNames, "table");
    if (tp) problems.push(`Table "${t.name}": ${tp}`);
    tableNames.push(t.name);
    for (const op of ["read", "create", "update", "delete"] as const) {
      const rule = t.access[op];
      if (usesRoles(rule.mode) && (rule.roles ?? []).length === 0) {
        problems.push(`${t.name}: list at least one role for "${op}", or choose who else may do it`);
      }
    }
    const columnNames: string[] = [];
    for (const c of t.columns) {
      const cp = nameProblem(c.name, columnNames, "column");
      if (cp) problems.push(`${t.name}.${c.name}: ${cp}`);
      columnNames.push(c.name);
      if (c.type === "relation" && !schema.tables.some((x) => x.id === c.config?.target)) {
        problems.push(`${t.name}.${c.name}: choose the table this points to`);
      }
      if (c.type === "relation" && c.config?.onDelete === "set_null" && !c.nullable) {
        problems.push(`${t.name}.${c.name}: "clear link on delete" requires the field to be optional`);
      }
      if (c.type === "enum" && (c.config?.enumValues ?? []).length === 0) {
        problems.push(`${t.name}.${c.name}: add at least one option`);
      }
      if (c.type === "money" && !/^[A-Z]{3}$/.test(c.config?.currency ?? "")) {
        problems.push(`${t.name}.${c.name}: use a 3-letter currency code such as USD or VND`);
      }
    }
    const colIds = new Set(t.columns.map((c) => c.id));
    for (const ix of t.indexes ?? []) {
      if (ix.columns.length === 0 || ix.columns.length > MAX_INDEX_COLUMNS) {
        problems.push(`${t.name}: each index needs between 1 and ${MAX_INDEX_COLUMNS} columns`);
      } else if (ix.columns.some((cid) => !colIds.has(cid))) {
        problems.push(`${t.name}: an index references a removed column`);
      }
    }
  }
  return problems;
}
