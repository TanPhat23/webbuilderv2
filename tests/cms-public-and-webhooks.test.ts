import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { cmsService, flattenContentItemRecord } from '../apps/editor/src/features/cms/services/cms.service';
import { buildPublicCollectionEndpoint, webhookService } from '../apps/editor/src/features/cms/services/webhook.service';

interface Recorded {
  url: URL;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

const realFetch = globalThis.fetch;
let requests: Recorded[] = [];
let respond: (req: Recorded) => Response = () => Response.json({});

beforeEach(() => {
  requests = [];
  respond = () => Response.json({});
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const rec: Recorded = {
      url: new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url),
      method: init?.method ?? 'GET',
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    requests.push(rec);
    return respond(rec);
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

// ------------------------------------------------------------ flattening

const item = (over: Record<string, unknown> = {}) => ({
  id: 'i1', contentTypeId: 't1', slug: 'hello', title: 'Hello', published: true,
  createdAt: '2026-01-01', updatedAt: '2026-01-02', ...over,
}) as never;

test('flattenContentItemRecord lifts named field values to top-level keys', () => {
  const out = flattenContentItemRecord(item({
    contentType: { id: 't1' },
    fieldValues: [
      { field: { name: 'body' }, value: 'text' },
      { field: { name: 'rating' }, value: 0 },
      { value: 'orphan' },
      { field: {}, value: 'unnamed' },
    ],
  }));
  assert.deepEqual(out, {
    id: 'i1', contentTypeId: 't1', slug: 'hello', title: 'Hello', published: true, status: 'published',
    createdAt: '2026-01-01', updatedAt: '2026-01-02',
    contentType: { id: 't1' }, body: 'text', rating: 0,
  });
});

test('flattenContentItemRecord omits contentType when absent and tolerates no field values', () => {
  const out = flattenContentItemRecord(item());
  assert.equal('contentType' in out, false);
  assert.equal(Object.keys(out).length, 8);
});

test('flattenContentItemRecord takes status from the item, else derives it from published', () => {
  assert.equal(flattenContentItemRecord(item({ published: false })).status, 'draft');
  assert.equal(flattenContentItemRecord(item({ published: true })).status, 'published');
  assert.equal(flattenContentItemRecord(item({ published: true, status: 'archived' })).status, 'archived');
});

// ------------------------------------------------------------ public reads

test('fetchPublicContentList sends only the parameters that were given, without auth', async () => {
  respond = () => Response.json([{ id: 'a' }]);
  assert.deepEqual(await cmsService.fetchPublicContentList({}), [{ id: 'a' }]);
  await cmsService.fetchPublicContentList({ contentTypeId: 't 1', limit: 0, sortBy: 'title', sortOrder: 'asc' });
  assert.equal(requests[0].url.search, '');
  const q = requests[1].url.searchParams;
  assert.deepEqual(
    [q.get('contentTypeId'), q.get('limit'), q.get('sortBy'), q.get('sortOrder')],
    ['t 1', '0', 'title', 'asc'],
  );
  for (const r of requests) assert.equal(r.headers.Authorization, undefined);
});

test('fetchPublicContentList accepts a data envelope and ignores anything else', async () => {
  respond = () => Response.json({ data: [{ id: 'b' }] });
  assert.deepEqual(await cmsService.fetchPublicContentList({}), [{ id: 'b' }]);
  respond = () => Response.json({ nope: true });
  assert.deepEqual(await cmsService.fetchPublicContentList({}), []);
});

test('fetchPublicContentItem encodes each slug segment but keeps the separators', async () => {
  await cmsService.fetchPublicContentItem('type/1', '/news//big story?/');
  const path = requests[0].url.pathname;
  assert.ok(path.endsWith('/news/big%20story%3F'), path);
  assert.ok(path.includes('type%2F1'), path);
  assert.equal(requests[0].url.search, '', 'a ? in the slug must not become a query string');
});

// ------------------------------------------------------------ webhooks

test('buildPublicCollectionEndpoint trims the base and encodes both ids', () => {
  assert.equal(
    buildPublicCollectionEndpoint('https://api.example.com///', 'p 1', 'a/b'),
    'https://api.example.com/api/v1/public/projects/p%201/collections/a%2Fb/items',
  );
});

test('webhook lists return an empty array for non-array responses', async () => {
  respond = () => Response.json([{ id: 'w' }]);
  assert.deepEqual(await webhookService.listByProject('p', 'T'), [{ id: 'w' }]);
  assert.deepEqual(await webhookService.listDeliveries('p', 'w', 'T'), [{ id: 'w' }]);
  respond = () => Response.json({ error: 'odd' });
  assert.deepEqual(await webhookService.listByProject('p', 'T'), []);
  assert.deepEqual(await webhookService.listDeliveries('p', 'w', 'T', 5), []);
  assert.equal(requests[1].url.searchParams.get('limit'), '25');
  assert.equal(requests[3].url.searchParams.get('limit'), '5');
});

test('webhook writes use the expected verbs, routes, bodies and token', async () => {
  respond = (r) => (r.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({ id: 'w' }));
  await webhookService.create('p', { url: 'https://h' } as never, 'T');
  await webhookService.update('p', 'w', { active: false } as never, 'T');
  await webhookService.delete('p', 'w', 'T');
  await webhookService.sendTest('p', 'w', 'T');
  assert.deepEqual(
    requests.map((r) => r.method),
    ['POST', 'PATCH', 'DELETE', 'POST'],
  );
  assert.equal(requests[0].url.pathname, '/api/v1/projects/p/webhooks');
  assert.match(requests[1].url.pathname, /\/projects\/p\/webhooks\/w$/);
  assert.equal(requests[2].url.pathname, requests[1].url.pathname);
  assert.match(requests[3].url.pathname, /\/webhooks\/w\/test$/);
  assert.deepEqual(requests[0].body, { url: 'https://h' });
  assert.deepEqual(requests[1].body, { active: false });
  assert.deepEqual(requests[3].body, {});
  for (const r of requests) assert.equal(r.headers.Authorization, 'Bearer T');
});
