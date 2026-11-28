# Multi-File Virtual React Workspace Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expose every WebBuilder project as a multi-file virtual React repository (`src/pages/*.tsx`, `src/components/*.tsx`, `src/styles/globals.css`, `src/theme.ts`, and read-only `src/interactions.ts`) in both the Monaco Code Editor and the Go MCP server (`list_files`, `read_file`, `write_file`, `delete_file`).

**Architecture:** A pure, DOM-free `lib/workspace/` layer (`virtualFs.ts` + `themeFile.ts`) projects `(project, pages, catalog)` into deterministic virtual paths and parses/validates new paths and `src/theme.ts` AST edits. `EditorCodePanel` mounts a collapsible `FileExplorerSidebar` powered by `useWorkspaceFiles` that synchronizes page/component clicks with the active Canvas page while editing `globals.css` and `theme.ts` in-place. `executor.ts`, `AgentHost.tsx`, and `webbuilder.mcp.go/internal/agent/tools_files.go` expose the exact same virtual file contract to CLI agents.

**Tech Stack:** TypeScript 5.9 (`strict`, zero `any`), React 19, TanStack Router/Query, `@babel/parser`, `@babel/types`, Monaco Editor (`@monaco-editor/react`), `node:test` + `tsx`, `oxlint`, Go 1.23 (`webbuilder.mcp.go`).

**Spec:** `docs/superpowers/specs/2026-11-28-virtual-react-workspace-design.md`

## Global Constraints

- Zero `any` policy across all TypeScript source and test files; avoid `as` type assertions in production files under `apps/` (use `unknown` + type predicates, discriminated unions, `Readonly<T>`, and explicit return types on all exported functions and hooks).
- Zero file-level cycles under `apps/editor/src/**` (`tests/architecture-boundaries.test.ts` Rules 1–10 must pass 100%).
- Path traversal (`..`), leading `/`, null bytes, paths > 255 chars, or paths outside `src/pages/*.tsx`, `src/components/*.tsx`, `src/styles/globals.css`, `src/theme.ts`, `src/interactions.ts` must be rejected in both TypeScript and Go.
- `write_file` on a new `src/pages/*.tsx` or `src/components/*.tsx` must validate TSX via `parseCode` *before* creating any backend page so invalid code never leaves orphan empty pages.
- Do not stage unrelated working-tree files (`apps/editor/src/features/images/**`, etc.) when committing.
- In `webbuilder.mcp.go`, never run `gofmt -w` on `internal/agent/verify_test.go`.

## Review Focus

- **Path traversal & reserved-name injection** (`../etc/passwd`, `src/pages/../../x.tsx`, `src/components/React.tsx`, `src/pages/index.js`, null bytes `\0`) must be rejected by `parseNewVirtualFilePath` and Go `validateVirtualPath` (pinned in Tasks 1 and 4).
- **Duplicate page slugs & catch-all routes** (`""`, `blog/:slug`, `docs/*path`, `"*"`, and two legacy pages sharing `slug: "about"`) must produce unique, collision-free virtual paths (`src/pages/about.tsx` and `src/pages/about-<id6>.tsx`) without dropping either page (pinned in Task 1).
- **Invalid `src/theme.ts` edits** (syntax error, non-literal value like `primary: getColor()`, unknown token key, or `__proto__` key) must return exact `CodeDiagnostic` line/column errors and never call `updateProject` / `setProjectStyle` (pinned in Tasks 1 and 3).
- **Deleting the last route page or an in-use `"cp"` component** via `delete_file` must return `invalid_edit` (reporting component usage count unless `force: true`) without deleting any page (pinned in Task 3).
- **`write_file` on a new `src/pages/<route>.tsx` via MCP** must validate TSX first, create the page, switch the editor via `open_page` + `waitForEditorReady`, and invoke `set_code` cleanly so the newly created page receives its elements over the single-writer realtime socket (pinned in Tasks 3 and 4).

---

### Task 1: Pure Virtual File System (`virtualFs.ts`) & Theme AST Codec (`themeFile.ts`)

**Files:**
- Create: `apps/editor/src/features/editor/lib/workspace/virtualFs.ts`
- Create: `apps/editor/src/features/editor/lib/workspace/themeFile.ts`
- Test: `tests/workspace-virtual-fs.test.ts`

