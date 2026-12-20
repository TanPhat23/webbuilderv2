import { after, afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { redirectModules } from './support/test-stub-modules';
import {
  act,
  cleanup,
  flush,
  React,
  render,
} from './support/sidebar-dom-harness';
import type { FrameElement, TextElement } from '@webbuilder/site-runtime/types/elements/elements';
import type {
  CollaborationContextValue,
  WSCollaborationConfig,
} from '../apps/editor/src/features/collaboration/interfaces/websocket';
import type { CommentThread } from '../apps/editor/src/features/comments/interfaces/elementcomment.interface';

redirectModules({
  '@/features/auth/context/AuthContext': './test-auth-stub.ts',
  '@/features/auth/server/session': './test-auth-server-stub.ts',
  '@tanstack/react-start': './test-start-stub.ts',
  '@tanstack/react-router': './editor-router-stub.ts',
});

const { authState, userState } = await import('./support/test-auth-stub');
const { routerState } = await import('./support/editor-router-stub');
const { useProjectComments, commentThreadKeys } = await import('../apps/editor/src/features/comments/hooks/useProjectComments');
const { dispatchCommentBroadcast } = await import('../apps/editor/src/features/comments/utils/commentEventBus');
const { useCollabRoom } = await import('../apps/editor/src/providers/collaboration/useCollabRoom');
const { useComponentActions } = await import('../apps/editor/src/features/editor/hooks/useComponentActions');
const { useInteractionEvents } = await import('@webbuilder/site-runtime/interactions/hooks/useInteractionEvents');
const { extractFormValues } = await import('@webbuilder/site-runtime/interactions/runtime/hostDom');
const { createVariableStore } = await import('@webbuilder/site-runtime/interactions/runtime/variables');
const { CollaborationContext } = await import('../apps/editor/src/features/collaboration/context/CollaborationContext');
const { EditorContext } = await import('../apps/editor/src/features/editor/context/EditorContext');
const { editorValue } = await import('./support/sidebar-fixtures');
const { useElementStore } = await import('../apps/editor/src/features/editor/store/element-store');
const { projectKeys } = await import('../apps/editor/src/features/projects/hooks/useProjects');
const { collaboratorKeys } = await import('../apps/editor/src/features/collaboration/hooks/useCollaborators');
const { CollaboratorRole } = await import('../apps/editor/src/features/collaboration/interfaces/collaboration.interface');

const h = React.createElement;
const realFetch = globalThis.fetch;
const realWs = globalThis.WebSocket;
const realError = console.error;
const realWarn = console.warn;

class FakeWebSocket {
  static OPEN = 1;
  static instances: FakeWebSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  constructor(readonly url: string) {
    FakeWebSocket.instances.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
  }
  open() {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.();
  }
  receive(data: unknown) {
    this.onmessage?.({ data: JSON.stringify(data) });
  }
}

function makeText(id: string): TextElement {
  return {
    id,
    type: 'Text',
    content: 'Copy',
    pageId: 'page-1',
    styles: {},
    tailwindStyles: '',
  };
}

function makeFrame(id: string): FrameElement {
  return {
    id,
    type: 'Frame',
    content: '',
    pageId: 'page-1',
    styles: {},
    tailwindStyles: '',
    elements: [],
  };
}

beforeEach(() => {
  FakeWebSocket.instances = [];
  routerState.params = { id: 'proj-1' };
  routerState.search = {};
  authState.userId = 'user-1';
  authState.isLoaded = true;
  userState.user = {
    id: 'user-1',
    sub: 'sub-user-1',
    email: 'user-1@example.test',
    firstName: 'Test',
    lastName: 'User',
    username: 'testuser',
    bio: '',
    address: '',
    imageUrl: '',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
  console.error = () => {};
  console.warn = () => {};
  globalThis.WebSocket = FakeWebSocket as unknown as typeof WebSocket;
  useElementStore.getState().beginPage('proj-1', 'page-1', false);
  useElementStore.getState().setElements([], true);
});

afterEach(async () => {
  await cleanup();
  globalThis.fetch = realFetch;
  globalThis.WebSocket = realWs;
  console.error = realError;
  console.warn = realWarn;
});

after(cleanup);

test('useProjectComments manages threads, replies, RBAC permissions, and live WS patches', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: Infinity } },
  });
  const calls: Array<{ method: string; path: string }> = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      'http://localhost:3000',
    );
    if (url.pathname === '/api/gettoken') return Response.json({ tokenJWT: 'tok-1' });
    const method = init?.method ?? 'GET';
    calls.push({ method, path: url.pathname });
    if (method === 'POST' && url.pathname === '/api/v1/projects/proj-1/comments') {
      return Response.json({
        id: 't-new',
        projectId: 'proj-1',
        pageId: 'page-1',
        authorId: 'user-1',
        anchorType: 'page',
        x: 12,
        y: 24,
        orphaned: false,
        resolved: false,
        replyCount: 0,
        lastActivityAt: '2026-12-06T12:00:00Z',
        createdAt: '2026-12-06T12:00:00Z',
        updatedAt: '2026-12-06T12:00:00Z',
        messages: [{ id: 'm-new', threadId: 't-new', authorId: 'user-1', content: 'Hello', createdAt: '2026-12-06T12:00:00Z', updatedAt: '2026-12-06T12:00:00Z' }],
      });
    }
    if (method === 'POST' && url.pathname.endsWith('/messages')) {
      return Response.json({ id: 'm-reply', threadId: 't1', authorId: 'user-1', content: 'Reply', createdAt: '2026-12-06T12:01:00Z', updatedAt: '2026-12-06T12:01:00Z' });
    }
    if (method === 'PATCH' && url.pathname === '/api/v1/comment-threads/t1') {
      return Response.json({
        id: 't1',
        projectId: 'proj-1',
        pageId: 'page-1',
        authorId: 'user-1',
        anchorType: 'page',
        x: 10,
        y: 20,
        orphaned: false,
        resolved: true,
        replyCount: 0,
        lastActivityAt: '2026-12-06T12:02:00Z',
        createdAt: '2026-12-06T10:00:00Z',
        updatedAt: '2026-12-06T12:02:00Z',
      });
    }
    if (method === 'DELETE') return Response.json({ deleted: true, threadId: 't2', threadDeleted: true });
    return Response.json({ data: [], total: 0 });
  }) as typeof fetch;

  try {
    client.setQueryData(projectKeys.detail('proj-1'), { id: 'proj-1', name: 'Site' });
    const seedThreads: CommentThread[] = [
      {
        id: 't1',
        projectId: 'proj-1',
        pageId: 'page-1',
        authorId: 'user-1',
        anchorType: 'page',
        x: 10,
        y: 20,
        orphaned: false,
        resolved: false,
        replyCount: 0,
        lastActivityAt: '2026-12-06T10:00:00Z',
        createdAt: '2026-12-06T10:00:00Z',
        updatedAt: '2026-12-06T10:00:00Z',
        messages: [{ id: 'm1', threadId: 't1', authorId: 'user-1', content: 'First', createdAt: '2026-12-06T10:00:00Z', updatedAt: '2026-12-06T10:00:00Z' }],
      },
      {
        id: 't2',
        projectId: 'proj-1',
        pageId: 'page-1',
        authorId: 'user-2',
        anchorType: 'element',
        elementId: 'el-1',
        x: 0,
        y: 0,
        offsetX: 0.5,
        offsetY: 0.5,
        orphaned: false,
        resolved: true,
        replyCount: 0,
        lastActivityAt: '2026-12-06T09:00:00Z',
        createdAt: '2026-12-06T09:00:00Z',
        updatedAt: '2026-12-06T09:00:00Z',
        messages: [{ id: 'm2', threadId: 't2', authorId: 'user-2', content: 'Second', createdAt: '2026-12-06T09:00:00Z', updatedAt: '2026-12-06T09:00:00Z' }],
      },
    ];
    client.setQueryData(commentThreadKeys.projectList('proj-1'), { data: seedThreads, total: 2 });

    const projApiRef: { current: ReturnType<typeof useProjectComments> | undefined } = { current: undefined };

    function Probe() {
      projApiRef.current = useProjectComments('proj-1');
      return null;
    }

    await render(h(QueryClientProvider, { client }, h(EditorContext.Provider, { value: editorValue() }, h(Probe))));
    assert.equal(projApiRef.current?.threads.length, 2);
    assert.equal(projApiRef.current?.openCount, 1);
    assert.equal(projApiRef.current?.canEditMessage(seedThreads[0].messages![0]), true);
    assert.equal(projApiRef.current?.canDeleteMessage(seedThreads[1].messages![0]), false);

    await act(async () => {
      const created = await projApiRef.current?.createThread({
        pageId: 'page-1',
        anchorType: 'page',
        x: 12,
        y: 24,
        content: 'Hello',
      });
      assert.equal(created?.id, 't-new');
      const reply = await projApiRef.current?.addMessage('t1', 'Reply');
      assert.equal(reply?.id, 'm-reply');
      const resolved = await projApiRef.current?.updateThread('t1', { resolved: true });
      assert.equal(resolved?.resolved, true);
      const deleted = await projApiRef.current?.deleteThread('t2');
      assert.equal(deleted, true);
      dispatchCommentBroadcast('proj-1', {
        type: 'comment:thread:created',
        projectId: 'proj-1',
        pageId: 'page-2',
        threadId: 't-ws',
        thread: { ...seedThreads[0], id: 't-ws', pageId: 'page-2' },
      });
    });

    assert.equal(projApiRef.current?.threads.some((t) => t.id === 't-ws'), true);
    assert.equal(calls.some((c) => c.method === 'POST'), true);
    assert.equal(calls.some((c) => c.method === 'DELETE'), true);
  } finally {
    await cleanup();
    client.clear();
  }
});

