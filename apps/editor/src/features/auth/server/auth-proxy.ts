const PROXY_TIMEOUT_MS = 15_000;

const FORWARDED_REQUEST_HEADERS: readonly string[] = [
  "accept",
  "content-type",
  "cookie",
  "origin",
  "referer",
  "user-agent",
  "x-forwarded-for",
  "x-forwarded-host",
  "x-forwarded-proto",
];

function trimTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

export function resolveGoAuthBaseUrl(): string {
  const raw =
    process.env.GO_SERVER_URL ||
    process.env.API_URL ||
    process.env.VITE_API_URL ||
    process.env.VITE_GO_SERVER_URL ||
    (typeof import.meta !== "undefined"
      ? import.meta.env?.VITE_API_URL || import.meta.env?.VITE_GO_SERVER_URL
      : undefined) ||
    "http://localhost:8080";
  return trimTrailingSlash(raw);
}

/**
 * Pure pass-through proxy forwarding /api/auth/* and /api/gettoken to the Go API
 * so HttpOnly SameSite=Lax session cookies stay first-party on the editor origin
 * while keeping 100% of auth logic, secrets, and crypto inside webbuilder.api.go.
 */
export async function proxyAuthToGo(request: Request): Promise<Response> {
  const incomingUrl = new URL(request.url);
  const targetUrl = `${resolveGoAuthBaseUrl()}${incomingUrl.pathname}${incomingUrl.search}`;

  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) {
      headers.set(name, value);
    }
  }
  if (!headers.has("x-forwarded-proto")) {
    headers.set("x-forwarded-proto", incomingUrl.protocol.replace(/:$/, ""));
  }
  if (!headers.has("x-forwarded-host") && incomingUrl.host) {
    headers.set("x-forwarded-host", incomingUrl.host);
  }

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const body = hasBody ? await request.arrayBuffer() : undefined;

  let upstream: Response;
  try {
    upstream = await fetch(targetUrl, {
      method: request.method,
      headers,
      body: body && body.byteLength > 0 ? body : undefined,
      redirect: "manual",
      signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
    });
  } catch (error) {
    console.error(
      "[auth-proxy] Failed to reach Go auth service:",
      error instanceof Error ? error.message : "unknown error",
    );
    return Response.json(
      { code: "login_unavailable", error: "Authentication service is temporarily unavailable." },
      { status: 502, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const outHeaders = new Headers();
  const contentType = upstream.headers.get("content-type");
  if (contentType) {
    outHeaders.set("Content-Type", contentType);
  }
  const location = upstream.headers.get("location");
  if (location) {
    outHeaders.set("Location", location);
  }
  outHeaders.set(
    "Cache-Control",
    upstream.headers.get("cache-control") ?? "private, no-store",
  );
  for (const cookie of upstream.headers.getSetCookie()) {
    outHeaders.append("Set-Cookie", cookie);
  }

  const responseBody =
    request.method === "HEAD" ? null : await upstream.arrayBuffer();
  return new Response(responseBody, {
    status: upstream.status,
    headers: outHeaders,
  });
}
