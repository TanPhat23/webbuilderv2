/** Types mirroring the app data API (webbuilder.api.go, internal/appdata). */

export const COLUMN_TYPES = [
  "text",
  "longtext",
  "int",
  "bigint",
  "decimal",
  "money",
  "bool",
  "date",
  "timestamptz",
  "uuid",
  "json",
  "enum",
  "file",
  "relation",
] as const;
export type ColumnType = (typeof COLUMN_TYPES)[number];

export type OnDelete = "restrict" | "cascade" | "set_null";

export interface ColumnConfig {
  maxLength?: number;
  precision?: number;
  scale?: number;
  currency?: string;
  enumValues?: string[];
  /** The id of the table a relation points to. */
  target?: string;
  onDelete?: OnDelete;
}

export interface AppColumn {
  /** Stable across renames. 32 lowercase hex characters. */
  id: string;
  name: string;
  label?: string;
  type: ColumnType;
  nullable: boolean;
  unique?: boolean;
  default?: string | number | boolean | null;
  config?: ColumnConfig;
}

export interface AppIndex {
  id: string;
  /** Column ids. */
  columns: string[];
  unique?: boolean;
}

export type AccessMode = "none" | "public" | "authenticated" | "owner" | "roles" | "owner_or_roles";

export interface AccessRule {
  mode?: AccessMode;
  roles?: string[];
}

export interface TableAccess {
  read: AccessRule;
  create: AccessRule;
  update: AccessRule;
  delete: AccessRule;
}

export interface AppTable {
  id: string;
  name: string;
  label?: string;
  columns: AppColumn[];
  indexes?: AppIndex[];
  access: TableAccess;
}

export interface AppSchema {
  tables: AppTable[];
}

export interface StoredSchema {
  version: number;
  schema: AppSchema;
}

export type ChangeClass = "safe" | "guarded" | "destructive";

export interface PlanStep {
  class: ChangeClass;
  kind: string;
  description: string;
  /** Rows a destructive step would hide. */
  affectedRows?: number;
}

export interface SchemaPlan {
  fromVersion: number;
  highest: ChangeClass;
  steps: PlanStep[];
}

export interface ApplySchemaInput {
  schema: AppSchema;
  expectedVersion: number;
  confirmDestructive?: boolean;
}

export interface ApplySchemaResult {
  version: number;
  noChange: boolean;
  plan: SchemaPlan;
}

export type FilterOp =
  | "eq"
  | "ne"
  | "lt"
  | "lte"
  | "gt"
  | "gte"
  | "in"
  | "contains"
  | "starts_with"
  | "ends_with"
  | "is_null";

export interface RowFilter {
  and?: RowFilter[];
  or?: RowFilter[];
  not?: RowFilter;
  column?: string;
  op?: FilterOp;
  value?: JsonValue;
}

export interface RowQuery {
  table: string;
  select?: string[];
  where?: RowFilter;
  sort?: Array<{ column: string; desc?: boolean }>;
  limit?: number;
  offset?: number;
  expand?: string[];
  countTotal?: boolean;
}

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

/** One row, as JSON. Money and whole numbers arrive as numbers, decimals as strings. */
export type AppRow = Record<string, JsonValue>;

export interface RowQueryResult {
  rows: AppRow[];
  total: number | null;
}

/** An error the app data API answered with a meaning the UI should act on. */
export type AppDataErrorCode =
  | "needs_confirmation"
  | "version_conflict"
  | "data_conflict"
  | "insufficient_stock";

export interface PayOSStatus {
  configured: boolean;
  clientIdHint?: string;
}

export interface PayOSConfigInput {
  clientId: string;
  apiKey: string;
  checksumKey: string;
}