test('useCollabRoom initializes provider lifecycle, status updates, and cleanup', async () => {
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.endsWith('/ws-ticket')) {
      return Response.json({ ticket: 'ticket-1', expiresIn: 30 }, { status: 201 });
    }
    return Response.json([]);
  }) as typeof fetch;
  const roomApiRef: { current: ReturnType<typeof useCollabRoom> | undefined } = { current: undefined };
  let syncCount = 0;

  function RoomProbe({ enabled }: { enabled: boolean }) {
    const config: WSCollaborationConfig = {
      projectId: 'proj-1',
      pageId: 'page-1',
      onSync: () => { syncCount += 1; },
    };
    roomApiRef.current = useCollabRoom({
      config,
      wsUrl: 'ws://localhost:1234',
      enabled,
      userId: 'user-1',
      getToken: async () => 'tok-1',
      isLoaded: true,
    });
    return null;
  }

  try {
    const r = await render(h(RoomProbe, { enabled: false }));
    assert.equal(roomApiRef.current?.providerRef.current, null);

    await r.rerender(h(RoomProbe, { enabled: true }));
    await flush(10);
    assert.ok(roomApiRef.current?.providerRef.current);

    const sock = FakeWebSocket.instances.at(-1);
    assert.ok(sock);
    await act(async () => {
      sock.open();
      sock.receive({ type: 'sync:page', payload: { seq: 0, elements: [], users: [] } });
    });
    await flush(10);
    assert.equal(roomApiRef.current?.state.roomState, 'connected');
    assert.equal(roomApiRef.current?.state.isSynced, true);
    assert.equal(syncCount, 1);

    await act(async () => {
      useElementStore.getState().setElements([makeFrame('f1')], false);
    });

    await r.unmount();
    assert.equal(roomApiRef.current?.providerRef.current, null);
  } finally {
    await cleanup();
  }
});

