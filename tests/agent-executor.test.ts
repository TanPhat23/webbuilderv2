// $WEB/tests/agent-executor.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { createExecutor, type AgentHost } from "../apps/editor/src/features/agent/executor";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import type { PersistedCodePreamble } from "@webbuilder/site-runtime/types/site";
import { cloneComponentTree } from "@webbuilder/site-runtime/projects/components";

const PAGE = "page_1";
const el = (id: string, type: string, extra: Record<string, unknown> = {}) =>
  ({ id, type, pageId: PAGE, content: "", styles: {}, settings: null, ...extra }) as unknown as EditorElement;

function host(overrides: Partial<AgentHost> = {}) {
  const calls = { replace: [] as EditorElement[][], notified: [] as string[], preambles: [] as unknown[], opened: [] as string[], created: [] as string[], styles: [] as unknown[], projectNotes: [] as string[] };
  let elements: EditorElement[] = [el("sec", "Section", { elements: [el("t", "Text", { content: "Hello" })] })];
  const h: AgentHost = {
    getElements: () => elements,
    getComponents: async () => ({ pages: [], elements: [], pageIds: new Set() }),
    createComponent: async (name) => ({ id: "master", name }),
    getPageId: () => PAGE,
    isReady: () => true,
    canEdit: () => true,
    canEditProject: () => true,
    canCreatePages: () => true,
    createPage: async (name) => { calls.created.push(name); return { id: "new_page", name }; },
    openPage: async (id) => { calls.opened.push(id); return id !== "ghost"; },
    setProjectStyle: async (patch) => { calls.styles.push(patch); return { css: "old{}" }; },
    notifyProjectChanged: (s) => calls.projectNotes.push(s),
    replaceTree: (next) => { calls.replace.push(next); elements = next; },
    getSelectedId: () => "t",
    generateCode: async () => "export default function Generated() { return null }",
    getPreamble: () => ({ imports: "", top: "", body: "" }),
    setPreamble: (p) => calls.preambles.push(p),
    notifyChanged: (s) => calls.notified.push(s),
    getWorkspacePages: async () => [{ id: PAGE, name: "Home", slug: "", type: "sp" }],
    getProjectStyles: async () => ({ css: "", theme: {} }),
    getInteractionsCode: async () => null,
    canDeletePages: () => true,
    deletePage: async () => {},
    ...overrides,
  };
  return { h, calls };
}
const req = (tool: string, args: unknown, extra: Record<string, unknown> = {}) => ({ requestId: `r-${Math.random()}`, tool, pageId: PAGE, args, ...extra });

test("apply_edits applies once, as one undo step, and notifies", async () => {
  const { h, calls } = host();
  const out = await createExecutor(h)(req("apply_edits", { operations: [{ op: "update", id: "t", set: { content: "A" } }, { op: "update", id: "t", set: { content: "B" } }] }));
  assert.equal(out.ok, true);
  assert.equal(calls.replace.length, 1, "two operations must still be a single replaceTree call");
  assert.equal(calls.notified.length, 1);
});

test("an invalid operation changes nothing and reports issues with paths", async () => {
  const { h, calls } = host();
  const out = await createExecutor(h)(req("apply_edits", { operations: [{ op: "delete", id: "t" }, { op: "delete", id: "ghost" }] }));
  assert.equal(out.ok, false);
  if (!out.ok) {
    assert.equal(out.error.code, "invalid_edit");
    assert.equal(out.error.issues?.[0].path, "operations[1].id");
  }
  assert.equal(calls.replace.length, 0);
});

test("a read-only user cannot write but can read", async () => {
  const { h, calls } = host({ canEdit: () => false });
  const run = createExecutor(h);
  const denied = await run(req("apply_edits", { operations: [{ op: "delete", id: "t" }] }));
  assert.ok(!denied.ok && denied.error.code === "forbidden");
  assert.equal(calls.replace.length, 0);
  assert.equal((await run(req("get_code", {}))).ok, true);
  assert.equal((await run(req("get_selection", {}))).ok, true);
});

test("a request for a page that is not open fails with page_not_open and changes nothing", async () => {
  const { h, calls } = host({ getPageId: () => "page_2" });
  const out = await createExecutor(h)(req("apply_edits", { operations: [{ op: "delete", id: "t" }] }));
  assert.ok(!out.ok && out.error.code === "page_not_open");
  assert.match(out.ok ? "" : out.error.message, /page_1/);
  assert.equal(calls.replace.length, 0);
});

test("the same request id is applied once even when delivered twice", async () => {
  const { h, calls } = host();
  const run = createExecutor(h);
  const r = req("apply_edits", { operations: [{ op: "update", id: "t", set: { content: "Once" } }] }, { requestId: "dup-1" });
  const first = await run(r);
  const second = await run(r);
  assert.deepEqual(second, first);
  assert.equal(calls.replace.length, 1);
});

test("set_code parses the source, replaces the tree once and saves a changed preamble", async () => {
  const { h, calls } = host();
  const code = `export default function Generated() {\n  return (\n    <section data-element-id="sec">\n      <div data-element-id="t">Changed text</div>\n    </section>\n  );\n}\n`;
  const out = await createExecutor(h)(req("set_code", { code }));
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(calls.replace.length, 1);
  const sec = calls.replace[0][0] as unknown as { elements: { content: string }[] };
  assert.equal(sec.elements[0].content, "Changed text");
});

