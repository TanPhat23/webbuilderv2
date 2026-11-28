# Live Code Components Runtime — Design Spec

**Date:** 2026-11-28
**Status:** Draft (Pending User Review)
**Roadmap Position:** Sub-project 3 of 3 (follows [React-to-Components AST Compiler](2026-11-27-react-to-components-compiler-design.md) and [Multi-File Virtual React Workspace](2026-11-28-virtual-react-workspace-design.md))

---

## 1. Goal & Scope

WebBuilder's Code View and Multi-File Virtual React Workspace already parse and round-trip real React hooks (`useState`, `useEffect`, `useRef`, `useMemo`, `useCallback`, `useReducer`), top-level helpers, and dynamic JSX bindings (`codeProps`, `codeText`, `codeVisible`) into `Preamble` and element `settings`. Today, however:

1. `Preamble` is persisted only in browser `localStorage` (`wb:code-preamble:${pageId}`), so it is lost across devices and absent on published sites.
2. `SitePageView` and `PreviewElementLoader` ignore `Preamble`, `codeProps`, `codeText`, and `codeVisible`, so React hooks and dynamic bindings never execute in Preview or on published sites.

This sub-project closes that gap end-to-end across `webbuilder.api.go`, `apps/editor`, and `packages/site-runtime`:

- **Persist `codePreamble`** in a dedicated `CodePreamble` (`jsonb`) column on `"Page"` in `webbuilder.api.go`, returned to both Editor and published sites.
- **Pre-transpile in the Editor** (`apps/editor`) using existing `@babel/parser`, `@babel/types`, and `@babel/generator` (zero new npm dependencies), emitting a single plain-JS factory string (`compiledJs`) alongside `{ imports, top, body }`.
- **Execute client-side in `packages/site-runtime`** with zero compiler dependencies (preserving Architecture Boundary Rule 8), SSR-safe static rendering first, allowlisted module resolution, live React hook execution via `CodeBindingsContext`, and `CodeRuntimeErrorBoundary` isolation.

### Non-Goals

- Server-side execution of user code during SSR (SSR always renders the static element tree; hooks hydrate on the client).
- Arbitrary npm package installation or network imports (only the built-in runtime allowlist is available).
- Replacing `PreviewElementLoader` with a full-page `esbuild` bundle (all visual styles, CMS bindings, auth visibility, and `InteractionHost` workflows continue to work alongside live code bindings).
- Executing hooks inside the Editor Canvas itself (Canvas stays deterministic for drag/drop editing; live execution runs in Preview and published `SitePageView`).

---

## 2. Backend Persistence & Shared Data Contract

### 2.1 Database Migration (`webbuilder.api.go`)

Add a goose SQL migration `migrations/20261128120000_page_code_preamble.sql`:

```sql
-- +goose Up
ALTER TABLE "Page"
  ADD COLUMN IF NOT EXISTS "CodePreamble" jsonb;

-- +goose Down
ALTER TABLE "Page"
  DROP COLUMN IF EXISTS "CodePreamble";
```

### 2.2 Go Model, DTO & Handler Validation (`webbuilder.api.go`)

- **`internal/models/page.model.go`**: Add `CodePreamble json.RawMessage` with tag `gorm:"column:CodePreamble;type:jsonb" json:"codePreamble,omitempty"`.
- **`internal/dto/page.dto.go`**: Add `CodePreamble json.RawMessage` (`json:"codePreamble,omitempty"`) to `CreatePageRequest` and `UpdatePageRequest`.
- **`internal/handlers/page.handler.go`**:
  - Add `"codePreamble": "CodePreamble"` to `pageAllowedCols`.
  - Validate `req.CodePreamble` on `Create` and `Update` via `validateCodePreamble(raw json.RawMessage) error`:
    - `len(raw) == 0` or trimmed `"null"` is valid (clears the column to SQL `NULL` on update).
    - Reject payloads exceeding `250_000` bytes (`400 Bad Request`).
    - Must unmarshal into a JSON object containing only allowed keys: `version` (number, optional), `imports` (string, `<= 50_000`), `top` (string, `<= 50_000`), `body` (string, `<= 50_000`), `compiledJs` (string, `<= 150_000`, optional).
    - Unknown keys or wrong value types return `400 Bad Request`.
- Public (`ListPublic`) and authenticated (`ListByProject`, `GetByID`) page endpoints return `codePreamble` automatically via `models.Page`.

### 2.3 Shared TypeScript Types (`packages/site-runtime` & `apps/editor`)

In `packages/site-runtime/src/types/site.ts`:

```ts
export interface PersistedCodePreamble {
  readonly version?: number;
  readonly imports: string;
  readonly top: string;
  readonly body: string;
  readonly compiledJs?: string;
}
```

