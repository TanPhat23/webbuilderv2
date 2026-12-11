/**
 * Reads and writes of a site's own database tables, for page code (`useTable`).
 *
 * The browser talks to the site's own `/api/app-data/*` routes, never to the API directly: the
 * site adds who the visitor is, and what a visitor may do is decided by the database from the
 * table's access rules.
 */

export type TableRow = Readonly<Record<string, unknown>>;

type Scalar = string | number | boolean;

/** Column values the rows must match: a list matches any of its values, null matches empty, blank values are ignored. */
export type TableWhere = Readonly<Record<string, Scalar | readonly Scalar[] | null | undefined>>;

export interface TableOptions {
  readonly where?: TableWhere;
  /** Column names, newest first for `-created_at`. */
  readonly sort?: string | readonly string[];
  readonly limit?: number;
  readonly offset?: number;
  /** Relation columns to replace with the linked row. */
  readonly expand?: readonly string[];
}

export const DEFAULT_TABLE_LIMIT = 50;
export const MAX_TABLE_LIMIT = 200;

interface ServerFilter {
  and?: ServerFilter[];
  column?: string;
  op?: string;
  value?: unknown;
}

const isScalar = (v: unknown): v is Scalar =>
  (typeof v === "string" && v.trim() !== "") || typeof v === "number" || typeof v === "boolean";

/** The API's filter for `where`, or undefined when nothing is filtered. Keys are sorted so equal filters are equal. */
export function buildFilter(where: TableWhere | undefined): ServerFilter | undefined {
  if (!where || typeof where !== "object") return undefined;
  const parts: ServerFilter[] = [];
  for (const column of Object.keys(where).sort()) {
    const value = where[column];
    if (value === null) {
      parts.push({ column, op: "is_null", value: true });
    } else if (Array.isArray(value)) {
      const values = value.filter(isScalar);
      if (values.length > 0) parts.push({ column, op: "in", value: values });
    } else if (isScalar(value)) {
      parts.push({ column, op: "eq", value });
    }
  }
  if (parts.length === 0) return undefined;
  return parts.length === 1 ? (parts[0] as ServerFilter) : { and: parts };
}

function buildSort(sort: TableOptions["sort"]): { column: string; desc?: boolean }[] | undefined {
  const list = typeof sort === "string" ? [sort] : Array.isArray(sort) ? sort : [];
  const out = list
    .filter((s): s is string => typeof s === "string" && s.trim() !== "")
    .map((s) => (s.startsWith("-") ? { column: s.slice(1), desc: true } : { column: s }));
  return out.length > 0 ? out : undefined;
}

function whole(value: unknown, fallback: number, max: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? Math.min(n, max) : fallback;
}

/** The request body for a read. */
export function buildQuery(table: string, options: TableOptions | undefined): Record<string, unknown> {
  const filter = buildFilter(options?.where);
  const sort = buildSort(options?.sort);
  const expand = (options?.expand ?? []).filter((e) => typeof e === "string" && e !== "");
  return {
    table,
    ...(filter ? { where: filter } : {}),
    ...(sort ? { sort } : {}),
    limit: whole(options?.limit, DEFAULT_TABLE_LIMIT, MAX_TABLE_LIMIT) || DEFAULT_TABLE_LIMIT,
    ...(whole(options?.offset, 0, 1_000_000) > 0 ? { offset: whole(options?.offset, 0, 1_000_000) } : {}),
    ...(expand.length > 0 ? { expand } : {}),
    countTotal: true,
  };
}

export type TableResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };

export interface TableReadResult {
  readonly rows: readonly TableRow[];
  readonly total: number | null;
}

