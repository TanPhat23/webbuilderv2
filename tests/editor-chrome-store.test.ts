import { strict as assert } from 'node:assert';
import { beforeEach, test } from 'node:test';

// In-memory localStorage, installed before the store module loads.
const storage = new Map<string, string>();
(globalThis as { window?: unknown }).window = {
  localStorage: {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => void storage.set(k, v),
    removeItem: (k: string) => void storage.delete(k),
  },
};
storage.set(
  'editor-chrome',
  JSON.stringify({ state: { activePanel: 'cms', panelOpen: false, inspectorOpen: false }, version: 1 }),
);

const { DEFAULT_CHROME, sanitizeChrome, useEditorChromeStore } = await import(
  '../apps/editor/src/features/editor/store/editor-chrome-store'
);

const layout = () => {
  const { activePanel, panelOpen, inspectorOpen } = useEditorChromeStore.getState();
  return { activePanel, panelOpen, inspectorOpen };
};

test('renders defaults until rehydrated, then loads the stored layout', async () => {
  assert.equal(useEditorChromeStore.persist.hasHydrated(), false);
  assert.deepEqual(layout(), DEFAULT_CHROME);
  await useEditorChromeStore.persist.rehydrate();
  assert.deepEqual(layout(), { activePanel: 'cms', panelOpen: false, inspectorOpen: false });
});

test('a corrupt stored layout rehydrates to defaults', async () => {
  storage.set('editor-chrome', JSON.stringify({ state: { activePanel: 'tools', panelOpen: 'yes' }, version: 1 }));
  await useEditorChromeStore.persist.rehydrate();
  assert.deepEqual(layout(), DEFAULT_CHROME);
});

test('changes are written back to storage', () => {
  useEditorChromeStore.getState().selectPanel('layers');
  const saved = JSON.parse(storage.get('editor-chrome') ?? '{}');
  assert.equal(saved.state.activePanel, 'layers');
});

test('store transitions', async (t) => {
  beforeEach(() => useEditorChromeStore.setState({ ...DEFAULT_CHROME }));

  await t.test('selecting another rail item switches and opens the panel', () => {
    useEditorChromeStore.setState({ ...DEFAULT_CHROME, panelOpen: false });
    useEditorChromeStore.getState().selectPanel('layers');
    assert.deepEqual(layout(), { ...DEFAULT_CHROME, activePanel: 'layers', panelOpen: true });
  });

  await t.test('re-selecting the open item collapses it, and again re-opens it', () => {
    useEditorChromeStore.setState({ ...DEFAULT_CHROME });
    useEditorChromeStore.getState().selectPanel('insert');
    assert.equal(layout().panelOpen, false);
    useEditorChromeStore.getState().selectPanel('insert');
    assert.equal(layout().panelOpen, true);
  });

  await t.test('togglePanel, toggleInspector and closePanel', () => {
    useEditorChromeStore.setState({ ...DEFAULT_CHROME });
    useEditorChromeStore.getState().togglePanel();
    useEditorChromeStore.getState().toggleInspector();
    assert.equal(layout().panelOpen, false);
    assert.equal(layout().inspectorOpen, false);
    useEditorChromeStore.getState().closePanel();
    assert.equal(layout().panelOpen, false);
  });
});

test('sanitizeChrome falls back to defaults for stale or corrupt values', () => {
  assert.deepEqual(sanitizeChrome(null), DEFAULT_CHROME);
  assert.deepEqual(sanitizeChrome('x'), DEFAULT_CHROME);
  assert.deepEqual(sanitizeChrome({ activePanel: 'tools', panelOpen: 'yes' }), DEFAULT_CHROME);
});

test('sanitizeChrome keeps valid fields', () => {
  assert.deepEqual(
    sanitizeChrome({ activePanel: 'cms', panelOpen: false, inspectorOpen: false }),
    { activePanel: 'cms', panelOpen: false, inspectorOpen: false },
  );
});

