import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  collectionQueryKey,
  collectionQueryUrl,
  normalizeCollectionQuery,
  readCollectionQueryParams,
  runCollectionQuery,
} from '../packages/site-runtime/src/preview/collectionQuery';

const items = Array.from({ length: 250 }, (_, i) => ({ id: `p${i}`, title: i % 2 ? `Điện thoại ${i}` : `Tablet ${i}`, brand: i % 5 === 0 ? 'Apple' : 'Samsung' }));
const pagedApi = (calls: number[][]) => async (limit: number, offset: number) => {
  calls.push([limit, offset]);
  return items.slice(offset, offset + limit);
};

test('a query reads the same from page code options and from its URL', () => {
  const fromCode = normalizeCollectionQuery('san-pham', { where: { brand: 'Apple', category: undefined, tags: ['a', '', 'b'] }, search: '  dien ', limit: 12, offset: 24, sortOrder: 'asc', extra: 1 });
  assert.deepEqual(fromCode, { collection: 'san-pham', where: { brand: 'Apple', tags: ['a', 'b'] }, search: 'dien', sortBy: 'createdAt', sortOrder: 'asc', limit: 12, offset: 24 });
  const url = new URL(collectionQueryUrl(fromCode!, 'proj'), 'https://site.test');
  assert.equal(url.pathname, '/api/data/san-pham');
  assert.equal(url.searchParams.get('projectId'), 'proj');
  const fromUrl = readCollectionQueryParams('san-pham', url.searchParams);
  assert.equal(collectionQueryKey(fromUrl!), collectionQueryKey(fromCode!));
});

test('limits are capped, bad values fall back, and a missing collection is no query', () => {
  assert.equal(normalizeCollectionQuery('x', { limit: 5000 })?.limit, 100);
  assert.equal(normalizeCollectionQuery('x', { limit: -3 })?.limit, 100);
  assert.equal(normalizeCollectionQuery('x', {}, 6)?.limit, 6);
  assert.equal(normalizeCollectionQuery('x', { sortBy: 'price' })?.sortBy, 'createdAt');
  assert.equal(normalizeCollectionQuery('', {}), null);
  assert.equal(readCollectionQueryParams('x', new URLSearchParams('where=%7Bnot json'))?.where, undefined);
});

test('an unfiltered query reads one page from the API', async () => {
  const calls: number[][] = [];
  const out = await runCollectionQuery(normalizeCollectionQuery('x', { limit: 10, offset: 30 })!, pagedApi(calls));
  assert.deepEqual(calls, [[10, 30]]);
  assert.deepEqual(out.map((i) => i.id), items.slice(30, 40).map((i) => i.id));
});

test('a filtering query scans every page, filters ignoring accents, then pages the matches', async () => {
  const calls: number[][] = [];
  const out = await runCollectionQuery(normalizeCollectionQuery('x', { where: { brand: 'apple' }, search: 'dien thoai', limit: 5, offset: 5 })!, pagedApi(calls));
  assert.deepEqual(calls, [[100, 0], [100, 100], [100, 200]]);
  const matches = items.filter((i) => i.brand === 'Apple' && i.title.startsWith('Điện'));
  assert.deepEqual(out.map((i) => i.id), matches.slice(5, 10).map((i) => i.id));
});

test('an API that ignores offset is read once instead of repeating its items', async () => {
  let calls = 0;
  const out = await runCollectionQuery(normalizeCollectionQuery('x', { search: 'tablet' })!, async () => { calls++; return items.slice(0, 100); });
  assert.equal(calls, 2);
  assert.equal(out.length, 50);
});
