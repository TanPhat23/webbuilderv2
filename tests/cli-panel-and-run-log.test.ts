import { act, byLabel, byText, cleanup, click, flush, render, React, type, $q, $$q } from './support/sidebar-dom-harness';
import { redirectModules } from './support/test-stub-modules';
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { toast } from 'sonner';

redirectModules({ '@/features/auth/context/AuthContext': './test-auth-stable-stub.ts' });

const { default: ConnectCliPanel } = await import('../apps/editor/src/features/agent/components/ConnectCliPanel');
const { useAgentActivity } = await import('../apps/editor/src/features/agent/activity');
const { default: RunLogPanel } = await import('../packages/site-runtime/src/interactions/components/RunLogPanel');
const { useRunLogStore } = await import('../packages/site-runtime/src/interactions/runtime/run-log-store');

const h = React.createElement;

interface Call { method: string; path: string; body: unknown; auth: string | undefined }
const realFetch = globalThis.fetch;
const realError = console.error;
let calls: Call[] = [];
let respond: (c: Call) => Response = () => Response.json([]);
let copied: string[] = [];
let clipboardFails = false;
let seenToasts = 0;

beforeEach(() => {
  calls = [];
  copied = [];
  clipboardFails = false;
  respond = () => Response.json([]);
  console.error = () => {};
  seenToasts = toast.getHistory().length;
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const call = {
      method: init?.method ?? 'GET',
      path: new URL(String(input)).pathname,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      auth: (init?.headers as Record<string, string> | undefined)?.Authorization,
    };
    calls.push(call);
    return respond(call);
  }) as typeof fetch;
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text: string) => { if (clipboardFails) throw new Error('denied'); copied.push(text); } },
  });
});
afterEach(async () => {
  await cleanup();
  globalThis.fetch = realFetch;
  console.error = realError;
  useAgentActivity.setState({ lastAt: null, editing: false });
  useRunLogStore.getState().clear();
});

const newToasts = () => toast.getHistory().slice(seenToasts).map((t) => String((t as { title?: unknown }).title));
const tokens = [
  { id: 't1', name: 'Desk', prefix: 'wbk_ab', createdAt: '2026-01-01T00:00:00Z', lastUsedAt: '2026-02-01T00:00:00Z' },
  { id: 't2', name: 'Spare', prefix: 'wbk_cd', createdAt: '2026-01-01T00:00:00Z' },
];
const created = { ...tokens[1], token: 'wbk_secret123', mcpUrl: 'https://mcp.example.com/mcp' };

async function openPanel() {
  const view = await render(h(ConnectCliPanel));
  const header = $q(view.container, 'button');
  await click(header);
  await flush(10);
  return { ...view, header };
}

// ------------------------------------------------------------ ConnectCliPanel

test('the collapsed panel reports the CLI connection state without fetching tokens', async () => {
  const { container } = await render(h(ConnectCliPanel));
  assert.match(container.textContent!, /Not connected/);
  await act(() => useAgentActivity.getState().mark(true));
  assert.match(container.textContent!, /Editing…/);
  await act(() => useAgentActivity.getState().mark(false));
  assert.match(container.textContent!, /Connected ·/);
  assert.equal(calls.length, 0);
});

test('opening the panel lists tokens and when each was last used', async () => {
  respond = () => Response.json(tokens);
  const { container } = await openPanel();
  assert.deepEqual(calls.map((c) => [c.method, c.auth]), [['GET', 'Bearer tok-test']]);
  assert.match(container.textContent!, /Desk wbk_ab… · used /);
  assert.match(container.textContent!, /Spare wbk_cd… · never used/);
});

test('an empty list says so, and a failed load raises a toast', async () => {
  const empty = await openPanel();
  assert.match(empty.container.textContent!, /None yet\./);
  await cleanup();
  respond = () => new Response('', { status: 500 });
  await openPanel();
  assert.ok(newToasts().includes('Could not load your tokens.'));
});