**Interfaces:**
- Consumes: `toComponentPascalName` from `../code/catalog`; `literalValue`, `diagnosticAt`, `CodeDiagnostic` from `../code/astLiterals`; `validatePageSlugPattern` from `@webbuilder/site-runtime/routing`; `validateThemePatchObject` from `@/features/projects/lib/theme-tokens`
- Produces:
  - In `virtualFs.ts`:
    - `VirtualFileKind = "page" | "component" | "css" | "theme" | "interactions"`
    - `VirtualFileEntry = { readonly path: string; readonly kind: VirtualFileKind; readonly language: "typescript" | "css"; readonly readOnly: boolean; readonly pageId?: string; readonly pageType?: "sp" | "dp" | "cp"; readonly label: string }`
    - `WorkspacePageSummary = { readonly id: string; readonly name: string; readonly slug?: string | null; readonly type?: string | null; readonly deletedAt?: string | null }`
    - `ParsedNewFilePath` discriminated union (`page` | `component` | `ok: false`)
    - `VIRTUAL_CSS_PATH = "src/styles/globals.css"`
    - `VIRTUAL_THEME_PATH = "src/theme.ts"`
    - `VIRTUAL_INTERACTIONS_PATH = "src/interactions.ts"`
    - `normalizeVirtualPath(raw: string): string`
    - `buildVirtualFileTree(pages: readonly WorkspacePageSummary[], opts?: { readonly canEditElements?: boolean; readonly canEditProject?: boolean; readonly hasInteractions?: boolean }): readonly VirtualFileEntry[]`
    - `findVirtualFileByPath(files: readonly VirtualFileEntry[], rawPath: string): VirtualFileEntry | undefined`
    - `findVirtualFileByPageId(files: readonly VirtualFileEntry[], pageId: string | undefined): VirtualFileEntry | undefined`
    - `parseNewVirtualFilePath(rawPath: string): ParsedNewFilePath`
  - In `themeFile.ts`:
    - `generateThemeFile(styles: unknown): string`
    - `parseThemeFile(code: string): { readonly ok: true; readonly theme: Record<string, unknown> } | { readonly ok: false; readonly diagnostic: CodeDiagnostic }`

- [ ] **Step 1: Write the failing test in `tests/workspace-virtual-fs.test.ts`**

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  VIRTUAL_CSS_PATH,
  VIRTUAL_INTERACTIONS_PATH,
  VIRTUAL_THEME_PATH,
  buildVirtualFileTree,
  findVirtualFileByPageId,
  findVirtualFileByPath,
  parseNewVirtualFilePath,
} from "../apps/editor/src/features/editor/lib/workspace/virtualFs";
import {
  generateThemeFile,
  parseThemeFile,
} from "../apps/editor/src/features/editor/lib/workspace/themeFile";

test("buildVirtualFileTree maps sp, dp, catch-all, duplicate slugs, cp components, and styles deterministically", () => {
  const files = buildVirtualFileTree(
    [
      { id: "p_home", name: "Home", slug: "", type: "sp" },
      { id: "p_about_1", name: "About", slug: "about", type: "sp" },
      { id: "p_about_2", name: "About Copy", slug: "about", type: "sp" },
      { id: "p_blog", name: "Blog Post", slug: "blog/:slug", type: "dp" },
      { id: "p_docs", name: "Docs", slug: "docs/*path", type: "dp" },
      { id: "p_root_catch", name: "Fallback", slug: "*", type: "dp" },
      { id: "cp_card", name: "Feature Card", slug: "", type: "cp" },
      { id: "p_deleted", name: "Gone", slug: "gone", type: "sp", deletedAt: "2026-01-01" },
    ],
    { canEditElements: true, canEditProject: true, hasInteractions: true },
  );

  const paths = files.map((f) => f.path);
  assert.ok(paths.includes("src/pages/index.tsx"));
  assert.ok(paths.includes("src/pages/about.tsx"));
  assert.ok(paths.includes("src/pages/about-p_abou.tsx"));
  assert.ok(paths.includes("src/pages/blog/[slug].tsx"));
  assert.ok(paths.includes("src/pages/docs/[...path].tsx"));
  assert.ok(paths.includes("src/pages/[...slug].tsx"));
  assert.ok(paths.includes("src/components/FeatureCard.tsx"));
  assert.ok(paths.includes(VIRTUAL_CSS_PATH));
  assert.ok(paths.includes(VIRTUAL_THEME_PATH));
  assert.ok(paths.includes(VIRTUAL_INTERACTIONS_PATH));
  assert.equal(paths.some((p) => p.includes("gone")), false);
  assert.equal(findVirtualFileByPageId(files, "cp_card")?.path, "src/components/FeatureCard.tsx");
  assert.equal(findVirtualFileByPath(files, "src/pages/blog/[slug].tsx")?.pageId, "p_blog");
});