const FRIENDLY: Readonly<Record<number, string>> = {
  401: "Please sign in again.",
  403: "You are not allowed to do that.",
  404: "That could not be found.",
  413: "That is too large to send.",
  429: "The site is busy. Please try again in a moment.",
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

async function readError(response: Response): Promise<string> {
  const text = await response.text().catch(() => "");
  try {
    const body: unknown = JSON.parse(text);
    if (isRecord(body) && typeof body.error === "string" && body.error !== "" && response.status < 500) return body.error;
  } catch {
    /* not JSON */
  }
  return FRIENDLY[response.status] ?? (response.status >= 500 ? "Something went wrong. Please try again." : "That did not work.");
}

export interface AppDataClientOptions {
  readonly projectId: string;
  readonly fetchImpl?: typeof fetch;
  /** Prefix for the site's routes; empty in the browser. */
  readonly baseUrl?: string;
}

/** Calls the site's app-data routes. Never throws: failures come back as `{ ok: false, error }`. */
export function createAppDataClient(options: AppDataClientOptions) {
  const { projectId } = options;
  const base = (options.baseUrl ?? "").replace(/\/+$/, "");
  const url = (path: string): string => `${base}/api/app-data/${path}${path.includes("?") ? "&" : "?"}projectId=${encodeURIComponent(projectId)}`;

  async function call<T>(method: string, path: string, body: unknown, read: (json: unknown) => T): Promise<TableResult<T>> {
    const f = options.fetchImpl ?? globalThis.fetch;
    let response: Response;
    try {
      response = await f(url(path), {
        method,
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: "same-origin",
      });
    } catch {
      return { ok: false, error: "Can't reach the site. Check your connection." };
    }
    if (!response.ok) return { ok: false, error: await readError(response) };
    if (response.status === 204) return { ok: true, value: read(undefined) };
    try {
      return { ok: true, value: read(await response.json()) };
    } catch {
      return { ok: false, error: "The site sent a reply that could not be read." };
    }
  }

  const readRow = (json: unknown): TableRow => (isRecord(json) ? json : {});

  return {
    /** Runs a request body made by buildQuery. */
    read: (body: Record<string, unknown>): Promise<TableResult<TableReadResult>> =>
      call("POST", "query", body, (json) => {
        const rows = isRecord(json) && Array.isArray(json.rows) ? json.rows.filter(isRecord) : [];
        const total = isRecord(json) && typeof json.total === "number" ? json.total : null;
        return { rows, total };
      }),
    insert: (table: string, values: Readonly<Record<string, unknown>>): Promise<TableResult<TableRow>> =>
      call("POST", `rows/${encodeURIComponent(table)}`, values, readRow),
    update: (table: string, id: string, values: Readonly<Record<string, unknown>>): Promise<TableResult<TableRow>> =>
      call("PATCH", `rows/${encodeURIComponent(table)}/${encodeURIComponent(id)}`, values, readRow),
    remove: (table: string, id: string): Promise<TableResult<null>> =>
      call("DELETE", `rows/${encodeURIComponent(table)}/${encodeURIComponent(id)}`, undefined, () => null),
    action: (name: string, payload: Readonly<Record<string, unknown>>): Promise<TableResult<TableRow>> =>
      call("POST", `actions/${encodeURIComponent(name)}`, payload, readRow),
  };
}

export type AppDataClient = ReturnType<typeof createAppDataClient>;

export interface TableState {
  readonly rows: readonly TableRow[];
  readonly total: number | null;
  readonly loading: boolean;
  readonly error: string | null;
}

const NO_ROWS: readonly TableRow[] = Object.freeze([]);
const LOADING: TableState = Object.freeze({ rows: NO_ROWS, total: null, loading: true, error: null });

/**
 * What the page has read from its tables. Equal reads share one request, and a change to a
 * table reloads every read of that table that is still on the page.
 */
export class TableStore {
  private readonly entries = new Map<string, { table: string; body: Record<string, unknown>; state: TableState }>();
  private readonly listeners = new Set<() => void>();
  /** Counts reads per key, so a slow answer to an old read cannot overwrite a newer one. */
  private readonly generation = new Map<string, number>();

  constructor(private readonly client: AppDataClient) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private notify(): void {
    for (const listener of this.listeners) listener();
  }

  static key(table: string, options: TableOptions | undefined): string {
    return JSON.stringify(buildQuery(table, options));
  }

  read(key: string): TableState | undefined {
    return this.entries.get(key)?.state;
  }

  /** Starts a read unless the same one is already loaded or loading. */
  load(table: string, options: TableOptions | undefined): void {
    const key = TableStore.key(table, options);
    if (this.entries.has(key)) return;
    this.entries.set(key, { table, body: buildQuery(table, options), state: LOADING });
    void this.fetchEntry(key);
  }

  private async fetchEntry(key: string): Promise<void> {
    const entry = this.entries.get(key);
    if (!entry) return;
    const mine = (this.generation.get(key) ?? 0) + 1;
    this.generation.set(key, mine);
    const result = await this.client.read(entry.body);
    if (this.generation.get(key) !== mine) return; // a newer read of the same query is under way
    entry.state = result.ok
      ? { rows: result.value.rows, total: result.value.total, loading: false, error: null }
      : { rows: entry.state.rows, total: entry.state.total, loading: false, error: result.error };
    this.notify();
  }

  /** Reads `table` again everywhere on the page, keeping the old rows on screen meanwhile. */
  refresh(table: string): void {
    for (const [key, entry] of this.entries) {
      if (entry.table !== table) continue;
      entry.state = { ...entry.state, loading: true };
      void this.fetchEntry(key);
    }
    this.notify();
  }

  async insert(table: string, values: Readonly<Record<string, unknown>>): Promise<TableResult<TableRow>> {
    const result = await this.client.insert(table, values);
    if (result.ok) this.refresh(table);
    return result;
  }

  async update(table: string, id: string, values: Readonly<Record<string, unknown>>): Promise<TableResult<TableRow>> {
    const result = await this.client.update(table, id, values);
    if (result.ok) this.refresh(table);
    return result;
  }

  async remove(table: string, id: string): Promise<TableResult<null>> {
    const result = await this.client.remove(table, id);
    if (result.ok) this.refresh(table);
    return result;
  }
}

export { LOADING as TABLE_LOADING };