- Add `readonly codePreamble?: PersistedCodePreamble | null;` to `SiteApiPage` (`packages/site-runtime/src/types/site.ts`).
- Add `CodePreamble?: PersistedCodePreamble | null;` / `codePreamble?: PersistedCodePreamble | null;` to `apps/editor`'s `Page`, `UpdatePageInput`, and `updatePageSchema` (`apps/editor/src/features/projects/api/page.api.ts`), ensuring clean camelCase serialization to `webbuilder.api.go`.

---

## 3. Editor Pre-Transpiler & Persistence Wiring (`apps/editor`)

### 3.1 Pre-Transpiler (`apps/editor/src/features/editor/lib/code/compileRuntime.ts`)

Pure TypeScript module using existing `@babel/parser`, `@babel/types`, and `@babel/generator` (no new dependencies):

```ts
export interface CompileRuntimeResult {
  readonly ok: true;
  readonly compiledJs: string;
} | {
  readonly ok: false;
  readonly error: string;
  readonly line?: number;
  readonly column?: number;
}

export function compilePageRuntime(
  preamble: Preamble,
  elements: readonly EditorElement[],
): CompileRuntimeResult;
```

Compilation pipeline:

1. **Empty fast-path:** Walk `elements` recursively to collect every element that has `settings.codeVisible`, `settings.codeText`, or `settings.codeProps`. If `isEmptyPreamble(preamble)` AND zero elements have code bindings, return `{ ok: true, compiledJs: "" }`.
2. **Import rewriting & allowlist enforcement:**
   - Parse `preamble.imports` with `@babel/parser` (`plugins: ["typescript", "jsx"]`, `sourceType: "module"`).
   - Skip `import type` declarations and type-only specifiers.
   - Reject any remaining `ImportDeclaration` whose `source.value` is not in the strict allowlist:
     - `"react"`
     - `"lucide-react"`
     - `"clsx"`
     - `"tailwind-merge"`
     - `"zod"`
     - `"sonner"`
     - `"lodash-es"`
     - `"@/theme"`
   - Rewrite each allowed import into `const` bindings backed by `__require("<specifier>")`:
     - Default import `import React from "react"` → `const React = __require("react").default ?? __require("react");`
     - Namespace import `import * as React from "react"` → `const React = __require("react");`
     - Named imports `import { useState, useEffect as eff } from "react"` → `const { useState, useEffect: eff } = __require("react");`
3. **TypeScript stripping:**
   - Parse `preamble.top` (module top-level statements) and `preamble.body` (statements inside a synthetic function wrapper) with `plugins: ["typescript", "jsx"]`.
   - Strip TS-only AST nodes and annotations cleanly:
     - Remove `TSTypeAliasDeclaration`, `TSInterfaceDeclaration`, `TSDeclareFunction`, `TSModuleDeclaration` (ambient).
     - Unwrap `TSAsExpression`, `TSSatisfiesExpression`, `TSNonNullExpression`, `TSTypeAssertion`, `TSInstantiationExpression`.
     - Strip `typeAnnotation` from identifiers/patterns/params, `returnType`, `typeParameters`, and `optional` flags on function params.
     - Reject any remaining `JSXElement`/`JSXFragment` inside `preamble.top` or `preamble.body` with a clear diagnostic (JSX belongs in the component return tree, not in helper strings; dynamic JSX is expressed via `codeVisible`/`codeText`/`codeProps`).
4. **Element binding emission:**
   - For each element with `codeVisible`, `codeText`, or `codeProps`:
     - Strip TS syntax from `codeVisible` expression → `visible: Boolean(<expr>)`.
     - Strip TS syntax from each `{ expr }` segment in `codeText` → `text: [<literal>, String(<expr> ?? ""), ...].join("")`.
     - Parse each `codeProps` entry (`attr={expr}`, `attr="literal"`, or bare boolean `attr`) and strip TS syntax from its expression → `props: { <attr>: <expr>, ... }`.
     - Wrap each element's binding evaluation in a safe `try { ... } catch { ... }` block so one bad expression does not break sibling element bindings.
5. **Factory assembly:**
   - Emit a single plain ES2020 function body:
     ```js
     "use strict";
     const cn = __cn;
     // <rewritten imports>
     // <stripped preamble.top>
     return function useCompiledPageBindings() {
       // <stripped preamble.body>
       const __bindings = Object.create(null);
       // per-element binding blocks populating __bindings[elementId]
       return __bindings;
     };
     ```
   - Enforce `compiledJs.length <= 150_000`; return `{ ok: false, error: "Compiled runtime exceeds 150 KB limit." }` if exceeded.

### 3.2 Editor Persistence Wiring

