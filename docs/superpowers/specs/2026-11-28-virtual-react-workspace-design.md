# Multi-File Virtual React Workspace (Sub-project 2) — Design

Date: 2026-11-28
Status: drafted from the design discussion, awaiting written-spec review
Repos: `webbuilderv2` (primary), `webbuilder.mcp.go` (virtual file MCP tools)
Part 2 of 3 in the Hybrid React Workspace roadmap (builds on `2026-11-27-react-to-components-compiler-design.md`):
1. **Sub-project 1 (complete):** React-to-Components AST Compiler (`lib/code/`).
2. **Sub-project 2 (this spec):** Multi-File Virtual React Workspace (`src/pages/*.tsx`, `src/components/*.tsx`, `src/styles/globals.css`, `src/theme.ts`) in Monaco and MCP.
3. **Sub-project 3 (next):** Live Code Components Runtime — persisting `Preamble` and executing real React hooks (`useState`, `useEffect`, etc.) in Preview and `SitePageView`.

---

## 1. Intent

**What the user wants.** Replace the single-file `Generated.tsx` view in `EditorCodePanel` (and UUID-based page switching for CLI agents) with a multi-file virtual React repository (`src/pages/*.tsx`, `src/components/*.tsx`, `src/styles/globals.css`, `src/theme.ts`) synchronized with the live visual Canvas and exposed over MCP.

**Success criteria.**
1. `EditorCodePanel` shows a collapsible file explorer grouping `src/pages/`, `src/components/`, and `src/styles/` (`globals.css`, `theme.ts`, plus read-only `interactions.ts` when active), with `+ New Page`, `+ New Component`, and `Delete` actions respecting project permissions.
2. Clicking a page or `"cp"` component file switches the active Canvas page so the split preview stays in sync; clicking `src/styles/globals.css` or `src/theme.ts` edits project-wide styles in-place on the current Canvas with debounced save, Monaco diagnostics, and Undo.
3. Creating a new file (`src/pages/pricing.tsx`, `src/pages/blog/[slug].tsx`, `src/components/PricingCard.tsx`) creates the corresponding `"sp"`/`"dp"` page or `"cp"` component master; deleting enforces last-page and component-usage safety guards.
4. MCP exposes `list_files`, `read_file`, `write_file`, and `delete_file` so CLI coding agents can browse, edit, create, and delete project files like a standard React codebase without juggling page UUIDs.
5. Zero `any`, zero unnecessary `as` in `apps/`, zero Rule 7 file-level cycles, and all frontend + Go MCP tests passing.

## 2. Out of Scope (Sub-project 2)

- Arbitrary user directories or non-React utility files outside `src/pages/*.tsx`, `src/components/*.tsx`, `src/styles/globals.css`, and `src/theme.ts`.
- Detached multi-page background editing where Monaco edits a different page than the active Canvas socket.
- Runtime execution of React hooks in `SitePageView` (Sub-project 3).

---

## 3. Virtual File System (`apps/editor/src/features/editor/lib/workspace/`)

### 3.1 `virtualFs.ts` (Pure, DOM-Free)

```ts
export type VirtualFileKind = "page" | "component" | "css" | "theme" | "interactions";

export interface VirtualFileEntry {
  readonly path: string;
  readonly kind: VirtualFileKind;
  readonly language: "typescript" | "css";
  readonly readOnly: boolean;
  readonly pageId?: string;
  readonly pageType?: "sp" | "dp" | "cp";
  readonly label: string;
}

export type ParsedNewFilePath =
  | { readonly ok: true; readonly kind: "page"; readonly pageType: "sp" | "dp"; readonly slug: string; readonly name: string }
  | { readonly ok: true; readonly kind: "component"; readonly name: string; readonly pascalName: string }
  | { readonly ok: false; readonly message: string };
```

**Deterministic path mapping (`buildVirtualFileTree`):**
- **Pages (`Type === "sp" | "dp"`, not deleted):**
  - Empty slug `""` → `src/pages/index.tsx`
  - Static slug `about` or `docs/intro` → `src/pages/about.tsx`, `src/pages/docs/intro.tsx`
  - Dynamic param segment `:slug` → `[slug]` (e.g. `blog/:slug` → `src/pages/blog/[slug].tsx`)
  - Trailing catch-all `*path` → `[...path]`, bare `*` → `[...slug]`
  - Duplicate path collisions (if two legacy pages share a slug) are deterministically disambiguated with `-${page.Id.slice(0, 6)}` before `.tsx`.
- **Components (`Type === "cp"`, not deleted):**
  - Uses `toComponentPascalName(page.Name, used)` from `lib/code/catalog.ts` → `src/components/<PascalName>.tsx`, matching Sub-project 1's `@/components/<PascalName>` imports 1:1.
- **Project Styling:**
  - `src/styles/globals.css` (`kind: "css"`, `language: "css"`, `readOnly: !canEditProject`)
  - `src/theme.ts` (`kind: "theme"`, `language: "typescript"`, `readOnly: !canEditProject`)