test("set_code with code the parser rejects reports the location and changes nothing", async () => {
  const { h, calls } = host();
  const out = await createExecutor(h)(req("set_code", { code: "export default function Generated() { return <section> }" }));
  assert.ok(!out.ok && out.error.code === "invalid_edit");
  assert.match(out.ok ? "" : (out.error.issues?.[0].path ?? ""), /^code:\d+:\d+$/);
  assert.equal(calls.replace.length, 0);
});

test("get_selection returns the selected element, get_code returns the source", async () => {
  const { h } = host();
  const run = createExecutor(h);
  const sel = await run(req("get_selection", {}));
  assert.ok(sel.ok);
  assert.deepEqual((sel.ok && (sel.result as { elements: { id: string }[] }).elements.map((e) => e.id)), ["t"]);
  const code = await run(req("get_code", {}));
  assert.ok(code.ok && typeof (code.result as { code: string }).code === "string");
});

test("unknown tools and a throwing host become clean errors", async () => {
  const { h } = host({ generateCode: async () => { throw new Error("boom"); } });
  const run = createExecutor(h);
  const unknown = await run(req("format_disk", {}));
  assert.ok(!unknown.ok && unknown.error.code === "unknown_tool");
  const broke = await run(req("get_code", {}));
  assert.ok(!broke.ok && broke.error.code === "internal");
});

test("get_page returns the live tree, not the last save", async () => {
  const { h } = host();
  const out = await createExecutor(h)(req("get_page", {}));
  assert.ok(out.ok);
  if (out.ok) {
    const r = out.result as { source: string; elements: { id: string; children?: { id: string; content?: string }[] }[] };
    assert.equal(r.source, "editor");
    assert.equal(r.elements[0].children?.[0].content, "Hello");
  }
});

test("page tools wait while the page is still loading", async () => {
  const { h, calls } = host({ isReady: () => false });
  const run = createExecutor(h);
  for (const tool of ["get_page", "get_code", "apply_edits"]) {
    const out = await run(req(tool, { operations: [{ op: "delete", id: "t" }] }));
    assert.ok(!out.ok && out.error.code === "editor_not_ready", tool);
  }
  assert.equal(calls.replace.length, 0);
});

test("open_page switches page, works from any open page, and rejects unknown pages", async () => {
  const { h, calls } = host({ getPageId: () => "page_2" });
  const run = createExecutor(h);
  const ok = await run(req("open_page", { pageId: "page_1" }, { pageId: undefined }));
  assert.ok(ok.ok);
  assert.deepEqual(calls.opened, ["page_1"]);
  const missing = await run(req("open_page", { pageId: "ghost" }, { pageId: undefined }));
  assert.ok(!missing.ok && missing.error.code === "page_not_found");
  const same = await createExecutor(host().h)(req("open_page", { pageId: PAGE }));
  assert.ok(same.ok && (same.result as { alreadyOpen?: boolean }).alreadyOpen);
});

test("set_project_style sanitizes the CSS, reports what it replaced and can be undone", async () => {
  const { h, calls } = host({ getPageId: () => undefined });
  const out = await createExecutor(h)(req("set_project_style", { css: "<style>body{color:red}</style><script>x</script>", theme: { fontFamily: "Inter" } }, { pageId: undefined }));
  assert.ok(out.ok);
  assert.equal((calls.styles[0] as { css: string }).css, "body{color:red}");
  assert.equal((out as { result: { previousCss: string } }).result.previousCss, "old{}");
  assert.equal(calls.projectNotes.length, 1);
});

test("set_project_style needs project edit rights and something to set", async () => {
  const denied = await createExecutor(host({ canEditProject: () => false }).h)(req("set_project_style", { css: "a{}" }));
  assert.ok(!denied.ok && denied.error.code === "forbidden");
  const { h, calls } = host();
  const empty = await createExecutor(h)(req("set_project_style", {}));
  assert.ok(!empty.ok && empty.error.code === "invalid_edit");
  const bad = await createExecutor(h)(req("set_project_style", { theme: ["x"] }));
  assert.ok(!bad.ok);
  assert.equal(calls.styles.length, 0);
});

test("set_project_style validates theme tokens and merges presets cleanly", async () => {
  const { h, calls } = host();
  const run = createExecutor(h);

  const badPreset = await run(req("set_project_style", { preset: "Neon" }, { pageId: undefined }));
  assert.ok(!badPreset.ok && badPreset.error.code === "invalid_edit");
  assert.equal(badPreset.error.issues?.[0]?.path, "preset");

  const badToken = await run(req("set_project_style", { theme: { shadowStyle: "huge" } }, { pageId: undefined }));
  assert.ok(!badToken.ok && badToken.error.code === "invalid_edit");
  assert.equal(badToken.error.issues?.[0]?.path, "theme.shadowStyle");
  assert.equal(calls.styles.length, 0);

  const presetRes = await run(req("set_project_style", {
    preset: "green forest",
    theme: { fontFamily: "Lora", borderRadius: 12 },
  }, { pageId: undefined }));
  assert.equal(presetRes.ok, true);
  assert.equal(calls.styles.length, 1);
  const applied = (calls.styles[0] as { theme: Record<string, unknown> }).theme;
  assert.equal(applied.primary, "#10b981");
  assert.equal(applied.fontFamily, "Lora");
  assert.equal(applied.borderRadius, 12);
});

test("create_page makes an empty page and can open it", async () => {
  const { h, calls } = host({ getPageId: () => undefined });
  const run = createExecutor(h);
  const plain = await run(req("create_page", { name: "  Pricing " }, { pageId: undefined }));
  assert.ok(plain.ok);
  assert.deepEqual(calls.created, ["Pricing"]);
  assert.deepEqual(calls.opened, []);
  const open = await run(req("create_page", { name: "About", open: true }, { pageId: undefined }));
  assert.ok(open.ok && (open.result as { opened: boolean; pageId: string }).opened);
  assert.deepEqual(calls.opened, ["new_page"]);
});

