import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routeNavigationTarget } from '../packages/site-runtime/src/preview/SitePageView';

const preview = { kind: 'preview' as const, projectId: 'p1' };
const domain = { kind: 'domain' as const, subdomain: 'shop' };

test('internal links route in the app, without the preview prefix', () => {
  assert.deepEqual(routeNavigationTarget('/preview/p1/san-pham/x#top', preview), { slug: 'san-pham/x', hash: 'top', replace: undefined });
  assert.deepEqual(routeNavigationTarget('/san-pham/x', domain, true), { slug: 'san-pham/x', hash: undefined, replace: true });
});

test('a link with a query string loads the page, so its code can read the query', () => {
  assert.equal(routeNavigationTarget('/preview/p1?cat=laptop', preview), null);
  assert.equal(routeNavigationTarget('/?q=airpods#deals', domain), null);
});
