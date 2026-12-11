/**
 * The site's side of `useTable`: forwards a visitor's table requests to the API, adding who the
 * visitor is. The browser never sees the credentials the API trusts, and everything that becomes
 * part of the upstream URL is checked here first.
 */

const SAFE_PROJECT_ID = /^[A-Za-z0-9_-]{1,128}$/;
const SAFE_TABLE = /^[a-z][a-z0-9_]{0,40}$/;
const SAFE_ROW_ID = /^[A-Za-z0-9-]{1,64}$/;
const SAFE_ACTION = /^[a-z][a-z0-9-]{0,40}$/;
/** Matches the API's own limit; refusing early saves a round trip. */
export const MAX_APP_DATA_BODY_BYTES = 256 * 1024;

export interface UpstreamResult {
  readonly status: number;
  readonly body: unknown;
}

export interface AppDataRouteDeps {
  /** Whether the request comes from this site's own pages (blocks cross-site requests). */
  readonly isSameOrigin: (request: Request) => boolean;
  /** Who the visitor is, as headers the API trusts; empty for an anonymous visitor. */
  readonly resolveVisitor: (
    projectId: string,
    request: Request,
  ) => Promise<{ readonly headers: Readonly<Record<string, string>>; readonly setCookieHeader?: string }>;
  readonly forward: (call: {
    readonly method: "POST" | "PATCH" | "DELETE";
    readonly path: string;
    readonly body: string | undefined;
    readonly headers: Readonly<Record<string, string>>;
  }) => Promise<UpstreamResult>;
}

export type AppDataTarget =
  | { readonly kind: "query" }
  | { readonly kind: "action"; readonly action: string }
  | { readonly kind: "insert"; readonly table: string }
  | { readonly kind: "update" | "delete"; readonly table: string; readonly id: string };

function privateHeaders(cookie?: string): Headers {
  const headers = new Headers({ "Cache-Control": "private, no-store", Vary: "Cookie" });
  if (cookie) headers.append("Set-Cookie", cookie);
  return headers;
}

function json(body: unknown, status: number, cookie?: string): Response {
  return Response.json(body, { status, headers: privateHeaders(cookie) });
}

/** The API path for a target, or null when a part of it is not safe to put in a URL. */
export function upstreamPath(projectId: string, target: AppDataTarget): string | null {
  if (!SAFE_PROJECT_ID.test(projectId)) return null;
  const base = `/api/v1/public/projects/${encodeURIComponent(projectId)}/app-data`;
  switch (target.kind) {
    case "query":
      return `${base}/query`;
    case "action":
      return SAFE_ACTION.test(target.action) ? `${base}/actions/${target.action}` : null;
    case "insert":
      return SAFE_TABLE.test(target.table) ? `${base}/tables/${target.table}/rows` : null;
    case "update":
    case "delete":
      return SAFE_TABLE.test(target.table) && SAFE_ROW_ID.test(target.id)
        ? `${base}/tables/${target.table}/rows/${target.id}`
        : null;
  }
}

const METHODS = { query: "POST", action: "POST", insert: "POST", update: "PATCH", delete: "DELETE" } as const;

export async function handleAppDataRequest(
  request: Request,
  target: AppDataTarget,
  deps: AppDataRouteDeps,
): Promise<Response> {
  if (request.method !== METHODS[target.kind]) return json({ error: "Method not allowed" }, 405);
  if (!deps.isSameOrigin(request)) return json({ error: "Cross-site requests are not allowed" }, 403);

  const projectId = new URL(request.url).searchParams.get("projectId")?.trim() ?? "";
  const path = upstreamPath(projectId, target);
  if (!path) return json({ error: "A valid project, table and row are required" }, 400);

  let body: string | undefined;
  if (target.kind !== "delete") {
    const declared = Number(request.headers.get("content-length") ?? "0");
    if (declared > MAX_APP_DATA_BODY_BYTES) return json({ error: "Request is too large" }, 413);
    body = await request.text().catch(() => "");
    if (new TextEncoder().encode(body).length > MAX_APP_DATA_BODY_BYTES) return json({ error: "Request is too large" }, 413);
    try {
      JSON.parse(body);
    } catch {
      return json({ error: "Invalid JSON payload" }, 400);
    }
  }

  const visitor = await deps.resolveVisitor(projectId, request);
  try {
    const upstream = await deps.forward({ method: METHODS[target.kind], path, body, headers: visitor.headers });
    // The API's own errors are written for visitors; anything else is not passed on.
    if (upstream.status >= 500) return json({ error: "Something went wrong" }, 502, visitor.setCookieHeader);
    if (upstream.status === 204) return new Response(null, { status: 204, headers: privateHeaders(visitor.setCookieHeader) });
    return json(upstream.body ?? {}, upstream.status, visitor.setCookieHeader);
  } catch {
    return json({ error: "Something went wrong" }, 502, visitor.setCookieHeader);
  }
}