test("create_page needs the right to create pages and a sane name", async () => {
  const denied = await createExecutor(host({ canCreatePages: () => false }).h)(req("create_page", { name: "x" }));
  assert.ok(!denied.ok && denied.error.code === "forbidden");
  const { h, calls } = host();
  for (const args of [{}, { name: "   " }, { name: "a".repeat(256) }, { name: "ok", open: "yes" }]) {
    const out = await createExecutor(h)(req("create_page", args));
    assert.ok(!out.ok && out.error.code === "invalid_edit", JSON.stringify(args).slice(0, 40));
  }
  assert.equal(calls.created.length, 0);
});

test("create_page supports dynamic :param, catch-all *, and CMS collection options and validates constraints", async () => {
  const createdCalls: Array<{ name: string; options?: unknown }> = [];
  const { h } = host({
    getPageId: () => undefined,
    createPage: async (name, options) => {
      createdCalls.push({ name, options });
      return {
        id: "dp_1",
        name,
        slug: options?.slug ?? "",
        type: options?.type ?? "sp",
        contentTypeId: options?.contentTypeId ?? null,
      };
    },
  });
  const run = createExecutor(h);

  const dynamic = await run(req("create_page", {
    name: "Blog Post",
    type: "dp",
    slug: "/blog/:slug/",
    contentTypeId: "ct-blog",
  }, { pageId: undefined }));
  assert.equal(dynamic.ok, true);
  assert.deepEqual(createdCalls[0], {
    name: "Blog Post",
    options: { type: "dp", slug: "blog/:slug", contentTypeId: "ct-blog" },
  });

  const catchAll = await run(req("create_page", {
    name: "Docs Fallback",
    type: "dp",
    slug: "docs/*path",
    requireAuth: true,
  }, { pageId: undefined }));
  assert.equal(catchAll.ok, true);
  assert.deepEqual(createdCalls[1], {
    name: "Docs Fallback",
    options: { type: "dp", slug: "docs/*path", requireAuth: true },
  });

  for (const bad of [
    { name: "Bad", type: "cp" },
    { name: "Bad", type: "sp", slug: "blog/:slug" },
    { name: "Bad", slug: "docs/*path" },
    { name: "Bad", type: "dp", slug: "docs/*path/edit" },
    { name: "Bad", type: "sp", contentTypeId: "ct-blog" },
  ]) {
    const out = await run(req("create_page", bad, { pageId: undefined }));
    assert.ok(!out.ok && out.error.code === "invalid_edit", JSON.stringify(bad));
  }
  assert.equal(createdCalls.length, 2);
});

test("a refused write says why, so the CLI can tell the user what to change", async () => {
  const { h, calls } = host({ canEdit: () => false, whyNotEditable: () => ({ code: "editor_locked", message: "The editor is in code mode." }) });
  const out = await createExecutor(h)(req("apply_edits", { operations: [{ op: "delete", id: "t" }] }));
  assert.ok(!out.ok && out.error.code === "editor_locked" && /code mode/.test(out.error.message));
  assert.equal(calls.replace.length, 0);
});

test("component tools list roots and usage, create a master, and detach an instance", async () => {
  const root = el("root", "Text", { pageId: "master", content: "Master content" });
  const link = el("linked", "Text", { settings: { component: { pageId: "master", rootId: "root" } } });
  const { h, calls } = host({
    getElements: () => [link],
    getComponents: async () => ({ pages: [{ id: "master", name: "Card" }], elements: [root, link], pageIds: new Set(["master"]) }),
    createComponent: async (name, fromElementId) => ({ id: "created", name, rootId: fromElementId === "linked" ? "created-root" : undefined }),
  });
  const run = createExecutor(h);
  const listed = await run(req("list_components", {}));
  assert.deepEqual(listed, { ok: true, result: { components: [{ id: "master", name: "Card", usage: 1, root: { id: "root", type: "Text", content: "Master content" } }] } });
  const read = await run(req("get_page", {}));
  assert.ok(read.ok);
  const [node] = (read.result as { elements: Record<string, unknown>[] }).elements;
  assert.deepEqual(node.component, { id: "master", name: "Card" });
  assert.equal("children" in node, false);
  assert.deepEqual(await run(req("create_component", { name: "New", fromElementId: "linked" })), { ok: true, result: { id: "created", name: "New", rootId: "created-root" } });
  assert.deepEqual(await run(req("create_component", { name: "Empty" })), { ok: true, result: { id: "created", name: "Empty", rootId: undefined } });
  assert.equal((await run(req("detach_component", { elementId: "linked" }))).ok, true);
  assert.equal(calls.replace.length, 1);
  assert.equal(calls.replace[0][0].content, "Master content");
  assert.equal(calls.replace[0][0].settings?.component, undefined);
});

test("duplicate component creation requests share the in-flight operation", async () => {
  let calls = 0;
  let complete!: () => void;
  const save = new Promise<void>((resolve) => { complete = resolve; });
  const { h } = host({
    createComponent: async (name) => {
      calls++;
      await save;
      return { id: "master", name };
    },
  });
  const run = createExecutor(h);
  const request = req("create_component", { name: "Card" });
  const first = run(request);
  const duplicate = run(request);
  complete();
  assert.deepEqual(await first, await duplicate);
  assert.equal(calls, 1);
});