- **`useMonacoEditor.ts`**:
  - Accepts `initialPreamble?: PersistedCodePreamble | null` (sourced from the loaded page in React Query / editor state) and `onPersistPreamble?: (next: PersistedCodePreamble | null) => Promise<void> | void`.
  - Initializes `preamble` from `initialPreamble` if present, falling back to `readStoredPreamble(pageId)` only when `initialPreamble` is `undefined`.
  - When `parseCode` applies changes (debounced edit or `Cmd/Ctrl+S` commit):
    - Runs `compilePageRuntime(result.preamble, result.elements)`.
    - If compilation fails, surfaces the diagnostic in Monaco and does not overwrite the last valid `compiledJs`.
    - Saves `{ version: 1, ...result.preamble, compiledJs }` (or `null` when both preamble and bindings are empty) via `onPersistPreamble` (backed by `projectService.updatePage(projectId, pageId, { codePreamble })`) and updates `localStorage` as a synchronous cache.
- **`AgentHost.tsx`** (`set_code` / `write_file`):
  - Runs `compilePageRuntime` on the parsed preamble + elements and persists `codePreamble` via `projectService.updatePage` immediately so MCP edits are live in Preview and published sites without requiring a manual Editor save.

---

## 4. Client-Only Runtime & Element Binding (`packages/site-runtime`)

All runtime modules live in `packages/site-runtime/src/preview/` and import **zero** compiler/parser libraries (strictly honoring Architecture Boundary Rule 8).

### 4.1 Module Registry (`codeRuntimeModules.ts`)

Exports:
- `RUNTIME_ALLOWED_MODULES: readonly string[]` = `["react", "lucide-react", "clsx", "tailwind-merge", "zod", "sonner", "lodash-es", "@/theme"]`
- `createRuntimeRequire(themeTokens: Readonly<Record<string, unknown>>): (specifier: string) => Record<string, unknown>`
  - Returns the static module namespace object for allowlisted specifiers (with `default` attached for `react`, `clsx`, `lodash-es`, and `@/theme`).
  - Throws `new Error(\`Disallowed runtime module: "\${specifier}"\`)` for anything not in the allowlist.
- `runtimeCn(...inputs: unknown[]): string` using `twMerge(clsx(...))`.

### 4.2 Factory Loader (`codeRuntime.ts`)

Exports:
- `RuntimeElementBindings`:
  ```ts
  export interface RuntimeElementBindings {
    readonly visible?: boolean;
    readonly text?: string;
    readonly props?: Readonly<Record<string, unknown>>;
  }
  export type RuntimeBindingsMap = Readonly<Record<string, RuntimeElementBindings>>;
  export type CompiledBindingsHook = () => RuntimeBindingsMap;
  ```
- `loadCompiledBindingsHook(compiledJs: string, themeTokens: Readonly<Record<string, unknown>>): CompiledBindingsHook | null`:
  - Returns `null` if `typeof window === "undefined"` or `!compiledJs.trim()`.
  - Memoizes the compiled outer factory by `compiledJs` string (bounded LRU map of 32 entries) using `new Function("__require", "__cn", compiledJs)` and invokes it with `(createRuntimeRequire(themeTokens), runtimeCn)` to obtain `useCompiledPageBindings`.
  - Validates the return value is a function; throws a descriptive error otherwise (caught by `CodeRuntimeErrorBoundary`).

### 4.3 Context, Hydration Safety & Error Boundary (`CodeBindingsContext.tsx`)

- **`CodeBindingsProvider`**:
  - Props: `{ pageId: string; compiledJs?: string; theme?: unknown; isPreview: boolean; children: React.ReactNode }`.
  - Tracks `isClient` via `useEffect(() => { setIsClient(true); }, [])`.
  - When `!isClient` OR `!compiledJs?.trim()`: renders `children` directly with empty context `{}` — guaranteeing identical SSR and initial client HTML (zero hydration mismatch, zero server-side code execution).
  - When `isClient && compiledJs?.trim()`: mounts `<CodeRuntimeErrorBoundary key={`${pageId}:${compiledJs}`} isPreview={isPreview} fallback={children}>` wrapping `<CodeBindingsRunner>`, which invokes `useCompiledPageBindings()` and provides the resulting `RuntimeBindingsMap` via `CodeBindingsContext`.
- **`CodeRuntimeErrorBoundary`**:
  - Catches any compile/factory/hook/render error thrown by user code.
  - Falls back to rendering the static `children` (with empty bindings) so the page never white-screens.
  - When `isPreview` is `true`, renders a compact, dismissible bottom-right error banner showing the error message; on published sites (`isPreview === false`), logs to `console.error` and falls back silently.

### 4.4 `SitePageView.tsx` & `PreviewElementLoader.tsx` Integration

