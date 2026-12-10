import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type ViteDevServer } from 'vite';
import { chromium, type Browser, type Page, type Route } from '@playwright/test';
import { createHarnessConfig } from './harness/harness.config';

/**
 * useTable in a real browser. The network is the only stand-in: the site's /api/app-data routes
 * are answered by the test, while the hook, store and client under test are the real ones.
 */
let server: ViteDevServer;
let browser: Browser;
let baseUrl: string;

before(async () => {
  server = await createServer(createHarnessConfig({ port: 0 }));
  await server.listen();
  baseUrl = server.resolvedUrls!.local[0]!.replace(/\/$/, '');
  browser = await chromium.launch({ headless: true });
});
after(async () => {
  await browser?.close();
  await server?.close();
});

interface Seen { readonly method: string; readonly path: string; readonly body: unknown }

async function open(handle: (seen: Seen, route: Route) => Promise<void>): Promise<{ page: Page; seen: Seen[]; errors: string[] }> {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const seen: Seen[] = [];
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/api/app-data/**', async (route) => {
    const req = route.request();
    const entry = { method: req.method(), path: new URL(req.url()).pathname + new URL(req.url()).search, body: req.postData() ? JSON.parse(req.postData()!) : undefined };
    seen.push(entry);
    await handle(entry, route);
  });
  await page.goto(`${baseUrl}/tests/harness/site/use-table.html`);
  return { page, seen, errors };
}

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

test('rows load once for two lists of one table, then a new row appears in both without a reload', async () => {
  const rows = [{ id: 'a', name: 'Runner' }];
  const { page, seen, errors } = await open(async (s, route) => {
    if (s.path.startsWith('/api/app-data/query')) return json(route, 200, { rows, total: rows.length });
    if (s.method === 'POST' && s.path.startsWith('/api/app-data/rows/products')) {
      rows.push({ id: 'b', name: 'Boots' });
      return json(route, 200, { id: 'b', name: 'Boots' });
    }
    return json(route, 404, {});
  });
  await page.locator('#state').filter({ hasText: 'ready|1|1|-' }).waitFor();
  assert.deepEqual(await page.locator('#list li').allTextContents(), ['Runner']);
  assert.equal(seen.filter((s) => s.path.startsWith('/api/app-data/query')).length, 1, 'two lists share one read');
  assert.match(seen[0]!.path, /projectId=proj-1/);
  assert.equal((seen[0]!.body as { table: string }).table, 'products');

  await page.click('#add');
  await page.locator('#result').filter({ hasText: 'ok' }).waitFor();
  await page.locator('#state').filter({ hasText: 'ready|2|2|-' }).waitFor();
  assert.deepEqual(await page.locator('#list li').allTextContents(), ['Runner', 'Boots']);
  assert.equal(await page.locator('#second').textContent(), '2');
  assert.deepEqual(errors, []);
  await page.close();
});

test('a server failure shows a plain message and never leaks the server text', async () => {
  const { page, errors } = await open((s, route) =>
    s.path.startsWith('/api/app-data/query') ? json(route, 502, { error: 'pq: relation app_x.products SECRET' }) : json(route, 404, {}));
  await page.locator('#state').filter({ hasNotText: 'loading' }).waitFor();
  const text = await page.locator('#state').textContent();
  assert.match(text!, /^ready\|0\|-\|.+/);
  assert.doesNotMatch(text!, /SECRET|pq:|app_x/);
  assert.deepEqual(errors, []);
  await page.close();
});

test('a refused write comes back as a message and the page keeps working', async () => {
  const { page, errors } = await open(async (s, route) => {
    if (s.path.startsWith('/api/app-data/query')) return json(route, 200, { rows: [], total: 0 });
    return json(route, 403, { error: 'You are not allowed to do that' });
  });
  await page.locator('#state').filter({ hasText: 'ready|0|0|-' }).waitFor();
  await page.click('#add');
  await page.locator('#result').filter({ hasText: 'not allowed' }).waitFor();
  assert.deepEqual(errors, []);
  await page.close();
});
