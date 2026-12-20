import assert from "node:assert/strict";
import { test } from "node:test";
import { sitePageElementsQuery } from "../apps/editor/src/features/editor/hooks/sitePageElements";

async function requestedUrls(run: () => Promise<unknown>): Promise<string[]> {
  const originalFetch = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    urls.push(url);
    const body = url.includes("/api/gettoken") ? '{"tokenJWT":"tok-test"}' : "[]";
    return new Response(body, { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    await run();
  } finally {
    globalThis.fetch = originalFetch;
  }
  return urls;
}

const sitePages = [{ Id: "page-b" }, { Id: "page-a" }];

test("site page elements are fetched for the site pages only, not the whole project", async () => {
  const query = sitePageElementsQuery("proj", "page-a", sitePages);
  const urls = (await requestedUrls(() => (query.queryFn as () => Promise<unknown>)())).filter((url) => url.includes("/elements"));
  assert.equal(urls.length, 1);
  const url = new URL(urls[0]!, "http://local");
  assert.match(url.pathname, /elements\/by-pages$/);
  assert.equal(url.searchParams.get("projectId"), "proj");
  assert.equal(url.searchParams.get("pageIds"), "page-a,page-b");
});

test("every caller asking for the same site pages shares one cached query", () => {
  const fromBoard = sitePageElementsQuery("proj", "page-a", sitePages);
  const fromSharedSections = sitePageElementsQuery("proj", "page-a", [...sitePages].reverse());
  assert.deepEqual(fromBoard.queryKey, fromSharedSections.queryKey);
});

test("no request is made while the project's pages are still loading", () => {
  assert.equal(sitePageElementsQuery("proj", "page-a", undefined).enabled, false);
  assert.equal(sitePageElementsQuery(null, "page-a", sitePages).enabled, false);
});

test("a project with no site pages resolves to no elements without a request", async () => {
  const query = sitePageElementsQuery("proj", "page-a", []);
  let result: unknown;
  const urls = await requestedUrls(async () => { result = await (query.queryFn as () => Promise<unknown>)(); });
  assert.deepEqual(urls, []);
  assert.deepEqual(result, []);
});