- **`SitePageView.tsx`**:
  - Extracts `themeTokens` from `project.styles` (safely narrowed via type guard, zero `as`).
  - Wraps `<PreviewElementLoader elements={elements} data={pageRootData} />` inside `<CodeBindingsProvider pageId={page.id} compiledJs={page.codePreamble?.compiledJs} theme={themeTokens} isPreview={mode.kind === "preview"}>`.
- **`PreviewElementLoader.tsx`**:
  - Reads `const binding = useElementCodeBindings(element.id);`.
  - If `binding?.visible === false`, returns `null`.
  - If `binding?.text !== undefined`, passes `{ ...element, content: binding.text }` as the rendered element.
  - If `binding?.props` is present, applies a safe prop merger (`mergeRuntimeElementProps(rootProps, binding.props)`):
    - `className`: merged with `rootProps.className` via `runtimeCn`.
    - `style`: shallow-merged plain object onto `rootProps.style`.
    - Event handlers: allowlisted React DOM event keys (`onClick`, `onDoubleClick`, `onChange`, `onInput`, `onSubmit`, `onFocus`, `onBlur`, `onKeyDown`, `onKeyUp`, `onMouseEnter`, `onMouseLeave`, `onPointerDown`, `onPointerUp`) when `typeof value === "function"`.
    - Interactive/DOM attributes: allowlisted keys (`disabled`, `value`, `defaultValue`, `checked`, `defaultChecked`, `placeholder`, `href`, `target`, `rel`, `src`, `alt`, `title`, `type`, `name`, `role`, `tabIndex`, `readOnly`, `required`, `min`, `max`, `step`, `rows`, `cols`) plus any `aria-*` or `data-*` string/number/boolean attributes.
    - Explicitly blocks `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `__proto__`, `constructor`, `prototype`, and `javascript:` URLs on `href`/`src`.

---

## 5. Error Handling & Security Invariants

1. **Strict TypeScript (`<RULE[user_global]>`):** Zero `any` anywhere; avoid `as` type assertions in production code under `apps/` and `packages/`; explicit return types on all exported functions, hooks, and components.
2. **No SSR execution:** `loadCompiledBindingsHook` and `CodeBindingsProvider` never execute `compiledJs` on the server.
3. **Allowlist defense-in-depth:** Enforced both at Editor compile time (`compilePageRuntime`) and at runtime (`createRuntimeRequire`).
4. **No DOM injection via `codeProps`:** `dangerouslySetInnerHTML` and `javascript:` URLs in `href`/`src` are stripped by `mergeRuntimeElementProps`.
5. **Graceful degradation:** Missing/invalid `compiledJs` or runtime hook exceptions fall back cleanly to the static visual tree via `CodeRuntimeErrorBoundary`.

---

## 6. Testing & Verification Plan

1. **Go API (`webbuilder.api.go`):**
   - `internal/handlers/page_handler_test.go`: Create & Update page with valid `codePreamble`, clear with `null`, reject oversized (`>250 KB`), unknown keys, and non-object JSON.
   - Run `go vet ./... && go test ./...`.
2. **Editor Compiler (`webbuilderv2/tests/code-runtime-compiler.test.ts`):**
   - Empty preamble + no bindings → `compiledJs: ""`.
   - Strips TS annotations, interfaces, `as`, `satisfies`, generics, `import type`.
   - Rewrites allowlisted imports (`react`, `lucide-react`, `clsx`, `tailwind-merge`, `zod`, `sonner`, `lodash-es`, `@/theme`) and rejects disallowed imports (`fs`, `axios`, `./evil`).
   - Compiles `useState` + `useEffect` + `codeVisible` + `codeText` + `codeProps` into an executable factory that returns expected bindings.
3. **Site Runtime (`webbuilderv2/tests/code-runtime-bindings.test.ts`):**
   - `createRuntimeRequire` resolves allowlisted modules and throws on disallowed modules.
   - `mergeRuntimeElementProps` merges `className`, `style`, handlers, `aria-*`/`data-*`, and blocks `dangerouslySetInnerHTML` & `javascript:` URLs.
   - SSR render (`renderToStaticMarkup`) ignores `compiledJs` and renders static element content cleanly.
   - Client hook execution: `useState` counter updates `codeText`, `codeVisible`, and `onClick` handler live; throwing hook is caught by `CodeRuntimeErrorBoundary` and falls back to static content.
4. **Workspace & Boundary Verification:**
   - `node --import tsx --test tests/code-runtime-compiler.test.ts tests/code-runtime-bindings.test.ts tests/architecture-boundaries.test.ts tests/code-*.test.ts tests/agent-executor.test.ts`
   - `bun run typecheck` (all workspaces: root, `packages/site-runtime`, `apps/editor`, `apps/sites`).