test("code edits cannot add children to linked instances", async () => {
  const { h, calls } = host({
    getElements: () => [el("linked", "Section", { settings: { component: { pageId: "master", rootId: "root" } } })],
  });
  const result = await createExecutor(h)(req("set_code", {
    code: 'export default function Generated() { return <section data-element-id="linked"><div>New child</div></section> }',
  }));
  assert.ok(!result.ok && result.error.code === "invalid_edit");
  assert.equal(calls.replace.length, 0);
});

test("set_code commits local PascalCase helper components into 'cp' masters and links instances", async () => {
  const createdMasters: Array<{ id: string; name: string; root: EditorElement }> = [];
  const { h, calls } = host({
    createComponentFromTree: async (name, root) => {
      const id = `cp_${createdMasters.length + 1}`;
      createdMasters.push({ id, name, root });
      return { id, name, rootId: root.id };
    },
  });
  const code = `
    function BadgeCard({ label = 'New' }: { label?: string }) {
      return <article className="p-4"><h3>{label}</h3></article>;
    }
    export default function Page() {
      return <section data-element-id="sec"><BadgeCard label="Featured" /></section>;
    }
  `;
  const out = await createExecutor(h)(req("set_code", { code }));
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(createdMasters.length, 1);
  assert.equal(createdMasters[0]?.name, "BadgeCard");
  assert.equal(calls.replace.length, 1);
  const sec = (calls.replace[0]![0] as unknown as { elements: EditorElement[] });
  const card = sec.elements[0]!;
  assert.deepEqual((card.settings as { component?: { pageId: string } })?.component?.pageId, "cp_1");
});

test("set_code refuses local component extraction when canCreatePages is false", async () => {
  const { h, calls } = host({ canCreatePages: () => false });
  const code = `
    function Card() { return <div>Hi</div>; }
    export default function Page() { return <section><Card /></section>; }
  `;
  const out = await createExecutor(h)(req("set_code", { code }));
  assert.equal(out.ok, false);
  if (!out.ok) assert.equal(out.error.code, "forbidden");
  assert.equal(calls.replace.length, 0);
});

test("set_code rolls back earlier created 'cp' masters if a later master creation fails (Review Focus #5)", async () => {
  const deleted: string[] = [];
  let attempt = 0;
  const { h, calls } = host({
    createComponentFromTree: async (name, root) => {
      attempt += 1;
      if (attempt === 2) throw new Error("socket timeout");
      return { id: `cp_${attempt}`, name, rootId: root.id };
    },
    deleteComponentMaster: async (pageId) => {
      deleted.push(pageId);
    },
  });
  const code = `
    function HeaderBar() { return <header>Top</header>; }
    function PricingCard() { return <article>Tier</article>; }
    export default function Page() {
      return <section><HeaderBar /><PricingCard /></section>;
    }
  `;
  const out = await createExecutor(h)(req("set_code", { code }));
  assert.equal(out.ok, false);
  assert.deepEqual(deleted, ["cp_1"], "first created master must be rolled back");
  assert.equal(calls.replace.length, 0, "open page tree must remain untouched");
});

test("set_code rolls back created 'cp' masters and aborts if open page changes mid-flight", async () => {
  const deleted: string[] = [];
  let currentPageId = "p1";
  const { h, calls } = host({
    getPageId: () => currentPageId,
    createComponentFromTree: async (name, root) => {
      currentPageId = "p2";
      return { id: "cp_mid", name, rootId: root.id };
    },
    deleteComponentMaster: async (pageId) => {
      deleted.push(pageId);
    },
  });
  const code = `
    function Banner() { return <section>Hello</section>; }
    export default function Page() {
      return <main><Banner /></main>;
    }
  `;
  const out = await createExecutor(h)(req("set_code", { code }, { pageId: "p1" }));
  assert.equal(out.ok, false);
  if (!out.ok) assert.equal(out.error.code, "page_not_open");
  assert.deepEqual(deleted, ["cp_mid"]);
  assert.equal(calls.replace.length, 0);
});

test("list_files returns virtual file entries for pages, cp components, globals.css, theme.ts, and optional interactions.ts", async () => {
  const { h } = host({
    canEdit: () => false,
    canEditProject: () => true,
    getWorkspacePages: async () => [
      { id: PAGE, name: "Home", slug: "", type: "sp" },
      { id: "p_blog", name: "Blog Post", slug: "blog/:slug", type: "dp" },
      { id: "cp_card", name: "Feature Card", slug: "", type: "cp" },
    ],
    getInteractionsCode: async () => "export function bindInteractions() { return () => {}; }",
  });

  const out = await createExecutor(h)(req("list_files", {}, { pageId: undefined }));
  assert.equal(out.ok, true, JSON.stringify(out));
  if (out.ok) {
    const files = (out.result as { files: Array<{ path: string; kind: string; language: string; readOnly: boolean; pageId?: string }> }).files;
    assert.deepEqual(files, [
      { path: "src/pages/index.tsx", kind: "page", language: "typescript", readOnly: true, pageId: PAGE },
      { path: "src/pages/blog/[slug].tsx", kind: "page", language: "typescript", readOnly: true, pageId: "p_blog" },
      { path: "src/components/FeatureCard.tsx", kind: "component", language: "typescript", readOnly: true, pageId: "cp_card" },
      { path: "src/styles/globals.css", kind: "css", language: "css", readOnly: false },
      { path: "src/theme.ts", kind: "theme", language: "typescript", readOnly: false },
      { path: "src/interactions.ts", kind: "interactions", language: "typescript", readOnly: true },
    ]);
  }
});