test("parseNewVirtualFilePath parses valid pages/components and rejects traversal, bad extensions, and reserved names", () => {
  assert.deepEqual(parseNewVirtualFilePath("src/pages/pricing.tsx"), {
    ok: true,
    kind: "page",
    pageType: "sp",
    slug: "pricing",
    name: "Pricing",
  });
  assert.deepEqual(parseNewVirtualFilePath("src/pages/blog/[slug].tsx"), {
    ok: true,
    kind: "page",
    pageType: "dp",
    slug: "blog/:slug",
    name: "Blog",
  });
  assert.deepEqual(parseNewVirtualFilePath("src/pages/docs/[...path].tsx"), {
    ok: true,
    kind: "page",
    pageType: "dp",
    slug: "docs/*path",
    name: "Docs",
  });
  assert.deepEqual(parseNewVirtualFilePath("src/components/PricingCard.tsx"), {
    ok: true,
    kind: "component",
    name: "PricingCard",
    pascalName: "PricingCard",
  });

  for (const bad of [
    "../secret.tsx",
    "src/pages/../../evil.tsx",
    "/src/pages/abs.tsx",
    "src/pages/bad\0.tsx",
    "src/pages/pricing.ts",
    "src/components/lowercase.tsx",
    "src/components/nested/Card.tsx",
    "src/components/React.tsx",
    "src/styles/globals.css",
    "src/theme.ts",
    "src/utils/helper.ts",
  ]) {
    const r = parseNewVirtualFilePath(bad);
    assert.equal(r.ok, false, `expected rejection for ${bad}`);
  }
});

test("themeFile generateThemeFile and parseThemeFile round-trip valid tokens and reject invalid ones", () => {
  const src = generateThemeFile({
    primary: "#2563eb",
    fontFamily: "Inter",
    borderRadius: 12,
    shadowStyle: "lg",
  });
  assert.match(src, /export const theme = \{/);
  const parsed = parseThemeFile(src);
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.diagnostic.message);
  if (parsed.ok) {
    assert.deepEqual(parsed.theme, {
      primary: "#2563eb",
      fontFamily: "Inter",
      borderRadius: 12,
      shadowStyle: "lg",
    });
  }

  const badToken = parseThemeFile(`export const theme = { borderRadius: 999 } as const;`);
  assert.equal(badToken.ok, false);

  const badExpr = parseThemeFile(`export const theme = { primary: getColor() } as const;`);
  assert.equal(badExpr.ok, false);

  const protoKey = parseThemeFile(`export const theme = { ["__proto__"]: "#fff" } as const;`);
  assert.equal(protoKey.ok, false);
});
```

- [ ] **Step 2: Run test to verify RED failure**

Run: `cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test tests/workspace-virtual-fs.test.ts`
Expected: FAIL (`ERR_MODULE_NOT_FOUND`).

- [ ] **Step 3: Implement `virtualFs.ts` and `themeFile.ts`**

Implement both modules with strict `unknown` narrowing, zero `any`, zero `as` casts, and explicit return types.

- [ ] **Step 4: Run tests, boundary checks, and typecheck**

Run: `cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test tests/workspace-virtual-fs.test.ts tests/architecture-boundaries.test.ts && bun run --cwd apps/editor typecheck`
Expected: PASS (0 errors outside pre-existing `src/features/images/`).

- [ ] **Step 5: Commit Task 1**

```bash
git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 add \
  apps/editor/src/features/editor/lib/workspace/virtualFs.ts \
  apps/editor/src/features/editor/lib/workspace/themeFile.ts \
  tests/workspace-virtual-fs.test.ts
git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 commit -m "feat(workspace): add pure virtual React file tree and theme AST codec" -- \
  apps/editor/src/features/editor/lib/workspace/virtualFs.ts \
  apps/editor/src/features/editor/lib/workspace/themeFile.ts \
  tests/workspace-virtual-fs.test.ts