test('a saved legacy workflows panel falls back to the insert panel', () => {
  assert.equal(sanitizeChrome({ activePanel: 'workflows' }).activePanel, DEFAULT_CHROME.activePanel);
});

test('inspectorTab switches cleanly and openInspectorTab expands a collapsed inspector', () => {
  useEditorChromeStore.setState({ ...DEFAULT_CHROME, inspectorOpen: false, inspectorTab: 'style' });
  useEditorChromeStore.getState().setInspectorTab('interact');
  assert.equal(useEditorChromeStore.getState().inspectorTab, 'interact');
  assert.equal(useEditorChromeStore.getState().inspectorOpen, false);

  useEditorChromeStore.getState().openInspectorTab('settings');
  assert.equal(useEditorChromeStore.getState().inspectorTab, 'settings');
  assert.equal(useEditorChromeStore.getState().inspectorOpen, true);
});

test('openSettingsTab opens settings on the requested tab and resets to general on close', () => {
  useEditorChromeStore.getState().openSettingsTab('auth');
  assert.equal(useEditorChromeStore.getState().settingsOpen, true);
  assert.equal(useEditorChromeStore.getState().settingsTab, 'auth');

  useEditorChromeStore.getState().setSettingsOpen(false);
  assert.equal(useEditorChromeStore.getState().settingsOpen, false);
  assert.equal(useEditorChromeStore.getState().settingsTab, 'general');
});

test('codeFocus keeps inspector open when previously open without mutating persisted layout prefs', () => {
  useEditorChromeStore.setState({
    ...DEFAULT_CHROME,
    activePanel: 'insert',
    panelOpen: true,
    inspectorOpen: true,
    inspectorTab: 'settings',
    codeFocus: false,
    codePanelOpen: false,
    codeInspectorOpen: false,
  });
  const savedBefore = storage.get('editor-chrome');

  useEditorChromeStore.getState().setCodeFocus(true);
  assert.equal(useEditorChromeStore.getState().codeFocus, true);
  assert.equal(useEditorChromeStore.getState().codePanelOpen, false);
  assert.equal(useEditorChromeStore.getState().codeInspectorOpen, true);
  assert.equal(useEditorChromeStore.getState().panelOpen, true);
  assert.equal(useEditorChromeStore.getState().inspectorOpen, true);

  // Peeking panels in code focus only flips ephemeral code* flags.
  useEditorChromeStore.getState().selectPanel('layers');
  assert.equal(useEditorChromeStore.getState().activePanel, 'layers');
  assert.equal(useEditorChromeStore.getState().codePanelOpen, true);
  assert.equal(useEditorChromeStore.getState().panelOpen, true);

  useEditorChromeStore.getState().selectPanel('layers');
  assert.equal(useEditorChromeStore.getState().codePanelOpen, false);

  useEditorChromeStore.getState().toggleInspector();
  assert.equal(useEditorChromeStore.getState().codeInspectorOpen, false);
  assert.equal(useEditorChromeStore.getState().inspectorOpen, true);
  assert.equal(useEditorChromeStore.getState().inspectorTab, 'settings');

  // Exiting code focus resets peek flags and restores visual layout intact.
  useEditorChromeStore.getState().setCodeFocus(false);
  assert.equal(useEditorChromeStore.getState().codeFocus, false);
  assert.equal(useEditorChromeStore.getState().codePanelOpen, false);
  assert.equal(useEditorChromeStore.getState().codeInspectorOpen, false);
  assert.equal(useEditorChromeStore.getState().panelOpen, true);
  assert.equal(useEditorChromeStore.getState().inspectorOpen, true);
  assert.equal(useEditorChromeStore.getState().inspectorTab, 'settings');

  // Also ensure codeFocus fields were never persisted into localStorage.
  const parsed = JSON.parse(storage.get('editor-chrome') ?? savedBefore ?? '{}');
  assert.equal('codeFocus' in (parsed.state ?? {}), false);
  assert.equal('codePanelOpen' in (parsed.state ?? {}), false);
  assert.equal('codeInspectorOpen' in (parsed.state ?? {}), false);
});