test("read_file reads globals.css, theme.ts, interactions.ts, open page, and returns page_not_open for another page", async () => {
  const { h } = host({
    canEdit: () => true,
    canEditProject: () => false,
    getWorkspacePages: async () => [
      { id: PAGE, name: "Home", slug: "", type: "sp" },
      { id: "p_about", name: "About", slug: "about", type: "sp" },
    ],
    getProjectStyles: async () => ({
      css: "body { color: #111; }",
      theme: { primary: "#2563eb", fontFamily: "Inter" },
    }),
    getInteractionsCode: async () => null,
    generateCode: async () => "export default function Home() { return <section>Home</section>; }",
  });

  const run = createExecutor(h);

  const cssRes = await run(req("read_file", { path: "src/styles/globals.css" }, { pageId: undefined }));
  assert.deepEqual(cssRes, {
    ok: true,
    result: { path: "src/styles/globals.css", content: "body { color: #111; }", language: "css", readOnly: true },
  });

  const themeRes = await run(req("read_file", { path: "src/theme.ts" }, { pageId: undefined }));
  assert.equal(themeRes.ok, true);
  if (themeRes.ok) {
    const r = themeRes.result as { path: string; content: string; language: string; readOnly: boolean };
    assert.equal(r.path, "src/theme.ts");
    assert.equal(r.language, "typescript");
    assert.equal(r.readOnly, true);
    assert.match(r.content, /primary: "#2563eb"/);
    assert.match(r.content, /fontFamily: "Inter"/);
  }

  const ixMissing = await run(req("read_file", { path: "src/interactions.ts" }, { pageId: undefined }));
  assert.ok(!ixMissing.ok && ixMissing.error.code === "not_found");

  const openRes = await run(req("read_file", { path: "src/pages/index.tsx" }, { pageId: undefined }));
  assert.deepEqual(openRes, {
    ok: true,
    result: {
      path: "src/pages/index.tsx",
      content: "export default function Home() { return <section>Home</section>; }",
      language: "typescript",
      readOnly: false,
    },
  });

  const otherRes = await run(req("read_file", { path: "src/pages/about.tsx" }, { pageId: undefined }));
  assert.equal(otherRes.ok, false);
  if (!otherRes.ok) {
    assert.equal(otherRes.error.code, "page_not_open");
    assert.deepEqual(otherRes.error.issues, [{ path: "pageId", message: "p_about" }]);
  }

  const missingRes = await run(req("read_file", { path: "src/pages/missing.tsx" }, { pageId: undefined }));
  assert.ok(!missingRes.ok && missingRes.error.code === "not_found");
});

test("write_file updates globals.css, theme.ts (with null for removed keys), and rejects interactions.ts", async () => {
  const stylePatches: unknown[] = [];
  const { h, calls } = host({
    getProjectStyles: async () => ({
      css: "old {}",
      theme: { primary: "#111111", fontFamily: "Inter", borderRadius: 8 },
    }),
    setProjectStyle: async (patch) => {
      stylePatches.push(patch);
      return { css: "old {}", theme: { primary: "#111111", fontFamily: "Inter", borderRadius: 8 } };
    },
  });
  const run = createExecutor(h);

  const cssRes = await run(req("write_file", {
    path: "src/styles/globals.css",
    content: "<style>h1{margin:0}</style><script>alert(1)</script>",
  }, { pageId: undefined }));
  assert.deepEqual(cssRes, { ok: true, result: { path: "src/styles/globals.css", updated: true } });
  assert.deepEqual(stylePatches[0], { css: "h1{margin:0}" });
  assert.equal(calls.projectNotes.length, 1);

  const badTheme = await run(req("write_file", {
    path: "src/theme.ts",
    content: `export const theme = { borderRadius: 999 } as const;`,
  }, { pageId: undefined }));
  assert.equal(badTheme.ok, false);
  if (!badTheme.ok) {
    assert.equal(badTheme.error.code, "invalid_edit");
    assert.match(badTheme.error.issues?.[0]?.path ?? "", /^code:\d+:\d+$/);
  }
  assert.equal(stylePatches.length, 1);

  const themeRes = await run(req("write_file", {
    path: "src/theme.ts",
    content: `export const theme = {\n  primary: "#2563eb",\n  shadowStyle: "lg",\n} as const;\n`,
  }, { pageId: undefined }));
  assert.deepEqual(themeRes, { ok: true, result: { path: "src/theme.ts", updated: true } });
  assert.deepEqual(stylePatches[1], {
    theme: {
      primary: "#2563eb",
      shadowStyle: "lg",
      fontFamily: null,
      borderRadius: null,
    },
  });
  assert.equal(calls.projectNotes.length, 2);

  const ixRes = await run(req("write_file", {
    path: "src/interactions.ts",
    content: "export {};",
  }, { pageId: undefined }));
  assert.ok(!ixRes.ok && ixRes.error.code === "invalid_edit");
});