```

---

### Task 2: Multi-File Monaco IDE (`useWorkspaceFiles.ts`, `FileExplorerSidebar.tsx`, `EditorCodePanel.tsx`, `monaco/types.ts`)

**Files:**
- Modify: `apps/editor/src/features/editor/lib/monaco/types.ts`
- Create: `apps/editor/src/features/editor/hooks/useWorkspaceFiles.ts`
- Create: `apps/editor/src/features/editor/components/editor/FileExplorerSidebar.tsx`
- Modify: `apps/editor/src/features/editor/components/editor/EditorCodePanel.tsx`
- Modify: `tests/editor-logic-monaco-lib.test.ts`

**Interfaces:**
- Consumes: `buildVirtualFileTree`, `findVirtualFileByPageId`, `findVirtualFileByPath`, `parseNewVirtualFilePath`, `VIRTUAL_CSS_PATH`, `VIRTUAL_THEME_PATH`, `VIRTUAL_INTERACTIONS_PATH`, `VirtualFileEntry` from `../lib/workspace/virtualFs`; `generateThemeFile`, `parseThemeFile` from `../lib/workspace/themeFile`; `useProject`, `useProjectPages`, `projectKeys` from `@/features/projects/hooks/useProjects`; `createPage`, `deleteProjectPage` from `@/features/projects/api/page.api`; `updateProject` from `@/features/projects/api/project.api`; `sanitizeProjectCss` from `@webbuilder/site-runtime/projects/project-css`; `usageCount` from `@webbuilder/site-runtime/projects/components`
- Produces:
  - `@/theme` module declaration in `UI_COMPONENT_STUBS` (`lib/monaco/types.ts`)
  - `useWorkspaceFiles(hasInteractions: boolean)` hook returning `{ files, activeFile, activeNonPageFile, cssValue, themeValue, themeDiagnostic, canCreatePages, canDeletePages, canEditProject, openFile, createFile, deleteFile, getComponentUsageCount, handleCssChange, handleThemeChange }`
  - `FileExplorerSidebar` component

- [ ] **Step 1: Add failing test in `tests/editor-logic-monaco-lib.test.ts` for `@/theme` stub**

Append test asserting `loadMonacoTypes` registers `declare module '@/theme'` in `UI_COMPONENT_STUBS`.

- [ ] **Step 2: Run test to verify RED failure**

Run: `cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test tests/editor-logic-monaco-lib.test.ts`
Expected: FAIL on `@/theme` assertion.

- [ ] **Step 3: Implement `monaco/types.ts`, `useWorkspaceFiles.ts`, `FileExplorerSidebar.tsx`, and `EditorCodePanel.tsx`**

1. Add `declare module '@/theme'` to `UI_COMPONENT_STUBS` in `apps/editor/src/features/editor/lib/monaco/types.ts`.
2. Create `apps/editor/src/features/editor/hooks/useWorkspaceFiles.ts`:
   - Builds `files = buildVirtualFileTree(pages, { canEditElements, canEditProject, hasInteractions })`.
   - Switching to a `page`/`component` file clears `activeNonPageFile` and navigates to `/editor/${projectId}?page=${entry.pageId}` so the Canvas stays in sync; switching to `globals.css`, `theme.ts`, or `interactions.ts` sets `activeNonPageFile` without leaving the active page.
   - `createFile(rawPath)`: validates via `parseNewVirtualFilePath`, creates `"sp"`/`"dp"` page via `createPage` or `"cp"` component via `createComponentMaster`, updates `projectKeys.pages(projectId)`, and navigates to the new page/component.
   - `deleteFile(path)`: enforces last-page guard, navigates to another route page if deleting the open page, calls `deleteProjectPage`, and updates `projectKeys.pages(projectId)`.
   - Debounced `handleCssChange` (500ms) and `handleThemeChange` (500ms, parsing via `parseThemeFile`, setting `themeDiagnostic` on error, or persisting via `updateProject` with Undo toast on success).
3. Create `apps/editor/src/features/editor/components/editor/FileExplorerSidebar.tsx`:
   - Collapsible sidebar (~200px) grouping `src/pages`, `src/components`, `src/styles`, inline `+` file input with `parseNewVirtualFilePath` error hint, and delete button with `AlertDialog` confirmation (showing component usage count when deleting a `"cp"` component).
4. Update `apps/editor/src/features/editor/components/editor/EditorCodePanel.tsx`:
   - Renders `FileExplorerSidebar` alongside the Monaco editor pane with a top file-path breadcrumb bar, preserving `"Port N component(s) (⌘S)"` (`onMouseDown={(e) => e.preventDefault()}`) when editing page TSX.
   - Mounts Monaco with `path={activeFile.path}` (`file:///src/pages/...`, `file:///src/components/...`, `file:///src/styles/globals.css`, `file:///src/theme.ts`, `file:///src/interactions.ts`) and renders `themeDiagnostic` markers on the `src/theme.ts` Monaco model.