test('useComponentActions validates permissions and inputs before creating a component', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      'http://localhost:3000',
    );
    if (url.pathname === '/api/gettoken') return Response.json({ tokenJWT: 'tok-1' });
    return Response.json({
      id: 'cp-new',
      name: 'Empty Card',
      type: 'cp',
      projectId: 'proj-1',
      styles: {},
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    });
  }) as typeof fetch;

  try {
    client.setQueryData(collaboratorKeys.byProject('proj-1'), [
      { userId: 'user-1', role: CollaboratorRole.OWNER },
    ]);
    client.setQueryData(projectKeys.pages('proj-1'), [
      { Id: 'page-1', Name: 'Home', Type: 'sp', ProjectId: 'proj-1', DeletedAt: null },
    ]);

    const item = makeText('src-el');
    useElementStore.getState().setElements([item], true);

    const compActionsRef: { current: ReturnType<typeof useComponentActions> | undefined } = { current: undefined };
    const canvasRef: React.RefObject<HTMLElement | null> = { current: null };
    const collab: CollaborationContextValue = {
      isConnected: true,
      roomState: 'connected',
      error: null,
      isSynced: true,
      pendingUpdates: 0,
      collabType: 'websocket',
      canvasRef,
      updateElement: async () => {},
      createElement: async () => {},
      deleteElement: async () => {},
      moveElement: async () => {},
      reconnect: async () => {},
    };

    function CompHost() {
      compActionsRef.current = useComponentActions();
      return null;
    }

    await render(
      h(
        QueryClientProvider,
        { client },
        h(
          EditorContext.Provider,
          { value: { ...editorValue(), projectId: 'proj-1', pageId: 'page-1' } },
          h(CollaborationContext.Provider, { value: collab }, h(CompHost)),
        ),
      ),
    );

    assert.equal(compActionsRef.current?.canCreate, true);
    assert.equal(compActionsRef.current?.canReplace, true);

    await assert.rejects(() => compActionsRef.current!.createComponent('   '), /1 to 255/);
    await assert.rejects(() => compActionsRef.current!.createComponent('Card', { fromElementId: 'missing' }), /Select an element/);

    const created = await compActionsRef.current!.createComponent('Empty Card');
    assert.equal(created.id, 'cp-new');
    assert.equal(created.name, 'Empty Card');
  } finally {
    await cleanup();
    client.clear();
  }
});