- **Interactions (when `hasInteractions` is true):**
  - `src/interactions.ts` (`kind: "interactions"`, `language: "typescript"`, `readOnly: true`)

**New path validation (`parseNewVirtualFilePath`):**
- Normalizes backslashes/trim; rejects empty paths, leading `/`, `..` traversal segments, non-`.tsx` extensions, or paths outside `src/pages/` and `src/components/`.
- `src/components/<Name>.tsx`: requires a single segment matching `/^[A-Z][A-Za-z0-9]*$/` (rejects nested component folders and reserved names like `React`, `Fragment`, `Generated`).
- `src/pages/<route>.tsx`: converts `[param]` → `:param`, `[...param]` → `*param`, `index` → `""`; sets `pageType = "dp"` if any `:param` or `*` segment is present, else `"sp"`; validates slug via `validatePageSlugPattern` from `@webbuilder/site-runtime/routing`; derives a readable page `name` (e.g. `pricing` → `"Pricing"`, `blog/[slug]` → `"Blog"`).

### 3.2 `themeFile.ts` (Pure AST Theme Codec)

- **`generateThemeFile(styles: unknown): string`** — Emits a clean, formatted TypeScript module:
  ```ts
  export const theme = {
    primary: "#2563eb",
    fontFamily: "Inter",
    borderRadius: 8,
  } as const;

  export type ProjectTheme = typeof theme;
  ```
- **`parseThemeFile(code: string): { readonly ok: true; readonly theme: Record<string, unknown> } | { readonly ok: false; readonly diagnostic: CodeDiagnostic }`** — Parses with `@babel/parser` (`typescript`), locates `export const theme = { ... }` (or `export default { ... }`), extracts literal values via `astLiterals.ts` (`literalValue`), and validates every key/value through `validateThemePatchObject` (`features/projects/lib/theme-tokens.ts`), mapping validation errors to exact line/column `CodeDiagnostic`s.

---

## 4. Multi-File Monaco IDE (`apps/editor/src/features/editor/`)

1. **Monaco Compiler Options (`lib/monaco/constants.ts` & `lib/monaco/types.ts`):**
   - Set `baseUrl: "file:///"` and `paths: { "@/*": ["src/*"] }` in `MONACO_COMPILER_OPTIONS`.
   - Register `declare module '@/theme'` in `UI_COMPONENT_STUBS` so pages/components can import `@/theme` without errors alongside `@/components/*` from `updateMonacoComponentTypes`.
2. **`useWorkspaceFiles.ts` hook:**
   - Reads project detail (`useProject`), project pages (`useProjectPages`), `useProjectComponents()`, `useEditorPermissions(projectId)`, and `activePageId`.
   - Exposes `files: readonly VirtualFileEntry[]`, `activeFilePath: string`, `openFile(path)`, `createFile(rawPath)`, `deleteFile(path, force?)`, plus debounced `saveGlobalsCss(css)` and `saveThemeFile(source)` (sanitizing CSS via `sanitizeProjectCss`, updating `projectKeys.detail(projectId)`, and showing an Undo toast that restores prior CSS/theme).
   - Tracks `activeNonPageFile: "css" | "theme" | "interactions" | null`: when `null`, Monaco displays the active page/component's virtual path (`file:///src/pages/...` or `file:///src/components/...`) via `useMonacoEditor`; when non-null, Monaco displays `globals.css`, `theme.ts`, or `interactions.ts` without navigating away from the active Canvas page.
3. **`FileExplorerSidebar.tsx` & `EditorCodePanel.tsx`:**
   - Collapsible left sidebar (~200px) with folders `src/pages`, `src/components`, `src/styles`, active file highlight, `+` inline creation input for new pages/components (with live validation feedback from `parseNewVirtualFilePath`), and delete icon with confirmation dialog (showing component usage count when deleting a `"cp"` component).
   - Top breadcrumb/tab strip showing the active virtual path (`src/pages/pricing.tsx`, `src/components/FeatureCard.tsx`, `src/styles/globals.css`, `src/theme.ts`), preserving the `"Port N component(s) (⌘S)"` button when editing page TSX.

---

## 5. MCP Virtual File Tools (`webbuilder.mcp.go` + `executor.ts` + `AgentHost.tsx`)

### 5.1 New Tools in `webbuilder.mcp.go/internal/agent/tools_files.go`

| Tool | Role | Inputs | Behavior |
| --- | --- | --- | --- |
| `list_files` | viewer+ | `projectId` | Relays `list_files` to the open editor tab (returning `{ files: [{ path, kind, pageId?, readOnly }] }`). |
| `read_file` | viewer+ | `projectId`, `path` | Validates `path` (no traversal, `<= 255` chars), relays `read_file` to the tab. If the target is a page/component not currently open, the tab switches to it (or MCP handles `page_not_open` with `open_page` + `waitForEditorReady`, matching `get_code`) and returns `{ path, content, language, readOnly }`. |
| `write_file` | editor+ | `projectId`, `path`, `content` | Validates `path` and `len(content) <= MaxCodeBytes` (200 KB), relays `write_file` to the tab. |
| `delete_file` | editor+ | `projectId`, `path`, `force?` | Validates `path`, relays `delete_file` to the tab. |