test("write_file updates open page, reports page_not_open for closed page, and creates validated components & pages", async () => {
  const createdComponents: Array<{ name: string; root: EditorElement }> = [];
  const createdPages: Array<{ name: string; options?: unknown }> = [];
  const { h, calls } = host({
    getWorkspacePages: async () => [
      { id: PAGE, name: "Home", slug: "", type: "sp" },
      { id: "p_about", name: "About", slug: "about", type: "sp" },
    ],
    createComponentFromTree: async (name, root) => {
      createdComponents.push({ name, root });
      return { id: "cp_badge", name, rootId: root.id };
    },
    createPage: async (name, options) => {
      createdPages.push({ name, options });
      return { id: "p_pricing", name, slug: options?.slug ?? "pricing", type: options?.type ?? "sp" };
    },
  });
  const run = createExecutor(h);

  const updateOpen = await run(req("write_file", {
    path: "src/pages/index.tsx",
    content: `export default function Home() {\n  return <section data-element-id="sec"><div data-element-id="t">Updated via write_file</div></section>;\n}\n`,
  }, { pageId: undefined }));
  assert.deepEqual(updateOpen, { ok: true, result: { path: "src/pages/index.tsx", pageId: PAGE, updated: true } });
  assert.equal(calls.replace.length, 1);

  const updateClosed = await run(req("write_file", {
    path: "src/pages/about.tsx",
    content: "export default function About() { return <section>About</section>; }",
  }, { pageId: undefined }));
  assert.equal(updateClosed.ok, false);
  if (!updateClosed.ok) {
    assert.equal(updateClosed.error.code, "page_not_open");
    assert.deepEqual(updateClosed.error.issues, [{ path: "pageId", message: "p_about" }]);
  }

  const badComp = await run(req("write_file", {
    path: "src/components/BadgeCard.tsx",
    content: "export default function BadgeCard() { return <><div>A</div><div>B</div></>; }",
  }, { pageId: undefined }));
  assert.ok(!badComp.ok && badComp.error.code === "invalid_edit");
  assert.equal(createdComponents.length, 0);

  const newComp = await run(req("write_file", {
    path: "src/components/BadgeCard.tsx",
    content: "export default function BadgeCard({ label = 'Pro' }: { label?: string }) { return <article><h3>{label}</h3></article>; }",
  }, { pageId: undefined }));
  assert.deepEqual(newComp, {
    ok: true,
    result: { path: "src/components/BadgeCard.tsx", pageId: "cp_badge", created: true },
  });
  assert.equal(createdComponents.length, 1);
  assert.equal(createdComponents[0]?.name, "BadgeCard");

  const badPage = await run(req("write_file", {
    path: "src/pages/pricing.tsx",
    content: "export default function Pricing() { return <section>",
  }, { pageId: undefined }));
  assert.ok(!badPage.ok && badPage.error.code === "invalid_edit");
  assert.equal(createdPages.length, 0);

  const newPage = await run(req("write_file", {
    path: "src/pages/pricing.tsx",
    content: "export default function Pricing() { return <section><h1>Pricing</h1></section>; }",
  }, { pageId: undefined }));
  assert.deepEqual(newPage, {
    ok: true,
    result: { path: "src/pages/pricing.tsx", pageId: "p_pricing", created: true, needsApply: true },
  });
  assert.deepEqual(createdPages[0], {
    name: "Pricing",
    options: { type: "sp", slug: "pricing" },
  });
});

test("delete_file protects config files and last page, enforces component usage force flag, and switches off open page", async () => {
  const deletedPages: string[] = [];
  const cpRoot = el("cp_root", "Text", { pageId: "cp_card", content: "Card" });
  const cpLink = el("cp_link", "Text", { settings: { component: { pageId: "cp_card", rootId: "cp_root" } } });

  const singlePageHost = host({
    getWorkspacePages: async () => [
      { id: PAGE, name: "Home", slug: "", type: "sp" },
      { id: "cp_card", name: "Card", slug: "", type: "cp" },
    ],
    getComponents: async () => ({
      pages: [{ id: "cp_card", name: "Card" }],
      elements: [cpRoot, cpLink],
      pageIds: new Set(["cp_card"]),
    }),
    deletePage: async (id) => { deletedPages.push(id); },
  });
  const runSingle = createExecutor(singlePageHost.h);

  const delCss = await runSingle(req("delete_file", { path: "src/styles/globals.css" }, { pageId: undefined }));
  assert.ok(!delCss.ok && delCss.error.code === "invalid_edit");

  const delLast = await runSingle(req("delete_file", { path: "src/pages/index.tsx" }, { pageId: undefined }));
  assert.ok(!delLast.ok && delLast.error.code === "invalid_edit");

  const delInUse = await runSingle(req("delete_file", { path: "src/components/Card.tsx" }, { pageId: undefined }));
  assert.equal(delInUse.ok, false);
  if (!delInUse.ok) {
    assert.equal(delInUse.error.code, "invalid_edit");
    assert.match(delInUse.error.message, /1/);
  }
  assert.equal(deletedPages.length, 0);

  const delForced = await runSingle(req("delete_file", { path: "src/components/Card.tsx", force: true }, { pageId: undefined }));
  assert.deepEqual(delForced, {
    ok: true,
    result: { path: "src/components/Card.tsx", pageId: "cp_card", deleted: true },
  });
  assert.deepEqual(deletedPages, ["cp_card"]);

  const multiEvents: string[] = [];
  const multiHost = host({
    getPageId: () => PAGE,
    getWorkspacePages: async () => [
      { id: PAGE, name: "Home", slug: "", type: "sp" },
      { id: "p_about", name: "About", slug: "about", type: "sp" },
    ],
    openPage: async (id) => { multiEvents.push(`open:${id}`); return true; },
    deletePage: async (id) => { multiEvents.push(`delete:${id}`); },
  });
  const delOpen = await createExecutor(multiHost.h)(req("delete_file", { path: "src/pages/index.tsx" }, { pageId: undefined }));
  assert.deepEqual(delOpen, {
    ok: true,
    result: { path: "src/pages/index.tsx", pageId: PAGE, deleted: true },
  });
  assert.deepEqual(multiEvents, ["open:p_about", `delete:${PAGE}`]);
});