- [ ] **Step 4: Run tests, boundary checks, and typecheck**

Run: `cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test tests/editor-logic-monaco-lib.test.ts tests/architecture-boundaries.test.ts tests/workspace-virtual-fs.test.ts && bun run --cwd apps/editor typecheck`
Expected: PASS (0 errors outside pre-existing `src/features/images/`).

- [ ] **Step 5: Commit Task 2**

```bash
git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 add \
  apps/editor/src/features/editor/lib/monaco/types.ts \
  apps/editor/src/features/editor/hooks/useWorkspaceFiles.ts \
  apps/editor/src/features/editor/components/editor/FileExplorerSidebar.tsx \
  apps/editor/src/features/editor/components/editor/EditorCodePanel.tsx \
  tests/editor-logic-monaco-lib.test.ts
git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 commit -m "feat(editor): add multi-file virtual React explorer and globals.css/theme.ts editing" -- \
  apps/editor/src/features/editor/lib/monaco/types.ts \
  apps/editor/src/features/editor/hooks/useWorkspaceFiles.ts \
  apps/editor/src/features/editor/components/editor/FileExplorerSidebar.tsx \
  apps/editor/src/features/editor/components/editor/EditorCodePanel.tsx \
  tests/editor-logic-monaco-lib.test.ts
```

---

### Task 3: Agent Tab Virtual File Tools (`executor.ts` & `AgentHost.tsx`)

**Files:**
- Modify: `apps/editor/src/features/agent/executor.ts`
- Modify: `apps/editor/src/features/agent/AgentHost.tsx`
- Modify: `tests/agent-executor.test.ts`

**Interfaces:**
- Consumes: `buildVirtualFileTree`, `findVirtualFileByPath`, `parseNewVirtualFilePath`, `VIRTUAL_CSS_PATH`, `VIRTUAL_THEME_PATH`, `VIRTUAL_INTERACTIONS_PATH`, `WorkspacePageSummary` from `@/features/editor/lib/workspace/virtualFs`; `generateThemeFile`, `parseThemeFile` from `@/features/editor/lib/workspace/themeFile`
- Produces:
  - Extended `AgentHost` optional methods:
    - `getWorkspacePages?(): Promise<readonly WorkspacePageSummary[]>`
    - `getProjectStyles?(): Promise<{ readonly css: string; readonly theme: Record<string, unknown> }>`
    - `getInteractionsCode?(): Promise<string | null>`
    - `canDeletePages?(): boolean`
    - `deletePage?(pageId: string): Promise<void>`
  - `createExecutor` handles `list_files`, `read_file`, `write_file`, and `delete_file`.

- [ ] **Step 1: Write failing tests in `tests/agent-executor.test.ts`**

Add tests covering:
1. `list_files` returns virtual file entries for pages, `"cp"` components, `src/styles/globals.css`, and `src/theme.ts`.
2. `read_file` reads `src/styles/globals.css`, `src/theme.ts`, the open page, and returns `page_not_open` with `issues` / target `pageId` when reading a different page.
3. `write_file` updates `globals.css`, updates `theme.ts` (clearing removed keys with `null`), updates the open page via `set_code`, creates a new `src/components/BadgeCard.tsx` after validating TSX (and refuses without calling `createComponentFromTree` when TSX is invalid), and validates + creates a new `src/pages/pricing.tsx` returning `{ created: true, needsApply: true, pageId, path }`.
4. `delete_file` rejects `src/styles/globals.css`, rejects deleting the last route page, rejects deleting an in-use `"cp"` component when `force` is false (reporting usage count), and deletes it when `force: true`.

- [ ] **Step 2: Run test to verify RED failure**

Run: `cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test tests/agent-executor.test.ts`
Expected: FAIL (`unknown_tool`).

- [ ] **Step 3: Implement `list_files`, `read_file`, `write_file`, and `delete_file` in `executor.ts` and `AgentHost.tsx`**

- Implement `list_files`, `read_file`, `write_file`, `delete_file` in `executor.ts` (project-level tools that resolve virtual paths via `buildVirtualFileTree` and delegate to `set_code` / `setProjectStyle` / `createPage` / `createComponentFromTree` / `deletePage`). Note: when `read_file` or `write_file` targets an existing `page`/`component` whose `pageId !== host.getPageId()`, return `error("page_not_open", "Switch to the target page first.", [{ path: "pageId", message: entry.pageId }])` so Go MCP can open that page and retry cleanly!
- Wire `getWorkspacePages`, `getProjectStyles`, `getInteractionsCode`, `canDeletePages`, and `deletePage` in `AgentHost.tsx`.