### 5.2 Tab Execution (`executor.ts` & `AgentHost.tsx`)

- **`list_files`**: Builds `VirtualFileEntry[]` using `buildVirtualFileTree` over `host.getWorkspacePages()` + `host.getComponents()`.
- **`read_file`**:
  - `src/styles/globals.css` → reads `project.header.cssStyles`.
  - `src/theme.ts` → runs `generateThemeFile(project.styles)`.
  - `src/interactions.ts` → returns generated interactions for the open page (or `not_found` if none).
  - `src/pages/*.tsx` / `src/components/*.tsx` → resolves `pageId` from `buildVirtualFileTree`; if `host.getPageId() !== targetPageId`, returns `page_not_open` with `targetPageId` (so MCP switches cleanly via `open_page` + `waitForEditorReady` and retries!) — otherwise returns `await host.generateCode()`.
- **`write_file`**:
  - `src/styles/globals.css` → validates `canEditProject()` and CSS size (`<= 100 KB`), calls `setProjectStyle({ css })`.
  - `src/theme.ts` → validates `canEditProject()`, parses via `parseThemeFile`, calls `setProjectStyle({ theme })` (removing cleared keys by sending `null` patches for keys previously set on `project.styles`).
  - Existing `src/pages/*.tsx` / `src/components/*.tsx` → if not the open page, returns `page_not_open` with `targetPageId` (MCP auto-switches and retries); otherwise delegates to `set_code` (`commit` mode + transactional `"cp"` extraction & rollback!).
  - New `src/pages/*.tsx` / `src/components/*.tsx` → validates `canCreatePages()`, parses path via `parseNewVirtualFilePath`:
    - **Component (`src/components/<Name>.tsx`)**: validates `parseCode(content, [], "$pending", { catalog, mode: "commit", isComponentPage: true, componentName: name })` *first*; if valid and single root, persists via `host.createComponentFromTree(name, parsed.elements[0])`! Zero orphan `"cp"` pages on invalid code.
    - **Page (`src/pages/<route>.tsx`)**: validates `parseCode(content, [], "$pending", { catalog, mode: "commit" })` *first* (including any local helper checks); if valid, creates the page (`createPage`) and returns `{ created: true, needsApply: true, pageId, path }`. Go MCP (`tools_files.go`) then calls `open_page` + `waitForEditorReady(pageId)` and invokes `set_code` with `content` on `newPageId` (keeping the editor tab's single-writer realtime socket invariant).
- **`delete_file`**:
  - Refuses `globals.css`, `theme.ts`, `interactions.ts` (`invalid_edit`).
  - Refuses deleting the last non-`"cp"` page in the project (`invalid_edit`).
  - For `"cp"` components: computes `usageCount(elements, pageId)`; if `usage > 0 && !force`, returns `invalid_edit` with the usage count; otherwise calls `host.deletePage(pageId)` (if deleting the currently open page, navigates to another route page first).

---

## 6. Error Handling & Safety

- Path traversal (`..`), absolute paths, null bytes, or paths outside `src/` are rejected in **both** Go MCP validation and TypeScript `parseNewVirtualFilePath`.
- `write_file` on a new page/component validates TSX AST *before* issuing any backend page creation call.
- Deleting an in-use `"cp"` component requires explicit `force: true` (MCP) or confirmation dialog (Editor UI).
- `src/styles/globals.css` continues to pass through `sanitizeProjectCss`, and `src/theme.ts` continues to pass through `validateThemePatchObject`.

---

## 7. Testing Plan

1. **`tests/workspace-virtual-fs.test.ts`** — `buildVirtualFileTree` (home, static, `[slug]`, `[...path]`, duplicate-slug disambiguation, `"cp"` PascalCase parity with `catalog.ts`), `parseNewVirtualFilePath` (valid pages/components + traversal/invalid-slug/reserved-name rejections), and `themeFile.ts` (`generateThemeFile` + `parseThemeFile` round-trip + invalid-token diagnostics).
2. **`tests/agent-executor.test.ts`** — `list_files`, `read_file` (`globals.css`, `theme.ts`, active page, non-open page returning `page_not_open`), `write_file` (CSS, theme, existing page/component, new component validation-before-create, new page validation-before-create), and `delete_file` (reserved file guard, last-page guard, `"cp"` usage guard, `force: true`).
3. **`webbuilder.mcp.go/internal/agent/tools_files_test.go`** — `list_files`, `read_file`, `write_file`, `delete_file` role checks (`viewer` vs `editor`), path-traversal & size-limit validation, and auto-switch retry on `page_not_open`.
4. **Full verification:** `tests/architecture-boundaries.test.ts`, `bun run --cwd apps/editor typecheck` (0 errors outside pre-existing `src/features/images/`), `oxlint`, and `go vet ./... && go test ./...`.