test("read_file, write_file, and delete_file consistently reject leading slash, file:, traversal, and null-byte paths", async () => {
  const { h } = host();
  const run = createExecutor(h);

  for (const badPath of [
    "/src/pages/index.tsx",
    "file:///src/theme.ts",
    "src/pages/../secret.tsx",
    "src/pages/bad\0.tsx",
  ]) {
    const r = await run(req("read_file", { path: badPath }, { pageId: undefined }));
    assert.ok(!r.ok && r.error.code === "invalid_edit", `read_file should reject ${badPath}`);

    const w = await run(req("write_file", { path: badPath, content: "export default function X() { return <div />; }" }, { pageId: undefined }));
    assert.ok(!w.ok && w.error.code === "invalid_edit", `write_file should reject ${badPath}`);

    const d = await run(req("delete_file", { path: badPath }, { pageId: undefined }));
    assert.ok(!d.ok && d.error.code === "invalid_edit", `delete_file should reject ${badPath}`);
  }
});

test("write_file new page fails with editor_locked or whyNotEditable and does not create an orphan page when canEdit is false", async () => {
  const createdPages: string[] = [];
  const lockedHost = host({
    canEdit: () => false,
    canCreatePages: () => true,
    createPage: async (name) => {
      createdPages.push(name);
      return { id: "p_orphan", name };
    },
  });
  const lockedRes = await createExecutor(lockedHost.h)(
    req("write_file", {
      path: "src/pages/pricing.tsx",
      content: "export default function Pricing() { return <section><h1>Pricing</h1></section>; }",
    }, { pageId: undefined }),
  );
  assert.equal(lockedRes.ok, false);
  if (!lockedRes.ok) {
    assert.equal(lockedRes.error.code, "editor_locked");
  }
  assert.equal(createdPages.length, 0);

  const customReasonHost = host({
    canEdit: () => false,
    whyNotEditable: () => ({ code: "forbidden", message: "Another editor holds the lock." }),
    canCreatePages: () => true,
    createPage: async (name) => {
      createdPages.push(name);
      return { id: "p_orphan", name };
    },
  });
  const customRes = await createExecutor(customReasonHost.h)(
    req("write_file", {
      path: "src/pages/pricing.tsx",
      content: "export default function Pricing() { return <section><h1>Pricing</h1></section>; }",
    }, { pageId: undefined }),
  );
  assert.equal(customRes.ok, false);
  if (!customRes.ok) {
    assert.equal(customRes.error.code, "forbidden");
    assert.equal(customRes.error.message, "Another editor holds the lock.");
  }
  assert.equal(createdPages.length, 0);
});

test("set_code saves the compiled page code so it runs live, and reports code that cannot run", async () => {
  const saved: { pageId: string; codePreamble: PersistedCodePreamble | null }[] = [];
  const { h } = host({
    persistCodeRuntime: (pageId, codePreamble) => saved.push({ pageId, codePreamble }),
    getPersistedCode: () => saved.at(-1)?.codePreamble,
  });
  const code = [
    'import { useState } from "react";',
    "",
    "export default function Generated() {",
    "  const [count, setCount] = useState(0);",
    "  return (",
    '    <section data-element-id="sec">',
    "      <button onClick={() => setCount((c) => c + 1)}>Clicked {count} times</button>",
    "    </section>",
    "  );",
    "}",
    "",
  ].join("\n");
  const out = await createExecutor(h)(req("set_code", { code }));
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].pageId, PAGE);
  const persisted = saved[0].codePreamble;
  assert.equal(persisted?.version, 1);
  assert.equal(persisted?.body, "const [count, setCount] = useState(0);");
  assert.match(persisted?.compiledJs ?? "", /useCompiledPageBindings/);
  assert.equal(JSON.stringify(out).includes("runtimeWarning"), false);

  const broken = code.replace('import { useState } from "react";', 'import { useState } from "react";\nimport fs from "fs";');
  const warned = await createExecutor(h)(req("set_code", { code: broken }));
  assert.equal(warned.ok, true, JSON.stringify(warned));
  assert.match(JSON.stringify(warned), /The code was applied but cannot run live: imports \(line 2\)/);
  assert.equal(saved.length, 2, "code that cannot run still saves its source");
  const kept = saved[1].codePreamble;
  assert.equal(saved[1].pageId, PAGE);
  assert.match(kept?.imports ?? "", /from "fs"/);
  assert.equal(kept?.body, "const [count, setCount] = useState(0);");
  assert.equal(kept?.compiledJs, persisted?.compiledJs, "the last compiled code that worked is kept");
});

function nodeIdsOf(root: EditorElement): string[] {
  const kids = (root as { elements?: EditorElement[] }).elements ?? [];
  return [root.id, ...kids.flatMap(nodeIdsOf)];
}