- [ ] **Step 4: Run tests, boundary checks, and typecheck**

Run: `cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test tests/agent-executor.test.ts tests/workspace-virtual-fs.test.ts tests/architecture-boundaries.test.ts && bun run --cwd apps/editor typecheck`
Expected: PASS (0 errors outside pre-existing `src/features/images/`).

- [ ] **Step 5: Commit Task 3**

```bash
git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 add \
  apps/editor/src/features/agent/executor.ts \
  apps/editor/src/features/agent/AgentHost.tsx \
  tests/agent-executor.test.ts
git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 commit -m "feat(agent): implement list_files, read_file, write_file, and delete_file tab tools" -- \
  apps/editor/src/features/agent/executor.ts \
  apps/editor/src/features/agent/AgentHost.tsx \
  tests/agent-executor.test.ts
```

---

### Task 4: Go MCP Virtual File Tools (`tools_files.go`, `server.go`, `tools_files_test.go`)

**Files:**
- Create: `../webbuilder.mcp.go/internal/agent/tools_files.go`
- Create: `../webbuilder.mcp.go/internal/agent/tools_files_test.go`
- Modify: `../webbuilder.mcp.go/internal/agent/server.go`

**Interfaces:**
- Consumes: `Deps.authorize`, `Deps.invokeTabTool`, `Deps.callTab`, `Deps.waitForEditorReady`, `MaxCodeBytes`, `newInvalidEditError`, `untrusted` from `internal/agent`
- Produces:
  - `(d Deps) registerFileTools(srv *mcp.Server)` called from `NewServer(d Deps)` in `server.go`
  - MCP tools: `list_files`, `read_file`, `write_file`, `delete_file`

- [ ] **Step 1: Write failing Go tests in `../webbuilder.mcp.go/internal/agent/tools_files_test.go`**

Test:
1. `list_files` relays for viewer+ and rejects unauthorized users.
2. `read_file` rejects traversal paths (`../x`, `/abs`, empty, >255 chars), relays valid paths, and automatically calls `open_page` + retries `read_file` when the tab answers `page_not_open` with `issues[0]` naming `pageId`.
3. `write_file` enforces editor+ role, rejects oversized content (> `MaxCodeBytes`) and bad paths, auto-switches on `page_not_open`, and when creating a new page (`{ created: true, needsApply: true, pageId }`), calls `open_page` + waits until ready + invokes `set_code` with `content`!
4. `delete_file` enforces editor+ role, validates path, and forwards `force`.

- [ ] **Step 2: Run Go tests to verify RED failure**

Run: `cd /home/ghug/Code/Go/webbuilder/webbuilder.mcp.go && go test ./internal/agent/...`
Expected: FAIL (`list_files` / `read_file` / `write_file` / `delete_file` not registered).

- [ ] **Step 3: Implement `tools_files.go` and register in `server.go`**

- Implement strict `validateVirtualPath(raw string) (string, error)` rejecting empty, `> 255` bytes, null bytes, leading `/`, `..` segments, and anything outside `src/`.
- Register `list_files`, `read_file`, `write_file`, and `delete_file` in `registerFileTools(srv)` and call `d.registerFileTools(srv)` in `NewServer(d Deps)` (`server.go`).
- Update `instructions` in `server.go` briefly to mention `list_files`, `read_file`, `write_file`, and `delete_file` for React codebase workflows.

- [ ] **Step 4: Run Go vet & full Go test suite**

Run: `cd /home/ghug/Code/Go/webbuilder/webbuilder.mcp.go && go vet ./... && go test ./...`
Expected: PASS (5/5 packages, exit 0; never run `gofmt -w` on `internal/agent/verify_test.go`).

- [ ] **Step 5: Commit Task 4 in `webbuilder.mcp.go`**

```bash
git -C /home/ghug/Code/Go/webbuilder/webbuilder.mcp.go add \
  internal/agent/tools_files.go \
  internal/agent/tools_files_test.go \
  internal/agent/server.go
git -C /home/ghug/Code/Go/webbuilder/webbuilder.mcp.go commit -m "feat(mcp): add list_files, read_file, write_file, and delete_file virtual workspace tools" -- \
  internal/agent/tools_files.go \
  internal/agent/tools_files_test.go \
  internal/agent/server.go
```