test('creating a token shows a copyable command for each CLI, once', async () => {
  respond = (c) => Response.json(c.method === 'POST' ? created : []);
  const { container, header } = await openPanel();
  await type(byLabel<HTMLInputElement>(container, 'Token name'), 'Work laptop');
  await click(byText(container, 'Create token'));
  await flush(10);
  assert.deepEqual(calls.find((c) => c.method === 'POST')!.body, { name: 'Work laptop' });
  assert.equal(calls.filter((c) => c.method === 'GET').length, 2, 'the list is refreshed');
  assert.match(container.textContent!, /will not be shown again/);
  assert.match(container.querySelector('code')!.textContent!, /^claude mcp add .*wbk_secret123/);

  await click(byLabel(container, 'Copy Claude Code setup'));
  await flush(5);
  assert.match(copied[0], /claude mcp add/);
  assert.ok(newToasts().includes('Copied'));

  await click(byText(container, 'Codex'));
  assert.match(container.querySelector('code')!.textContent!, /codex mcp add/);
  await click(byText(container, 'OpenCode'));
  const config = JSON.parse(container.querySelector('pre')!.textContent!);
  assert.equal(config.mcp.webbuilder.url, created.mcpUrl);
  await click(byText(container, 'Antigravity'));
  assert.ok(JSON.parse(container.querySelector('pre')!.textContent!).mcpServers.webbuilder);

  clipboardFails = true;
  await click(byLabel(container, 'Copy Antigravity setup'));
  await flush(5);
  assert.ok(newToasts().includes('Could not copy'));

  await click(byText(container, 'Done'));
  assert.doesNotMatch(container.textContent!, /wbk_secret123/);

  await click(byText(container, 'Create token'));
  await flush(10);
  await click(header);
  await click(header);
  await flush(10);
  assert.doesNotMatch(container.textContent!, /wbk_secret123/, 'collapsing forgets the secret');
});

test('a blank name cannot be submitted and a failed create is reported', async () => {
  respond = (c) => (c.method === 'POST' ? new Response('', { status: 500 }) : Response.json([]));
  const { container } = await openPanel();
  const input = byLabel<HTMLInputElement>(container, 'Token name');
  await type(input, '   ');
  assert.equal((byText(container, 'Create token') as HTMLButtonElement).disabled, true);
  await type(input, 'x');
  await click(byText(container, 'Create token'));
  await flush(10);
  assert.equal(newToasts().length, 1);
  assert.doesNotMatch(container.textContent!, /will not be shown again/);
});

test('revoking deletes that token and refreshes; failure is reported', async () => {
  let remaining = tokens;
  respond = (c) => {
    if (c.method !== 'DELETE') return Response.json(remaining);
    remaining = tokens.slice(1);
    return new Response(null, { status: 204 });
  };
  const { container } = await openPanel();
  await click(byLabel(container, 'Revoke Desk'));
  await flush(10);
  assert.ok(calls.some((c) => c.method === 'DELETE' && c.path.endsWith('/t1')));
  assert.doesNotMatch(container.textContent!, /Desk/);

  respond = (c) => (c.method === 'DELETE' ? new Response('', { status: 500 }) : Response.json(remaining));
  await click(byLabel(container, 'Revoke Spare'));
  await flush(10);
  assert.ok(newToasts().includes('Could not revoke the token.'));
  assert.match(container.textContent!, /Spare/);
});

// ------------------------------------------------------------ RunLogPanel

const entry = (over: Record<string, unknown> = {}) => ({
  at: 1, status: 'ok', event: 'click', verb: 'toast', path: 'do[0]', elementId: 'btn', ixId: 'ix_1', ...over,
}) as never;

test('RunLogPanel counts entries while collapsed and lists them newest first', async () => {
  const { container } = await render(h(RunLogPanel));
  assert.equal(container.textContent!.trim(), 'Run log');
  await act(() => {
    useRunLogStore.getState().push(entry({ verb: 'first' }));
    useRunLogStore.getState().push(entry({ at: 2, status: 'error', verb: 'second', detail: 'boom happened' }));
    useRunLogStore.getState().push(entry({ at: 3, status: 'skipped', verb: 'third' }));
  });
  assert.equal(container.textContent!.trim(), 'Run log (3)');
  await click($q(container, 'button'));
  const rows = $$q(container, 'li').map((li) => li.textContent!);
  assert.equal(rows.length, 3);
  assert.match(rows[0], /skippedclick · third/);
  assert.match(rows[1], /error.*second.*btn \/ ix_1boom happened/);
  assert.match(rows[2], /ok.*first/);
});

test('RunLogPanel can be cleared and collapsed again', async () => {
  useRunLogStore.getState().push(entry());
  const { container } = await render(h(RunLogPanel));
  await click($q(container, 'button'));
  await click(byLabel(container, 'Clear run log'));
  assert.match(container.textContent!, /Nothing yet\./);
  assert.equal(useRunLogStore.getState().entries.length, 0);
  await click(byLabel(container, 'Collapse run log'));
  assert.equal(container.querySelector('section'), null);
});