test('useInteractionEvents wires native, hover, image error, and mutation handlers on the host root', async () => {
  const vars = createVariableStore(
    {
      clicks: { type: 'string', default: '0' },
      broken: { type: 'string', default: '0' },
    },
    { namespace: 'test-ns' },
  );
  function Host() {
    const rootRef = React.useRef<HTMLDivElement | null>(null);
    const idsRef = React.useRef(new Set(['btn-1', 'img-1']));
    const firedRef = React.useRef(new Map<string, Set<string>>());
    const imageErrorsRef = React.useRef(new WeakMap());
    const index = React.useMemo(
      () =>
        new Map([
          ['btn-1', { ix1: { on: 'click', do: [{ set: 'clicks', to: '1' }] } }],
          ['img-1', { ix2: { on: 'error', do: [{ set: 'broken', to: '1' }] } }],
        ]) as unknown as Parameters<typeof useInteractionEvents>[0]['index'],
      [],
    );
    const platformFactory = React.useCallback(
      () => ({
        byId: (id: string) => rootRef.current?.querySelector(`[data-element-id="${id}"]`) ?? null,
        toast: () => {},
        navigate: () => {},
        openUrl: () => {},
        scrollTo: () => {},
      }),
      [],
    );

    useInteractionEvents({
      rootRef,
      enabled: true,
      platform: platformFactory as never,
      flows: {},
      vars,
      index,
      idsRef,
      fired: firedRef.current,
      imageErrors: imageErrorsRef.current,
    });

    return h(
      'div',
      { ref: rootRef },
      h('form', { name: 'signup' },
        h('input', { name: 'email', defaultValue: 'a@b.com' }),
        h('button', { type: 'button', 'data-element-id': 'btn-1' }, 'Go'),
      ),
      h('img', { 'data-element-id': 'img-1', src: '/missing.png', alt: '' }),
    );
  }

  try {
    const r = await render(h(Host));
    const formInput = r.container.querySelector('input[name="email"]')!;
    const formValues = extractFormValues(formInput, r.container.ownerDocument);
    assert.deepEqual({ ...formValues }, { email: 'a@b.com' });

    const btn = r.container.querySelector('[data-element-id="btn-1"]')!;
    const img = r.container.querySelector('[data-element-id="img-1"]')!;
    await act(async () => {
      btn.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
      btn.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true, cancelable: true }));
      img.dispatchEvent(new window.Event('error', { bubbles: false }));
      img.setAttribute('src', '/missing-2.png');
    });
    await flush(10);
    assert.equal(vars.get('clicks'), '1');
    assert.equal(vars.get('broken'), '1');
  } finally {
    await cleanup();
  }
});