test("set_code links ported instances to the master's own node ids when the host re-keys the master", async () => {
  const masters: EditorElement[] = [];
  const { h, calls } = host({
    // Like the real host: the master is saved as a copy under new ids.
    createComponentFromTree: async (name, root) => {
      const copy = cloneComponentTree(root, `cp_${masters.length + 1}`);
      const nodeIds = new Map(nodeIdsOf(root).map((id, i) => [id, nodeIdsOf(copy)[i]!]));
      masters.push(copy);
      return { id: copy.pageId, name, rootId: copy.id, nodeIds };
    },
  });
  const code = `
    function BadgeCard({ label = 'New' }: { label?: string }) {
      return <article className="p-4"><h3>{label}</h3></article>;
    }
    export default function Page() {
      return <section data-element-id="sec"><BadgeCard label="Featured" /></section>;
    }
  `;
  const out = await createExecutor(h)(req("set_code", { code }));
  assert.equal(out.ok, true, JSON.stringify(out));
  const masterIds = new Set(nodeIdsOf(masters[0]!));
  const props = (masters[0]!.settings as { componentProps?: Record<string, { nodeId: string }> }).componentProps ?? {};
  assert.ok(Object.keys(props).length > 0, "the master has prop bindings");
  for (const binding of Object.values(props)) assert.ok(masterIds.has(binding.nodeId), `prop points at ${binding.nodeId}, not a master node`);
  const card = (calls.replace[0]![0] as unknown as { elements: EditorElement[] }).elements[0]!;
  const overrides = (card.settings as { component?: { overrides?: Record<string, unknown> } }).component?.overrides ?? {};
  assert.ok(Object.keys(overrides).length > 0, "the instance overrides its label");
  for (const key of Object.keys(overrides)) assert.ok(masterIds.has(key), `override keyed by ${key}, not a master node`);
});

test("autoCreateComponents toggle is respected across set_project_style, set_code, and write_file", async () => {
  let autoCreate = true;
  let createdCount = 0;
  const { h, calls } = host({
    getAutoCreateComponents: async () => autoCreate,
    setProjectStyle: async (patch) => {
      const prev = { autoCreateComponents: autoCreate };
      if (patch.autoCreateComponents !== undefined) autoCreate = patch.autoCreateComponents;
      calls.styles.push(patch);
      return prev;
    },
    createComponentFromTree: async (name, root) => {
      createdCount += 1;
      return { id: `cp_${createdCount}`, name, rootId: root.id };
    },
  });
  const run = createExecutor(h);

  const invalidToggle = await run(req("set_project_style", { autoCreateComponents: "no" }));
  assert.equal(invalidToggle.ok, false);
  if (!invalidToggle.ok) assert.equal(invalidToggle.error.code, "invalid_edit");

  const disableRes = await run(req("set_project_style", { autoCreateComponents: false }));
  assert.equal(disableRes.ok, true);
  assert.equal(autoCreate, false);

  const helperCode = `
    function InfoChip({ label = 'Tip' }: { label?: string }) {
      return <span className="pill">{label}</span>;
    }
    export default function Page() {
      return <section><InfoChip label="Inline Me" /></section>;
    }
  `;

  // With project setting disabled, set_code inlines helpers instead of creating 'cp' masters.
  const inlined = await run(req("set_code", { code: helperCode }));
  assert.equal(inlined.ok, true, JSON.stringify(inlined));
  assert.equal(createdCount, 0);
  const inlineKids = (calls.replace.at(-1)![0] as unknown as { elements: EditorElement[] }).elements;
  assert.equal(inlineKids[0]?.type, "Span");
  assert.equal(inlineKids[0]?.content, "Inline Me");

  // write_file invalid boolean rejected cleanly.
  const badWrite = await run(req("write_file", {
    path: "src/pages/index.tsx",
    content: helperCode,
    autoCreateComponents: "yes",
  }));
  assert.equal(badWrite.ok, false);

  // Per-call autoCreateComponents: true overrides project default false.
  const forcedPort = await run(req("write_file", {
    path: "src/pages/index.tsx",
    content: helperCode,
    autoCreateComponents: true,
  }));
  assert.equal(forcedPort.ok, true, JSON.stringify(forcedPort));
  assert.equal(createdCount, 1);
  if (forcedPort.ok) {
    assert.deepEqual((forcedPort.result as { createdComponents?: string[] }).createdComponents, ["InfoChip"]);
  }
});

test("apply_edits accepts all site-runtime element types including Icon and semantic containers", async () => {
  const { h, calls } = host();
  const run = createExecutor(h);
  const out = await run(req("apply_edits", {
    operations: [
      { op: "create", ref: "hdr", element: { type: "Header", name: "Top Header", tailwindStyles: "w-full bg-primary" } },
      { op: "create", parentId: "hdr", ref: "nav", element: { type: "Nav", name: "Main Nav", tailwindStyles: "flex items-center gap-4" } },
      { op: "create", parentId: "nav", element: { type: "Icon", name: "Phone Icon", tailwindStyles: "text-primary-foreground", settings: { iconName: "smartphone", size: 18, strokeWidth: 2 } } },
      { op: "create", parentId: "nav", element: { type: "Heading", content: "Storefront", tailwindStyles: "text-lg font-bold" } },
      { op: "create", parentId: "hdr", element: { type: "Separator", tailwindStyles: "w-full h-px bg-border" } },
      { op: "create", parentId: "hdr", element: { type: "Progress", settings: { value: 65 } } },
      { op: "create", element: { type: "CMSContentList", name: "Products Grid" } },
    ],
  }));
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(calls.replace.length, 1);
  const root = calls.replace[0];
  const header = root.find((item) => item.type === "Header") as unknown as { elements?: { type: string; elements?: { type: string; settings?: { iconName?: string } }[] }[] } | undefined;
  assert.ok(header, "Header container should be created");
  const nav = header?.elements?.find((item) => item.type === "Nav");
  assert.ok(nav, "Nav child should be nested inside Header");
  const icon = nav?.elements?.find((item) => item.type === "Icon");
  assert.equal(icon?.settings?.iconName, "smartphone");
  assert.ok(root.some((item) => item.type === "CMSContentList"), "CMSContentList should be created");
});
