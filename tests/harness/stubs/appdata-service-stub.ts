/**
 * An in-memory stand-in for the app-data network service. The harness stubs the surroundings
 * (the network), so the designer, hooks and schema editing under test are the real ones. It
 * mimics only what the UI depends on: versions, the three plan classes, a confirmation conflict,
 * and rows.
 */
import { ApiError } from '@webbuilder/site-runtime/api-error';
import type {
  ApplySchemaInput,
  ApplySchemaResult,
  AppRow,
  AppSchema,
  PlanStep,
  RowQuery,
  RowQueryResult,
  SchemaPlan,
  StoredSchema,
} from '../../../apps/editor/src/features/appdata/interfaces/appdata.interface';

interface State {
  version: number;
  schema: AppSchema;
  rows: Record<string, AppRow[]>;
}

const fresh = (): State => ({ version: 0, schema: { tables: [] }, rows: {} });
let state = fresh();

export function resetAppDataStub(): void {
  state = fresh();
}
export function peekAppDataStub(): State {
  return structuredClone(state);
}

function plan(desired: AppSchema): SchemaPlan {
  const steps: PlanStep[] = [];
  for (const t of desired.tables) {
    if (!state.schema.tables.some((x) => x.id === t.id)) steps.push({ class: 'safe', kind: 'create_table', description: `Create table ${t.name}` });
  }
  for (const t of state.schema.tables) {
    const next = desired.tables.find((x) => x.id === t.id);
    const count = (state.rows[t.name] ?? []).length;
    if (!next) {
      steps.push({ class: 'destructive', kind: 'drop_table', description: `Remove table ${t.name}`, affectedRows: count });
      continue;
    }
    for (const c of t.columns) {
      if (!next.columns.some((x) => x.id === c.id)) {
        steps.push({ class: 'destructive', kind: 'drop_column', description: `Remove column ${t.name}.${c.name}`, affectedRows: count });
      }
    }
    for (const c of next.columns) {
      if (!t.columns.some((x) => x.id === c.id)) steps.push({ class: 'safe', kind: 'add_column', description: `Add column ${t.name}.${c.name}` });
    }
  }
  const rank = { safe: 0, guarded: 1, destructive: 2 } as const;
  const highest = steps.reduce<SchemaPlan['highest']>((h, s) => (rank[s.class] > rank[h] ? s.class : h), 'safe');
  return { fromVersion: state.version, highest, steps };
}

export const appDataService = {
  async getSchema(_projectId: string, _token: string): Promise<StoredSchema> {
    return structuredClone({ version: state.version, schema: state.schema });
  },
  async planSchema(_projectId: string, schema: AppSchema, _token: string): Promise<SchemaPlan> {
    return plan(schema);
  },
  async applySchema(_projectId: string, input: ApplySchemaInput, _token: string): Promise<ApplySchemaResult> {
    if (input.expectedVersion !== state.version) {
      throw new ApiError('the schema was changed by someone else', 409, 'client', { code: 'version_conflict' });
    }
    const p = plan(input.schema);
    if (p.highest === 'destructive' && !input.confirmDestructive) {
      throw new ApiError('destructive changes need confirmation', 409, 'client', { code: 'needs_confirmation', body: { plan: p } });
    }
    if (p.steps.length === 0) return { version: state.version, noChange: true, plan: p };
    state = { ...state, version: state.version + 1, schema: structuredClone(input.schema) };
    for (const t of input.schema.tables) state.rows[t.name] ??= [];
    return { version: state.version, noChange: false, plan: p };
  },
  async query(_projectId: string, query: RowQuery, _token: string): Promise<RowQueryResult> {
    const rows = [...(state.rows[query.table] ?? [])];
    return { rows: structuredClone(rows), total: rows.length };
  },
  async insertRow(_projectId: string, table: string, values: AppRow, _token: string): Promise<AppRow> {
    const t = state.schema.tables.find((x) => x.name === table);
    for (const c of t?.columns ?? []) {
      if (!c.nullable && c.default === undefined && values[c.name] === undefined) {
        throw new ApiError('the data breaks a rule of this table (a required value is missing)', 400, 'client', {});
      }
    }
    const row: AppRow = { id: `row-${(state.rows[table]?.length ?? 0) + 1}`, ...values };
    (state.rows[table] ??= []).unshift(row);
    return structuredClone(row);
  },
  async updateRow(_projectId: string, _table: string, id: string, values: AppRow, _token: string): Promise<AppRow> {
    return { id, ...values };
  },
  async deleteRow(_projectId: string, table: string, id: string, _token: string): Promise<boolean> {
    state.rows[table] = (state.rows[table] ?? []).filter((r) => r.id !== id);
    return true;
  },
};
