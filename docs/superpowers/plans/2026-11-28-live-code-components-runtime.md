# Live Code Components Runtime Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to carry out this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Code written in the code view runs on Preview and on the live site. Hooks, visibility, text and event props come from the page's own code. The static page is always the fallback.

**Architecture:**
- **Compile.** The editor compiles a page's preamble (imports, top, body) and its `codeText`, `codeVisible` and `codeProps` bindings into one JS factory. That factory returns a `useCompiledPageBindings` hook.
- **Store.** The result is stored as `Page.CodePreamble` (jsonb) through the Go API.
- **Run.** `SitePageView` wraps the element tree in `CodeBindingsProvider`.
  - The provider loads the factory on the client through a dynamic import of `codeRuntime`, using `new Function` with an allowlisted `__require`.
  - A sibling runner component calls the hook and publishes the bindings through a store, so the tree never remounts.
  - `PreviewElementLoader` reads each element's binding and merges text, visibility and safe props.
- **Fail safe.** Errors fall back to the static page. Preview shows a banner. The live site only logs to the console.

**Tech Stack:**
- Frontend: TypeScript (strict), React 19, TanStack Start server functions, React Query, zod 4, @babel/standalone (already a dependency, editor only), node:test with tsx, oxlint.
- Backend: Go 1.27, Fiber v3, GORM and goose migrations.

**Spec:** `docs/superpowers/specs/2026-11-28-live-code-components-runtime-design.md`

**Dependencies:** none are added or changed. Every runtime module on the allowlist (react, lucide-react, clsx, tailwind-merge, zod, sonner, lodash-es) is already a dependency of `packages/site-runtime` or the apps that use it. If any task seems to need a new package, stop and ask.

## Spec discrepancies and rulings

The spec is approved. Where it was silent, ambiguous or wrong about the code as it stands, this plan rules as follows:

1. **Go test file.** The spec names a handler test file that does not exist. The handler tests go in the existing `internal/handlers/page.handler_test.go`. Validation goes in a new `internal/handlers/page_code_preamble.go` with its own `page_code_preamble_test.go`.
2. **Where the editor gets the preamble.** `useMonacoEditor` keeps its signature and resolves the preamble itself.
   - It uses the server copy from the pages query cache when the page has `CodePreamble`, including `null`, which means empty.
   - It falls back to the localStorage copy only when the server field is absent, which covers older API responses.
3. **Agent (CLI) persistence.**
   - It goes through `executor.applyCodeToOpenPage` and a new optional `AgentHost.persistCodeRuntime`.
   - The executor compiles. A compile failure does not fail the tool call. It is reported to the CLI as `runtimeWarning`.
4. **How saving works.** Saving goes through the existing `updateProjectPage` server function, which gains a validated `codePreamble` field. The client never calls the Go API directly.
5. **Implicit imports.** `React` and `cn` are bound implicitly unless the page declares them. Imports of modules not on the allowlist are rejected with their line.
6. **Compile failure in the editor.**
   - The visual apply still happens, and localStorage still updates.
   - A Monaco marker goes on line 1. Section line numbers do not map to editor lines.
   - Nothing is sent to the server, so the live site keeps the last good `compiledJs`.
7. **Types.** The editor keeps its mutable `Preamble`. The persisted shape is a separate readonly `PersistedCodePreamble` with `version` and an optional `compiledJs`.
8. **What `@/theme` exposes.** It exposes `{ theme, default }`, the flat primitive entries of `project.styles`. Nested values are dropped.
9. **JSX.** JSX in top, body or a bound value is rejected. The runtime does not render user JSX; elements stay builder elements.
10. **Babel stays out of the site bundle.** Babel exists only in the editor. The site runtime evaluates precompiled JS. `lucide-react` and the other heavy modules load only through a dynamic `import("./codeRuntime")`.
11. **Invalid type in the spec.** The spec's `interface … | …` union is not valid TypeScript. The compile result uses a type alias instead.
12. **Clearing and limits in Go.**
    - Sending `codePreamble: null` clears the column on both create and update.
    - Go requires `imports`, `top` and `body`.
    - Go enforces the same limits as the client: each part at most 50,000 characters, `compiledJs` at most 150,000 characters, and the whole value at most 250,000 bytes.
    - Character limits count UTF-16 code units, so Go and JS agree.
13. **No remount.** A sibling runner component calls the hook, so a code change or a hook error never remounts the element tree.
14. **Bound text is HTML-escaped.** Views that render content as HTML get the bound text escaped first.
15. **Duplicated elements.** An element duplicated after the last apply has a new id, so it has no binding until the next code apply. This is accepted for now.
16. **Theme in the cache key.** The LRU of loaded factories is keyed by code plus theme.
17. **The contract file imports nothing.** `codeRuntimeContract.ts` has no imports, so both the editor and the Go-shaped validation can use it without dragging in modules.
18. **No package export needed.** `SitePageView` imports `CodeBindingsContext` by a relative path, and the editor never imports it. So `packages/site-runtime/package.json` does not change. The spec suggested an exports entry, which turned out unnecessary.
19. **No sandbox.** User code runs with page privileges, as the spec accepts. Only the owner's own code runs on their own site.
20. **How the code field is typed.**
    - `SiteApiPage.codePreamble` and the editor's `ApiPage.codePreamble` are `unknown`, and readers go through `readPersistedCodePreamble`. Typing the site field as `PersistedCodePreamble` breaks existing test fixtures that pass `ApiPage` where a `SiteApiPage` is expected.
    - `mapApiPageToPage` leaves `CodePreamble` out when the API sends no field, so existing deepEqual tests stay green.
21. **Babel loads lazily in the editor.** `compileRuntime` is imported dynamically in `useMonacoEditor`, so Babel stays out of the editor's main chunk. `executor.ts` already imports `parseCode` statically, so a static import is fine there.
22. **Saves run in order.** Saves are serialized per page, so a slow earlier save cannot overwrite a later one. The pages cache updates optimistically, and a failed save invalidates it.

## Global Constraints

- **Do not touch two files.** The working tree has unrelated uncommitted edits to `apps/editor/src/app/__root.tsx` and `apps/sites/src/app/__root.tsx`. They are not ours. Never stage them, and no task may touch them. Stage files by name only. Never use `git add -A` or `git add .`.
- **Run tests serially.** Run TS tests one command at a time with `node --import tsx --test --test-concurrency=1 <files>`. Never run test commands in parallel.
- **TypeScript rules.** Strict mode. No `any`. No `as` casts in production code under `apps/` or `packages/`. Explicit return types on exports.
- **Package boundaries.** `packages/site-runtime` must not import `@babel`, `@clerk`, `zustand`, `@/` or editor code. `features/projects` must not import `features/editor`. `tests/architecture-boundaries.test.ts` enforces both.
- **Go checks.** Run `go vet ./... && go test ./...` in `/home/ghug/Code/Go/webbuilder/webbuilder.api.go`. That directory is not a git repository, so Go changes are not committed from here.
- **TS gates after each task:**
  - `bunx tsc --noEmit -p .` at the repo root. It already reports errors in `tests/code-editing.test.ts`, `tests/element-label.test.ts` and `tests/select-layer-menu.test.ts`. Those are not ours. No new errors are allowed.
  - `bun run typecheck` in `packages/site-runtime`, `apps/editor` and `apps/sites`.
  - `bunx oxlint <changed files>`, with no new warnings.
- **Green at every step.** Each task leaves typecheck and tests green.
- **Do not push.**

## Review Focus

The five ways this change can fail, and the test that catches each one:

1. **Script injection through bindings.**
   - Risk: `javascript:` URLs, `dangerouslySetInnerHTML`, or unescaped text in HTML-rendering views.
   - Test: `tests/code-runtime-bindings.test.ts` (Task 4), "mergeRuntimeElementProps keeps safe props and drops the rest" and "bound text is escaped for views that render content as HTML".
2. **User code running on the server, or reaching modules not on the allowlist.**
   - Tests: `tests/code-runtime-bindings.test.ts` (Task 4), "compiled code never runs on the server" and "createRuntimeRequire resolves every allowlisted module and nothing else". Also `tests/code-runtime-compiler.test.ts` (Task 3), "imports outside the allowlist are rejected with their line".
3. **A broken hook takes the page down instead of falling back to the static page.**
   - Test: `tests/code-runtime-client.test.ts` (Task 5), "a throwing hook falls back to the static page with a preview banner" and "on a live site a broken factory logs to the console and shows no banner".
4. **A stale or broken save overwrites good server code.**
   - Risk: out-of-order saves, or failed compiles reaching the server.
   - Tests: `tests/code-runtime-page-api.test.ts` (Task 7), "savePageCodePreamble … sends saves for a page in order" and "a failed save refetches the pages …". Also `tests/agent-executor.test.ts` (Task 8), whose code that cannot run is not saved.
5. **The API accepts malformed or oversized preambles, or cannot clear one.**
   - Tests: Go `TestValidateCodePreamble` and `TestPageCodePreamble` (Task 1). Also `tests/code-runtime-page-api.test.ts` (Task 2), "updateProjectPage rejects a malformed codePreamble before calling the API".

## File Structure

**Go API (`/home/ghug/Code/Go/webbuilder/webbuilder.api.go`):**
- `migrations/20261128120000_page_code_preamble.sql` (new): adds the `"Page"."CodePreamble"` jsonb column.
- `internal/models/page.model.go`: the `CodePreamble` field.
- `internal/dto/page.dto.go`: `CodePreamble` on the create and update requests.
- `internal/handlers/page_code_preamble.go` (new) and its `_test.go` (new): validation.
- `internal/handlers/page.handler.go` and `page.handler_test.go`: wiring and handler tests.

**Shared runtime (`packages/site-runtime/src`):**
- `preview/codeRuntimeContract.ts` (new): the allowlist, limits, version and `readPersistedCodePreamble`. It imports nothing.
- `types/site.ts`: `PersistedCodePreamble` and `SiteApiPage.codePreamble`.
- `preview/codeRuntimeModules.ts` (new): `createRuntimeRequire`, `runtimeCn` and `readThemeTokens`.
- `preview/codeRuntime.ts` (new): `loadCompiledBindingsHook` and the 32-entry LRU. Client only.
- `preview/runtimeElementProps.ts` (new): `mergeRuntimeElementProps` and `applyRuntimeText`.
- `preview/CodeBindingsContext.tsx` (new): the provider, the runner, the error boundary, the banner and `useElementCodeBindings`.
- `preview/PreviewElementLoader.tsx`: applies bindings.
- `preview/SitePageView.tsx`: mounts the provider.

**Editor (`apps/editor/src/features`):**
- `editor/lib/code/compileRuntime.ts` (new): the Babel compiler.
- `editor/lib/code/runtimePersistence.ts` (new): pure helpers.
- `editor/services/code-runtime.service.ts` (new): the ordered, optimistic save.
- `editor/hooks/useMonacoEditor.ts`: loads the preamble and persists it.
- `agent/executor.ts` and `agent/AgentHost.tsx`: persistence for the CLI.
- `pages/interfaces/page.interface.ts`, `projects/services/project.service.ts` and `projects/api/page.api.ts`: the field, the mapping and the validated update.

**Tests (`tests/`), all new except the last:**
- `code-runtime-page-api.test.ts`
- `code-runtime-compiler.test.ts`
- `code-runtime-bindings.test.ts`
- `code-runtime-client.test.ts`
- `code-runtime-persistence.test.ts`
- `agent-executor.test.ts` (extended)

## Task 1: Go API stores, validates and clears `Page.CodePreamble`

**Files:**
- Create: `/home/ghug/Code/Go/webbuilder/webbuilder.api.go/migrations/20261128120000_page_code_preamble.sql`
- Create: `/home/ghug/Code/Go/webbuilder/webbuilder.api.go/internal/handlers/page_code_preamble.go`
- Create: `/home/ghug/Code/Go/webbuilder/webbuilder.api.go/internal/handlers/page_code_preamble_test.go`
- Modify: `/home/ghug/Code/Go/webbuilder/webbuilder.api.go/internal/models/page.model.go`
- Modify: `/home/ghug/Code/Go/webbuilder/webbuilder.api.go/internal/dto/page.dto.go`
- Modify: `/home/ghug/Code/Go/webbuilder/webbuilder.api.go/internal/handlers/page.handler.go`
- Modify: `/home/ghug/Code/Go/webbuilder/webbuilder.api.go/internal/handlers/page.handler_test.go`

**Interfaces:**
- `func validateCodePreamble(raw json.RawMessage) error`: nil for an absent value or JSON `null`.
- `func isJSONNull(raw json.RawMessage) bool`
- `CreatePageRequest.CodePreamble` and `UpdatePageRequest.CodePreamble` are `json.RawMessage` with tag `json:"codePreamble,omitempty"`.
- `models.Page.CodePreamble` is `json.RawMessage`, stored in the jsonb column `CodePreamble`.
- On update, `null` sets the column to NULL.

- [ ] **Write the failing validator test.** Create `/home/ghug/Code/Go/webbuilder/webbuilder.api.go/internal/handlers/page_code_preamble_test.go`:

````go
package handlers

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestValidateCodePreamble(t *testing.T) {
	long := func(n int) string { return strings.Repeat("x", n) }
	for _, raw := range []string{
		``,
		`null`,
		` null `,
		`{"imports":"","top":"","body":""}`,
		`{"version":1,"imports":"import { useState } from \"react\";","top":"","body":"const [n] = useState(0);","compiledJs":"return function useCompiledPageBindings() { return {}; };"}`,
		`{"imports":"` + long(50_000) + `","top":"","body":"","compiledJs":"` + long(150_000) + `"}`,
		`{"imports":"` + strings.Repeat("é", 50_000) + `","top":"","body":""}`,
	} {
		if err := validateCodePreamble(json.RawMessage(raw)); err != nil {
			t.Errorf("validateCodePreamble(%.60q) = %v, want nil", raw, err)
		}
	}
	for _, tc := range []struct{ name, raw, want string }{
		{"array", `[]`, "must be a JSON object"},
		{"string", `"code"`, "must be a JSON object"},
		{"number", `1`, "must be a JSON object"},
		{"unknown key", `{"imports":"","top":"","body":"","script":"x"}`, `unknown key "script"`},
		{"missing body", `{"imports":"","top":""}`, "codePreamble.body is required"},
		{"imports not a string", `{"imports":1,"top":"","body":""}`, "codePreamble.imports must be a string"},
		{"top null", `{"imports":"","top":null,"body":""}`, "codePreamble.top must be a string"},
		{"version not a number", `{"version":"1","imports":"","top":"","body":""}`, "codePreamble.version must be a number"},
		{"compiledJs not a string", `{"imports":"","top":"","body":"","compiledJs":{}}`, "codePreamble.compiledJs must be a string"},
		{"part too long", `{"imports":"","top":"` + long(50_001) + `","body":""}`, "codePreamble.top must be 50000 characters or fewer"},
		{"astral part too long", `{"imports":"","top":"","body":"` + strings.Repeat("😀", 25_001) + `"}`, "codePreamble.body must be 50000 characters or fewer"},
		{"compiledJs too long", `{"imports":"","top":"","body":"","compiledJs":"` + long(150_001) + `"}`, "codePreamble.compiledJs must be 150000 characters or fewer"},
		{"payload too large", `{"imports":"","top":"","body":"","compiledJs":"` + long(250_000) + `"}`, "codePreamble must be 250000 bytes or fewer"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			err := validateCodePreamble(json.RawMessage(tc.raw))
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("validateCodePreamble = %v, want error containing %q", err, tc.want)
			}
		})
	}
}
````

- [ ] **Run it and confirm it fails** (undefined: validateCodePreamble):

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilder.api.go && go test ./internal/handlers -run TestValidateCodePreamble
````

- [ ] **Implement the validator.** Create `/home/ghug/Code/Go/webbuilder/webbuilder.api.go/internal/handlers/page_code_preamble.go`:

````go
package handlers

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"unicode/utf16"
)

const (
	maxCodePreambleBytes      = 250_000
	maxCodePreamblePartLength = 50_000
	maxCompiledJsLength       = 150_000
)

var codePreambleRequiredKeys = []string{"imports", "top", "body"}

// isJSONNull reports whether raw is absent or the JSON literal null.
func isJSONNull(raw json.RawMessage) bool {
	trimmed := bytes.TrimSpace(raw)
	return len(trimmed) == 0 || bytes.Equal(trimmed, []byte("null"))
}

// validateCodePreamble checks a page's persisted code preamble. Empty or null
// is valid and clears the column; anything else must be an object with string
// imports, top and body, an optional numeric version and an optional string
// compiledJs. String limits count UTF-16 code units, matching the editor.
func validateCodePreamble(raw json.RawMessage) error {
	if isJSONNull(raw) {
		return nil
	}
	if len(raw) > maxCodePreambleBytes {
		return fmt.Errorf("codePreamble must be %d bytes or fewer", maxCodePreambleBytes)
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil || fields == nil {
		return errors.New("codePreamble must be a JSON object")
	}
	for key, value := range fields {
		switch key {
		case "version":
			var version float64
			if isJSONNull(value) || json.Unmarshal(value, &version) != nil {
				return errors.New("codePreamble.version must be a number")
			}
		case "imports", "top", "body":
			if err := checkCodePreambleString(key, value, maxCodePreamblePartLength); err != nil {
				return err
			}
		case "compiledJs":
			if err := checkCodePreambleString(key, value, maxCompiledJsLength); err != nil {
				return err
			}
		default:
			return fmt.Errorf("codePreamble has unknown key %q", key)
		}
	}
	for _, key := range codePreambleRequiredKeys {
		if _, ok := fields[key]; !ok {
			return fmt.Errorf("codePreamble.%s is required", key)
		}
	}
	return nil
}

func checkCodePreambleString(key string, value json.RawMessage, limit int) error {
	var text string
	if isJSONNull(value) || json.Unmarshal(value, &text) != nil {
		return fmt.Errorf("codePreamble.%s must be a string", key)
	}
	if len(utf16.Encode([]rune(text))) > limit {
		return fmt.Errorf("codePreamble.%s must be %d characters or fewer", key, limit)
	}
	return nil
}
````

- [ ] **Run it and confirm it passes:**

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilder.api.go && go test ./internal/handlers -run TestValidateCodePreamble
````

- [ ] **Write the failing handler tests.** Apply this diff to `page.handler_test.go`. It adds the `"strings"` import and `TestPageCodePreamble`. Apply it with `patch -p1` from `/home/ghug/Code/Go/webbuilder/webbuilder.api.go`, or by hand:

````diff
--- a/internal/handlers/page.handler_test.go
+++ b/internal/handlers/page.handler_test.go
@@ -5,6 +5,7 @@
 	"encoding/json"
 	"fmt"
 	"reflect"
+	"strings"
 	"testing"
 
 	"github.com/gofiber/fiber/v3"
@@ -327,3 +328,56 @@
 		t.Fatal("update was not applied before the re-read failed")
 	}
 }
+
+func TestPageCodePreamble(t *testing.T) {
+	const preamble = `{"version":1,"imports":"","top":"","body":"const n = 1;","compiledJs":"return function useCompiledPageBindings() { return {}; };"}`
+	t.Run("create stores a valid preamble", func(t *testing.T) {
+		svc := &pageHandlerStub{}
+		kitExpect(t, kitSend(t, pageHandlerApp("u1", svc), "POST", "/projects/p1/pages", `{"name":"About","type":"page","codePreamble":`+preamble+`}`), 201)
+		if got := string(svc.created.CodePreamble); got != preamble {
+			t.Fatalf("CodePreamble = %s, want %s", got, preamble)
+		}
+	})
+	t.Run("create with null stores nothing", func(t *testing.T) {
+		svc := &pageHandlerStub{}
+		kitExpect(t, kitSend(t, pageHandlerApp("u1", svc), "POST", "/projects/p1/pages", `{"name":"About","type":"page","codePreamble":null}`), 201)
+		if svc.created.CodePreamble != nil {
+			t.Fatalf("CodePreamble = %s, want nil", svc.created.CodePreamble)
+		}
+	})
+	t.Run("update stores a valid preamble", func(t *testing.T) {
+		svc := &pageHandlerStub{}
+		kitExpect(t, kitSend(t, pageHandlerApp("u1", svc), "PATCH", "/projects/p1/pages/pg1", `{"codePreamble":`+preamble+`}`), 200)
+		want := map[string]any{"CodePreamble": json.RawMessage(preamble)}
+		if !reflect.DeepEqual(svc.updates, want) {
+			t.Fatalf("updates = %#v, want %#v", svc.updates, want)
+		}
+	})
+	t.Run("update with null clears the column", func(t *testing.T) {
+		svc := &pageHandlerStub{}
+		kitExpect(t, kitSend(t, pageHandlerApp("u1", svc), "PATCH", "/projects/p1/pages/pg1", `{"codePreamble":null}`), 200)
+		value, ok := svc.updates["CodePreamble"]
+		if !ok || value != nil || len(svc.updates) != 1 {
+			t.Fatalf("updates = %#v, want CodePreamble: nil", svc.updates)
+		}
+	})
+	for _, body := range []string{
+		`{"codePreamble":[]}`,
+		`{"codePreamble":"code"}`,
+		`{"codePreamble":{"imports":"","top":"","body":"","extra":1}}`,
+		`{"codePreamble":{"imports":"","top":"","body":"","compiledJs":"` + strings.Repeat("x", 250_000) + `"}}`,
+	} {
+		t.Run("rejects "+body[:min(len(body), 60)], func(t *testing.T) {
+			created := &pageHandlerStub{}
+			kitExpect(t, kitSend(t, pageHandlerApp("u1", created), "POST", "/projects/p1/pages", `{"name":"a","type":"page",`+body[1:]), 400, "codePreamble")
+			if created.created != nil {
+				t.Fatal("page was created")
+			}
+			updated := &pageHandlerStub{}
+			kitExpect(t, kitSend(t, pageHandlerApp("u1", updated), "PATCH", "/projects/p1/pages/pg1", body), 400, "codePreamble")
+			if updated.updates != nil {
+				t.Fatalf("service updated %v", updated.updates)
+			}
+		})
+	}
+}
````

- [ ] **Run them and confirm they fail.** The build fails because `CodePreamble` is not a field:

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilder.api.go && go test ./internal/handlers -run TestPageCodePreamble
````

- [ ] **Add the migration.** Create `/home/ghug/Code/Go/webbuilder/webbuilder.api.go/migrations/20261128120000_page_code_preamble.sql`:

````sql
-- +goose Up
ALTER TABLE public."Page"
  ADD COLUMN IF NOT EXISTS "CodePreamble" jsonb;

-- +goose Down
ALTER TABLE public."Page"
  DROP COLUMN IF EXISTS "CodePreamble";
````

- [ ] **Add the model field.**

````diff
--- a/internal/models/page.model.go
+++ b/internal/models/page.model.go
@@ -31,6 +31,7 @@
 	RequireAuth   bool            `gorm:"column:RequireAuth;not null;default:false" json:"requireAuth"`
 	Logic         json.RawMessage `gorm:"column:Logic;type:jsonb" json:"logic,omitempty"`
 	Styles        json.RawMessage `gorm:"column:Styles;type:jsonb" json:"styles,omitempty"`
+	CodePreamble  json.RawMessage `gorm:"column:CodePreamble;type:jsonb" json:"codePreamble,omitempty"`
 	AuditFields
 
 	// Owned by realtime: incremented on every committed logic update.
````

- [ ] **Add the DTO fields.**

````diff
--- a/internal/dto/page.dto.go
+++ b/internal/dto/page.dto.go
@@ -11,6 +11,7 @@
 	Type          string          `json:"type"          validate:"required,min=1,max=100"`
 	ContentTypeId *string         `json:"contentTypeId" validate:"omitempty,max=255"`
 	RequireAuth   *bool           `json:"requireAuth"`
+	CodePreamble  json.RawMessage `json:"codePreamble,omitempty"`
 }
 
 type UpdatePageRequest struct {
@@ -20,4 +21,5 @@
 	Type          *string         `json:"type"          validate:"omitempty,min=1,max=100"`
 	ContentTypeId *string         `json:"contentTypeId" validate:"omitempty,max=255"`
 	RequireAuth   *bool           `json:"requireAuth"`
+	CodePreamble  json.RawMessage `json:"codePreamble,omitempty"`
 }
````

- [ ] **Wire up the handler.**
  - Add `codePreamble` to the allowed columns.
  - Validate after Bind in both Create and Update.
  - On update, `null` clears the column.

````diff
--- a/internal/handlers/page.handler.go
+++ b/internal/handlers/page.handler.go
@@ -1,6 +1,7 @@
 package handlers
 
 import (
+	"encoding/json"
 	"errors"
 	"my-go-app/internal/authz"
 	"my-go-app/internal/dto"
@@ -21,6 +22,7 @@
 	"styles":        "Styles",
 	"contentTypeId": "ContentTypeId",
 	"requireAuth":   "RequireAuth",
+	"codePreamble":  "CodePreamble",
 }
 
 type PageHandler struct {
@@ -98,6 +100,13 @@
 	if err := c.Bind().Body(req); err != nil {
 		return err
 	}
+	if err := validateCodePreamble(req.CodePreamble); err != nil {
+		return utils.SendError(c, fiber.StatusBadRequest, err.Error(), err, userID)
+	}
+	var codePreamble json.RawMessage
+	if !isJSONNull(req.CodePreamble) {
+		codePreamble = req.CodePreamble
+	}
 
 	now := time.Now()
 	pageID := req.Id
@@ -132,6 +141,7 @@
 		ContentTypeId: contentTypeID,
 		RequireAuth:   requireAuth,
 		Styles:        req.Styles,
+		CodePreamble:  codePreamble,
 		ProjectId:     projectID,
 		AuditFields: models.AuditFields{
 			CreatedAt: now,
@@ -170,6 +180,9 @@
 	if err := c.Bind().Body(req); err != nil {
 		return err
 	}
+	if err := validateCodePreamble(req.CodePreamble); err != nil {
+		return utils.SendError(c, fiber.StatusBadRequest, err.Error(), err, userID)
+	}
 
 	rawBody := map[string]any{}
 	utils.SetIfNotNil(rawBody, "name", req.Name)
@@ -196,6 +209,13 @@
 		rawBody["styles"] = req.Styles
 	}
 	utils.SetIfNotNil(rawBody, "requireAuth", req.RequireAuth)
+	if len(req.CodePreamble) > 0 {
+		if isJSONNull(req.CodePreamble) {
+			rawBody["codePreamble"] = nil
+		} else {
+			rawBody["codePreamble"] = req.CodePreamble
+		}
+	}
 
 	updates, err := utils.BuildColumnUpdates(rawBody, pageAllowedCols)
 	if err != nil {
````

- [ ] **Run the Go checks and confirm they pass:**

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilder.api.go && go vet ./... && go test ./...
````

- [ ] **Commit.** Nothing to commit here, because `/home/ghug/Code/Go/webbuilder/webbuilder.api.go` is not a git repository. Record the changed files in the task report instead. If the API has its own repository elsewhere, commit these seven files there with the message `feat(api): store page code preamble`.

## Task 2: Shared contract, page types, and the validated `codePreamble` update

**Files:**
- Create: `packages/site-runtime/src/preview/codeRuntimeContract.ts`
- Modify: `packages/site-runtime/src/types/site.ts`
- Modify: `apps/editor/src/features/pages/interfaces/page.interface.ts`
- Modify: `apps/editor/src/features/projects/services/project.service.ts`
- Modify: `apps/editor/src/features/projects/api/page.api.ts`
- Test: `tests/code-runtime-page-api.test.ts`

**Interfaces:**
- `RUNTIME_ALLOWED_MODULES`, `RuntimeModuleSpecifier`, `isRuntimeModuleSpecifier(s: string): s is RuntimeModuleSpecifier`
- `CODE_PREAMBLE_VERSION = 1`, `MAX_CODE_PREAMBLE_PART_LENGTH = 50_000`, `MAX_COMPILED_JS_LENGTH = 150_000`
- `readPersistedCodePreamble(value: unknown): PersistedCodePreamble | null`
- `interface PersistedCodePreamble { readonly version?: number; readonly imports: string; readonly top: string; readonly body: string; readonly compiledJs?: string }`
- `SiteApiPage.codePreamble?: unknown`
- `Page.CodePreamble?: PersistedCodePreamble | null`
- `updateProjectPage` accepts `codePreamble?: PersistedCodePreamble | null`.

- [ ] **Write the failing test.** Create `tests/code-runtime-page-api.test.ts`:

````ts
import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { redirectModules } from "./support/test-stub-modules";

redirectModules({
  "@tanstack/react-start": "./test-start-stub.ts",
  "@clerk/tanstack-react-start/server": "./test-clerk-server-stub.ts",
});

const { serverAuth } = await import("./support/test-clerk-server-stub");
const { mapApiPageToPage } = await import("../apps/editor/src/features/projects/services/project.service");
const { updateProjectPage } = await import("../apps/editor/src/features/projects/api/page.api");

const API_PAGE = {
  id: "pg1",
  projectId: "p1",
  name: "Home",
  type: "sp",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
} as const;

const PREAMBLE = {
  version: 1,
  imports: 'import { useState } from "react";',
  top: "",
  body: "const [n, setN] = useState(0);",
  compiledJs: "return function useCompiledPageBindings() { return {}; };",
};

const realFetch = globalThis.fetch;
let bodies: unknown[] = [];

beforeEach(() => {
  bodies = [];
  serverAuth.userId = "user-1";
  serverAuth.token = "tok-1";
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    bodies.push(typeof init?.body === "string" ? JSON.parse(init.body) : undefined);
    return Response.json({ ...API_PAGE, codePreamble: PREAMBLE });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

test("mapApiPageToPage reads codePreamble and leaves it out when the API sends none", () => {
  assert.deepEqual(mapApiPageToPage({ ...API_PAGE, codePreamble: PREAMBLE }).CodePreamble, PREAMBLE);
  assert.equal(mapApiPageToPage({ ...API_PAGE, codePreamble: null }).CodePreamble, null);
  assert.equal(mapApiPageToPage({ ...API_PAGE, codePreamble: { imports: 1 } }).CodePreamble, null);
  assert.equal("CodePreamble" in mapApiPageToPage(API_PAGE), false);
});

test("updateProjectPage sends codePreamble, including null to clear it", async () => {
  const page = await updateProjectPage({ data: { projectId: "p1", pageId: "pg1", codePreamble: PREAMBLE } });
  assert.deepEqual(page.CodePreamble, PREAMBLE);
  await updateProjectPage({ data: { projectId: "p1", pageId: "pg1", codePreamble: null } });
  await updateProjectPage({ data: { projectId: "p1", pageId: "pg1", name: "Home" } });
  assert.deepEqual(bodies, [{ codePreamble: PREAMBLE }, { codePreamble: null }, { name: "Home" }]);
});

test("updateProjectPage rejects a malformed codePreamble before calling the API", async () => {
  const bad: unknown[] = [
    { ...PREAMBLE, script: "x" },
    { ...PREAMBLE, body: 1 },
    { imports: "", top: "" },
    { ...PREAMBLE, top: "x".repeat(50_001) },
    { ...PREAMBLE, compiledJs: "x".repeat(150_001) },
  ];
  for (const codePreamble of bad) {
    await assert.rejects(
      updateProjectPage({ data: { projectId: "p1", pageId: "pg1", codePreamble } as never }),
      (error: unknown) => error instanceof Error,
      JSON.stringify(codePreamble).slice(0, 60),
    );
  }
  assert.deepEqual(bodies, []);
});

````

- [ ] **Run it and confirm it fails.** The CodePreamble assertions fail, and the server function strips the unknown key:

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/code-runtime-page-api.test.ts
````

- [ ] **Add the contract.** Create `packages/site-runtime/src/preview/codeRuntimeContract.ts`:

````ts
import type { PersistedCodePreamble } from "../types/site";

/** Modules user code may import at runtime. The editor compiler and the runtime require both enforce it. */
export const RUNTIME_ALLOWED_MODULES = [
  "react",
  "lucide-react",
  "clsx",
  "tailwind-merge",
  "zod",
  "sonner",
  "lodash-es",
  "@/theme",
] as const;

export type RuntimeModuleSpecifier = (typeof RUNTIME_ALLOWED_MODULES)[number];

export const CODE_PREAMBLE_VERSION = 1;
export const MAX_CODE_PREAMBLE_PART_LENGTH = 50_000;
export const MAX_COMPILED_JS_LENGTH = 150_000;

export function isRuntimeModuleSpecifier(value: string): value is RuntimeModuleSpecifier {
  return RUNTIME_ALLOWED_MODULES.some((specifier) => specifier === value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPart(value: unknown): value is string {
  return typeof value === "string" && value.length <= MAX_CODE_PREAMBLE_PART_LENGTH;
}

/** A persisted preamble read from untrusted JSON (API response or storage), or null when it is not one. */
export function readPersistedCodePreamble(value: unknown): PersistedCodePreamble | null {
  if (!isRecord(value)) return null;
  const { version, imports, top, body, compiledJs } = value;
  if (!isPart(imports) || !isPart(top) || !isPart(body)) return null;
  if (version !== undefined && typeof version !== "number") return null;
  if (compiledJs !== undefined && (typeof compiledJs !== "string" || compiledJs.length > MAX_COMPILED_JS_LENGTH)) {
    return null;
  }
  return {
    ...(version !== undefined ? { version } : {}),
    imports,
    top,
    body,
    ...(compiledJs !== undefined ? { compiledJs } : {}),
  };
}
````

- [ ] **Add the shared types.** Edit `packages/site-runtime/src/types/site.ts` as in this diff. It applies with `git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 apply`, or you can make the same edits by hand:

````diff
diff --git a/packages/site-runtime/src/types/site.ts b/packages/site-runtime/src/types/site.ts
index 3f4e1a3..6fada36 100644
--- a/packages/site-runtime/src/types/site.ts
+++ b/packages/site-runtime/src/types/site.ts
@@ -1,5 +1,13 @@
 export type SitePageType = "sp" | "dp" | "cp" | "page" | string;
 
+export interface PersistedCodePreamble {
+  readonly version?: number;
+  readonly imports: string;
+  readonly top: string;
+  readonly body: string;
+  readonly compiledJs?: string;
+}
+
 /** Page as serialized by the Go API (camelCase). */
 export interface SiteApiPage {
   readonly id: string;
@@ -12,6 +20,8 @@ export interface SiteApiPage {
   readonly styles?: unknown;
   /** Interaction logic (variables and flows); absent until the page has some. */
   readonly logic?: unknown;
+  /** Code-view preamble and compiled bindings, raw from the API; read it with readPersistedCodePreamble. Absent when the page has none. */
+  readonly codePreamble?: unknown;
   readonly createdAt: string;
   readonly updatedAt: string;
   readonly deletedAt?: string | null;
````

- [ ] **Add the editor page field.** Edit `apps/editor/src/features/pages/interfaces/page.interface.ts` as in this diff. It applies with `git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 apply`, or you can make the same edits by hand:

````diff
diff --git a/apps/editor/src/features/pages/interfaces/page.interface.ts b/apps/editor/src/features/pages/interfaces/page.interface.ts
index 0e86988..77a4e82 100644
--- a/apps/editor/src/features/pages/interfaces/page.interface.ts
+++ b/apps/editor/src/features/pages/interfaces/page.interface.ts
@@ -4,6 +4,7 @@ import type {
   PageType,
   JsonValue as PageStyleValue,
 } from "@/features/pages/schema/page";
+import type { PersistedCodePreamble } from "@webbuilder/site-runtime/types/site";
 
 export interface Page {
   Id: string;
@@ -13,6 +14,8 @@ export interface Page {
   ContentTypeId?: string | null;
   RequireAuth?: boolean;
   Styles: JsonRecord | null;
+  /** Page code from the code view; undefined when the API has none for this page. */
+  CodePreamble?: PersistedCodePreamble | null;
   ProjectId: string;
   CreatedAt: Date;
   UpdatedAt: Date;
````

- [ ] **Map the API field.** Edit `apps/editor/src/features/projects/services/project.service.ts` as in this diff. It applies with `git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 apply`, or you can make the same edits by hand:

````diff
diff --git a/apps/editor/src/features/projects/services/project.service.ts b/apps/editor/src/features/projects/services/project.service.ts
index d2a5967..c66c2c5 100644
--- a/apps/editor/src/features/projects/services/project.service.ts
+++ b/apps/editor/src/features/projects/services/project.service.ts
@@ -3,6 +3,8 @@ import { Page } from "@/features/pages";
 import { Project } from "@webbuilder/site-runtime/projects/project.interface";
 import { API_ENDPOINTS } from "@/utils/shared/constants/endpoints";
 import apiClient from "@/services/apiclient";
+import type { PersistedCodePreamble } from "@webbuilder/site-runtime/types/site";
+import { readPersistedCodePreamble } from "@webbuilder/site-runtime/preview/codeRuntimeContract";
 
 export interface ProjectAccessResponse {
   userId: string;
@@ -24,6 +26,8 @@ export interface ApiPage {
   styles?: Page["Styles"];
   /** Interaction logic (variables and flows); absent until the page has some. */
   logic?: unknown;
+  /** Untrusted JSON until read with readPersistedCodePreamble. */
+  codePreamble?: unknown;
   createdAt: string;
   updatedAt: string;
   deletedAt?: string | null;
@@ -39,6 +43,9 @@ export function mapApiPageToPage(page: ApiPage): Page {
     ContentTypeId: page.contentTypeId ?? null,
     RequireAuth: Boolean(page.requireAuth),
     Styles: page.styles ?? null,
+    ...(page.codePreamble !== undefined
+      ? { CodePreamble: readPersistedCodePreamble(page.codePreamble) }
+      : {}),
     ProjectId: page.projectId,
     CreatedAt: new Date(page.createdAt),
     UpdatedAt: new Date(page.updatedAt),
@@ -203,6 +210,7 @@ export const projectService = {
       type?: Page["Type"];
       contentTypeId?: string | null;
       requireAuth?: boolean;
+      codePreamble?: PersistedCodePreamble | null;
     },
     token: string,
   ): Promise<ApiPage> => {
````

- [ ] **Validate the update.** Edit `apps/editor/src/features/projects/api/page.api.ts` as in this diff. It applies with `git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 apply`, or you can make the same edits by hand:

````diff
diff --git a/apps/editor/src/features/projects/api/page.api.ts b/apps/editor/src/features/projects/api/page.api.ts
index 7a6bc8f..f4f51bc 100644
--- a/apps/editor/src/features/projects/api/page.api.ts
+++ b/apps/editor/src/features/projects/api/page.api.ts
@@ -8,6 +8,11 @@ import {
   type JsonRecord,
 } from "@/features/pages/schema/page";
 import { newEntityId } from "@webbuilder/site-runtime/lib/entity-id";
+import type { PersistedCodePreamble } from "@webbuilder/site-runtime/types/site";
+import {
+  MAX_CODE_PREAMBLE_PART_LENGTH,
+  MAX_COMPILED_JS_LENGTH,
+} from "@webbuilder/site-runtime/preview/codeRuntimeContract";
 import { deletePageInputSchema } from "@/features/projects/schema/page-deletion";
 import { getAuthToken } from "@/features/auth/lib/gettoken";
 import {
@@ -43,6 +48,16 @@ const updatePageSchema = z.object({
   type: PageTypeSchema.exclude(["cp"]).optional(),
   contentTypeId: z.string().max(255).nullable().optional(),
   requireAuth: z.boolean().optional(),
+  codePreamble: z
+    .strictObject({
+      version: z.number().optional(),
+      imports: z.string().max(MAX_CODE_PREAMBLE_PART_LENGTH),
+      top: z.string().max(MAX_CODE_PREAMBLE_PART_LENGTH),
+      body: z.string().max(MAX_CODE_PREAMBLE_PART_LENGTH),
+      compiledJs: z.string().max(MAX_COMPILED_JS_LENGTH).optional(),
+    })
+    .nullable()
+    .optional(),
 });
 
 export const updateProjectPage = createServerFn({ method: "POST" })
@@ -55,6 +70,7 @@ export const updateProjectPage = createServerFn({ method: "POST" })
       type?: "sp" | "dp";
       contentTypeId?: string | null;
       requireAuth?: boolean;
+      codePreamble?: PersistedCodePreamble | null;
     }) => updatePageSchema.parse(data),
   )
   .handler(async ({ data }): Promise<Page> => {
@@ -70,6 +86,7 @@ export const updateProjectPage = createServerFn({ method: "POST" })
           ? { contentTypeId: data.contentTypeId ?? "" }
           : {}),
         ...(data.requireAuth !== undefined ? { requireAuth: data.requireAuth } : {}),
+        ...(data.codePreamble !== undefined ? { codePreamble: data.codePreamble } : {}),
       },
       token,
     );
````

- [ ] **Run the tests and confirm they pass.** Expect 3/3 in the new file, and existing mapping tests still green. Run one at a time:

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/code-runtime-page-api.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/project-user-services.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/preview-data.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/site-auth.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/site-routing.test.ts
````

- [ ] **Run the gates.** Run each command one at a time, and expect no new errors or warnings.

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2
bunx tsc --noEmit -p . 2>&1 | grep -v -E "tests/(code-editing|element-label|select-layer-menu).test.ts"
(cd packages/site-runtime && bun run typecheck)
(cd apps/editor && bun run typecheck)
(cd apps/sites && bun run typecheck)
````

- [ ] **Commit.**

````bash
git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 add packages/site-runtime/src/preview/codeRuntimeContract.ts packages/site-runtime/src/types/site.ts apps/editor/src/features/pages/interfaces/page.interface.ts apps/editor/src/features/projects/services/project.service.ts apps/editor/src/features/projects/api/page.api.ts tests/code-runtime-page-api.test.ts
git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 commit -m "feat(pages): carry a validated codePreamble on pages" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
````

## Task 3: Runtime module table and the page-code compiler

**Files:**
- Create: `packages/site-runtime/src/preview/codeRuntimeModules.ts`
- Create: `apps/editor/src/features/editor/lib/code/compileRuntime.ts`
- Test: `tests/code-runtime-compiler.test.ts`

**Interfaces:**
- `createRuntimeRequire(themeTokens: Readonly<Record<string, string | number | boolean>>): (specifier: string) => unknown`
- `runtimeCn(...inputs: ClassValue[]): string`
- `readThemeTokens(styles: unknown)`
- `compilePageRuntime(preamble: Preamble, elements: readonly EditorElement[]): CompileRuntimeResult`
- `type CompileRuntimeResult = { ok: true; compiledJs: string } | { ok: false; error: string; line?: number; column?: number }`
  - Empty input returns `{ ok: true, compiledJs: "" }`.
  - On success, `compiledJs` is a factory body taking `(__require, __cn)` and returning `useCompiledPageBindings`.

- [ ] **Write the failing test.** Create `tests/code-runtime-compiler.test.ts`:

````ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { createRuntimeRequire, runtimeCn } from "../packages/site-runtime/src/preview/codeRuntimeModules";
import { compilePageRuntime } from "../apps/editor/src/features/editor/lib/code/compileRuntime";
import type { Preamble } from "../apps/editor/src/features/editor/lib/code/customCode";

function el(id: string, settings: Record<string, unknown>, elements: EditorElement[] = []): EditorElement {
  return { id, type: "Frame", name: id, content: "", settings, elements } as unknown as EditorElement;
}

function preamble(parts: Partial<Preamble>): Preamble {
  return { imports: "", top: "", body: "", ...parts };
}

function compileOk(p: Preamble, elements: EditorElement[] = []): string {
  const result = compilePageRuntime(p, elements);
  assert.ok(result.ok, result.ok ? "" : result.error);
  return result.ok ? result.compiledJs : "";
}

function compileError(p: Preamble, elements: EditorElement[] = []): { error: string; line?: number } {
  const result = compilePageRuntime(p, elements);
  assert.equal(result.ok, false, "expected a compile error");
  return result.ok ? { error: "" } : result;
}

/** Runs the compiled factory and renders its hook once on the server, returning the first bindings. */
function firstBindings(compiledJs: string, theme: Record<string, unknown> = {}): Record<string, unknown> {
  const factory = new Function("__require", "__cn", compiledJs);
  const hook: unknown = factory(createRuntimeRequire(theme), runtimeCn);
  assert.equal(typeof hook, "function");
  let captured: unknown = null;
  function Probe(): ReactElement | null {
    if (typeof hook === "function") captured = hook();
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  assert.ok(captured && typeof captured === "object");
  return JSON.parse(JSON.stringify(captured));
}

test("an empty preamble with no bound elements compiles to nothing", () => {
  assert.equal(compileOk(preamble({}), [el("a", {}), el("b", { codeProps: [] })]), "");
  assert.equal(compileOk(preamble({ imports: "  ", top: "\n", body: "" })), "");
});

test("TypeScript-only syntax is stripped from imports, top, body and bindings", () => {
  const js = compileOk(
    preamble({
      imports: 'import type { ReactNode } from "react";\nimport { useState, type FC } from "react";',
      top: [
        "interface Props { label: string }",
        "type Mode = 'a' | 'b';",
        "declare const injected: number;",
        "const LIMIT = 3 as const;",
        "const config = { mode: 'a' } satisfies { mode: Mode };",
        "function clamp<T extends number>(value: T, max?: number): number { return Math.min(value, max ?? LIMIT); }",
        "class Counter { private count: number = 0; readonly step!: number; inc(): number { return ++this.count; } }",
      ].join("\n"),
      body: "const [count] = useState<number>(clamp(5));\nconst label = (count as unknown as number).toString()!;",
    }),
    [el("t", { codeText: ["n=", { expr: "label as string" }, "/", { expr: "config.mode" }] })],
  );
  for (const leftover of ["interface", "type Mode", "satisfies", " as ", "<T", "private", "readonly", "declare", "?:", "!;"]) {
    assert.equal(js.includes(leftover), false, `compiled output still contains ${leftover}:\n${js}`);
  }
  assert.deepEqual(firstBindings(js), { t: { text: "n=3/a" } });
});

test("allowlisted imports are rewritten to __require and resolve at runtime", () => {
  const js = compileOk(
    preamble({
      imports: [
        'import React, { useMemo as memo } from "react";',
        'import * as Icons from "lucide-react";',
        'import clsx from "clsx";',
        'import { twMerge } from "tailwind-merge";',
        'import { z } from "zod";',
        'import { toast } from "sonner";',
        'import { capitalize } from "lodash-es";',
        'import theme from "@/theme";',
      ].join("\n"),
      body: [
        "const word = memo(() => capitalize('hello'), []);",
        "const ok = z.string().safeParse(word).success && typeof toast === 'function' && typeof Icons.Check === 'object';",
        "const classes = twMerge(clsx('p-2', ok && 'p-4'));",
        "const color = theme.primary;",
        "const version = typeof React.useState;",
      ].join("\n"),
    }),
    [el("x", { codeText: [{ expr: "word" }, " ", { expr: "classes" }, " ", { expr: "color" }, " ", { expr: "version" }] })],
  );
  assert.match(js, /__require\("react"\)/);
  assert.match(js, /__require\("@\/theme"\)/);
  assert.equal(js.includes("import "), false);
  assert.deepEqual(firstBindings(js, { primary: "#f00" }), { x: { text: "Hello p-4 #f00 function" } });
});

test("imports outside the allowlist are rejected with their line", () => {
  for (const source of ['import fs from "fs";', 'import axios from "axios";', 'import { evil } from "./evil";']) {
    const failure = compileError(preamble({ imports: `import { useState } from "react";\n${source}` }));
    assert.match(failure.error, /is not available at runtime/);
    assert.equal(failure.line, 2);
  }
  assert.match(compileError(preamble({ top: "const x = await import('https://evil.test/x.js');" })).error, /dynamic import/);
  assert.match(compileError(preamble({ imports: "const x = 1;" })).error, /only import statements/);
});

test("JSX in top or body is rejected, and so is JSX as a bound value", () => {
  assert.match(compileError(preamble({ body: "const icon = <span>hi</span>;" })).error, /^body \(line 1\): JSX is not supported/);
  assert.match(compileError(preamble({ top: "const Frag = () => <></>;" })).error, /^top \(line 1\): JSX/);
  assert.match(compileError(preamble({}), [el("a", { codeProps: ["title={<b />}"] })]).error, /JSX/);
});

test("syntax errors report the section and its own line", () => {
  const failure = compileError(preamble({ body: "const a = 1;\nconst = 2;" }));
  assert.match(failure.error, /^body \(line 2\):/);
  assert.equal(failure.line, 2);
});

test("hooks, visibility, text and props compile into a working bindings hook", () => {
  const js = compileOk(
    preamble({
      imports: 'import { useState, useEffect } from "react";',
      body: "const [count, setCount] = useState(2);\nconst [open] = useState(false);\nuseEffect(() => {}, [count]);",
    }),
    [
      el("root", {}, [
        el("btn", {
          codeProps: ["onClick={() => setCount((c: number) => c + 1)}", "disabled", 'title="Add"', "{...{ 'data-count': count }}"],
          codeText: ["Clicked ", { expr: "count" }, " times"],
        }),
        el("panel", { codeVisible: "open && count > 1" }),
        el("blank", { codeText: [{ expr: "null" }, { expr: "false" }, { expr: "undefined" }, { expr: "0" }] }),
      ]),
    ],
  );
  assert.deepEqual(firstBindings(js), {
    btn: { text: "Clicked 2 times", props: { disabled: true, title: "Add", "data-count": 2 } },
    panel: { visible: false },
    blank: { text: "0" },
  });
});

test("a failing binding leaves its siblings bound", () => {
  const warn = console.warn;
  const warnings: unknown[] = [];
  console.warn = (...args: unknown[]) => warnings.push(args);
  try {
    const js = compileOk(preamble({}), [
      el("bad", { codeText: [{ expr: "missing.deep.value" }] }),
      el("good", { codeVisible: "1 + 1 === 2" }),
    ]);
    assert.deepEqual(firstBindings(js), { good: { visible: true } });
    assert.equal(warnings.length, 1);
  } finally {
    console.warn = warn;
  }
});

test("React and cn are bound implicitly unless the page declares them", () => {
  const implicit = compileOk(preamble({ body: "const [v] = React.useState(cn('p-2', 'p-4'));" }), [
    el("v", { codeText: [{ expr: "v" }] }),
  ]);
  assert.deepEqual(firstBindings(implicit), { v: { text: "p-4" } });
  const own = compileOk(preamble({ top: "const cn = (...xs: string[]) => xs.join('+');" }), [
    el("v", { codeText: [{ expr: "cn('a', 'b')" }] }),
  ]);
  assert.deepEqual(firstBindings(own), { v: { text: "a+b" } });
});

test("output larger than 150 KB is rejected", () => {
  const big = `const blob = "${"x".repeat(49_000)}";`;
  const failure = compileError(preamble({ imports: "", top: big, body: big }), [
    el("a", { codeText: [{ expr: `"${"y".repeat(1_900)}"` }] }),
    ...Array.from({ length: 30 }, (_, i) => el(`e${i}`, { codeText: [{ expr: `"${"z".repeat(1_900)}"` }] })),
  ]);
  assert.equal(failure.error, "Compiled runtime exceeds 150 KB limit.");
});
````

- [ ] **Run it and confirm it fails** (cannot find module `codeRuntimeModules`):

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/code-runtime-compiler.test.ts
````

- [ ] **Add the module table.** Create `packages/site-runtime/src/preview/codeRuntimeModules.ts`:

````ts
import * as React from "react";
import * as Lucide from "lucide-react";
import * as Clsx from "clsx";
import * as TailwindMerge from "tailwind-merge";
import * as Zod from "zod";
import * as Sonner from "sonner";
import * as LodashEs from "lodash-es";
import { RUNTIME_ALLOWED_MODULES, isRuntimeModuleSpecifier, type RuntimeModuleSpecifier } from "./codeRuntimeContract";

export { RUNTIME_ALLOWED_MODULES };

export type RuntimeModule = Readonly<Record<string, unknown>>;
export type RuntimeRequire = (specifier: string) => RuntimeModule;

function buildModule(specifier: RuntimeModuleSpecifier, themeTokens: Readonly<Record<string, unknown>>): RuntimeModule {
  switch (specifier) {
    case "react":
      return { ...React, default: React };
    case "lucide-react":
      return { ...Lucide };
    case "clsx":
      return { ...Clsx, default: Clsx.clsx };
    case "tailwind-merge":
      return { ...TailwindMerge };
    case "zod":
      return { ...Zod };
    case "sonner":
      return { ...Sonner };
    case "lodash-es": {
      const lodash = { ...LodashEs };
      return { ...lodash, default: lodash };
    }
    case "@/theme":
      return { theme: themeTokens, default: themeTokens };
  }
}

/** The `__require` handed to compiled page code: allowlisted modules only, each built once per require. */
export function createRuntimeRequire(themeTokens: Readonly<Record<string, unknown>>): RuntimeRequire {
  const built = new Map<RuntimeModuleSpecifier, RuntimeModule>();
  return (specifier) => {
    if (!isRuntimeModuleSpecifier(specifier)) {
      throw new Error(`Disallowed runtime module: "${specifier}"`);
    }
    const cached = built.get(specifier);
    if (cached) return cached;
    const created = buildModule(specifier, themeTokens);
    built.set(specifier, created);
    return created;
  };
}

/** `cn` for compiled page code. */
export function runtimeCn(...inputs: Clsx.ClassValue[]): string {
  return TailwindMerge.twMerge(Clsx.clsx(...inputs));
}
````

- [ ] **Add the compiler.** Create `apps/editor/src/features/editor/lib/code/compileRuntime.ts`:

````ts
import { parse, parseExpression } from "@babel/parser";
import { generate } from "@babel/generator";
import * as t from "@babel/types";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import {
  MAX_COMPILED_JS_LENGTH,
  RUNTIME_ALLOWED_MODULES,
  isRuntimeModuleSpecifier,
} from "@webbuilder/site-runtime/preview/codeRuntimeContract";
import {
  MAX_CODE_PROPS,
  MAX_CODE_PROP_LENGTH,
  isEmptyPreamble,
  readCodeText,
  readCodeVisible,
  type CodeTextSegment,
  type Preamble,
} from "./customCode";

export type CompileRuntimeResult =
  | { readonly ok: true; readonly compiledJs: string }
  | { readonly ok: false; readonly error: string; readonly line?: number; readonly column?: number };

type Section = "imports" | "top" | "body" | "binding";

class RuntimeCompileError extends Error {
  readonly line: number | undefined;
  readonly column: number | undefined;
  constructor(section: Section, message: string, loc?: { readonly line: number; readonly column: number } | null) {
    super(loc ? `${section} (line ${loc.line}): ${message}` : `${section}: ${message}`);
    this.line = loc?.line;
    this.column = loc === null || loc === undefined ? undefined : loc.column + 1;
  }
}

interface BoundElement {
  readonly id: string;
  readonly visible: string | undefined;
  readonly text: readonly CodeTextSegment[] | undefined;
  readonly props: readonly string[] | undefined;
}

const REMOVE = Symbol("remove");

const TS_ONLY_FIELDS = [
  "typeAnnotation",
  "returnType",
  "typeParameters",
  "typeArguments",
  "superTypeParameters",
  "superTypeArguments",
  "implements",
  "accessibility",
  "definite",
  "abstract",
  "override",
  "readonly",
  "declare",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNode(value: unknown): value is t.Node {
  return isRecord(value) && typeof value.type === "string" && value.type in t.VISITOR_KEYS;
}

function readCodeProps(settings: unknown): readonly string[] | undefined {
  if (!isRecord(settings) || !Array.isArray(settings.codeProps)) return undefined;
  const props = settings.codeProps.filter(
    (entry): entry is string => typeof entry === "string" && entry.trim().length > 0 && entry.length <= MAX_CODE_PROP_LENGTH,
  );
  return props.length > 0 ? props.slice(0, MAX_CODE_PROPS) : undefined;
}

function collectBoundElements(elements: readonly EditorElement[], out: BoundElement[]): BoundElement[] {
  for (const element of elements) {
    const visible = readCodeVisible(element.settings);
    const text = readCodeText(element.settings);
    const props = readCodeProps(element.settings);
    if (visible !== undefined || text !== undefined || props !== undefined) {
      out.push({ id: element.id, visible, text, props });
    }
    if ("elements" in element && Array.isArray(element.elements)) collectBoundElements(element.elements, out);
  }
  return out;
}

function isRemovedDeclaration(node: t.Node): boolean {
  return (
    t.isTSTypeAliasDeclaration(node) ||
    t.isTSInterfaceDeclaration(node) ||
    t.isTSDeclareFunction(node) ||
    t.isTSDeclareMethod(node) ||
    t.isTSIndexSignature(node) ||
    (t.isTSModuleDeclaration(node) && node.declare === true) ||
    (t.isTSEnumDeclaration(node) && node.declare === true) ||
    (t.isVariableDeclaration(node) && node.declare === true) ||
    (t.isClassDeclaration(node) && node.declare === true) ||
    (t.isClassProperty(node) && node.declare === true)
  );
}

function rejectionFor(node: t.Node): string | null {
  if (t.isJSXElement(node) || t.isJSXFragment(node)) {
    return "JSX is not supported here; put markup in the returned JSX and bind it with codeVisible, codeText or codeProps.";
  }
  if (t.isImportDeclaration(node)) return "imports belong at the top of the file.";
  if (t.isExportNamedDeclaration(node) || t.isExportDefaultDeclaration(node) || t.isExportAllDeclaration(node)) {
    return "exports are not supported in page code.";
  }
  if (t.isImport(node) || t.isImportExpression(node)) return "dynamic import() is not supported at runtime.";
  if (t.isTSEnumDeclaration(node)) return "enums are not supported; use a const object.";
  if (t.isTSModuleDeclaration(node)) return "namespaces are not supported.";
  if (t.isTSParameterProperty(node)) return "constructor parameter properties are not supported.";
  if (t.isTSImportEqualsDeclaration(node) || t.isTSExportAssignment(node)) return "this TypeScript module syntax is not supported.";
  return null;
}

/** Removes TypeScript-only syntax in place; returns the node to keep, or REMOVE for a type-only declaration. */
function stripNode(section: Section, input: t.Node): t.Node | typeof REMOVE {
  let node = input;
  while (
    t.isTSAsExpression(node) ||
    t.isTSSatisfiesExpression(node) ||
    t.isTSNonNullExpression(node) ||
    t.isTSTypeAssertion(node) ||
    t.isTSInstantiationExpression(node)
  ) {
    node = node.expression;
  }
  if (isRemovedDeclaration(node)) return REMOVE;
  const rejection = rejectionFor(node);
  if (rejection) throw new RuntimeCompileError(section, rejection, node.loc?.start);

  for (const field of TS_ONLY_FIELDS) Reflect.deleteProperty(node, field);
  if (t.isIdentifier(node) || t.isObjectPattern(node) || t.isArrayPattern(node) || t.isRestElement(node)) {
    node.optional = null;
  }
  if (t.isClassProperty(node) || t.isClassMethod(node) || t.isClassPrivateMethod(node) || t.isClassPrivateProperty(node)) {
    Reflect.deleteProperty(node, "optional");
  }

  for (const key of t.VISITOR_KEYS[node.type] ?? []) {
    const child: unknown = Reflect.get(node, key);
    if (Array.isArray(child)) {
      const kept: unknown[] = [];
      for (const item of child) {
        if (!isNode(item)) {
          kept.push(item);
          continue;
        }
        const next = stripNode(section, item);
        if (next !== REMOVE) kept.push(next);
      }
      Reflect.set(node, key, kept);
    } else if (isNode(child)) {
      const next = stripNode(section, child);
      if (next === REMOVE) throw new RuntimeCompileError(section, "a type-only declaration cannot appear here.", child.loc?.start);
      Reflect.set(node, key, next);
    }
  }
  if (node.type.startsWith("TS")) {
    throw new RuntimeCompileError(section, `TypeScript syntax ${node.type} is not supported.`, node.loc?.start);
  }
  return node;
}

function syntaxErrorLoc(err: unknown): { line: number; column: number } | null {
  if (!(err instanceof Error) || !("loc" in err) || !isRecord(err.loc)) return null;
  const { line, column } = err.loc;
  return typeof line === "number" && typeof column === "number" ? { line, column } : null;
}

function parseStatements(section: Section, source: string): t.Statement[] {
  try {
    return parse(source, {
      sourceType: "module",
      plugins: ["typescript", "jsx"],
      allowReturnOutsideFunction: true,
    }).program.body;
  } catch (err) {
    const message = err instanceof Error ? err.message.replace(/\s*\(\d+:\d+\)$/, "") : "could not be parsed.";
    throw new RuntimeCompileError(section, message, syntaxErrorLoc(err));
  }
}

function parseExpr(source: string): t.Expression {
  try {
    return parseExpression(source, { plugins: ["typescript", "jsx"] });
  } catch (err) {
    const message = err instanceof Error ? err.message.replace(/\s*\(\d+:\d+\)$/, "") : "could not be parsed.";
    throw new RuntimeCompileError("binding", `${message} in \`${source}\``);
  }
}

function emit(node: t.Node): string {
  return generate(node, { comments: false }).code;
}

function stripStatements(section: Section, statements: readonly t.Statement[]): t.Statement[] {
  const kept: t.Statement[] = [];
  for (const statement of statements) {
    const next = stripNode(section, statement);
    if (next !== REMOVE && t.isStatement(next)) kept.push(next);
  }
  return kept;
}

function emitStripped(expression: t.Expression): string {
  const next = stripNode("binding", expression);
  if (next === REMOVE || !t.isExpression(next)) throw new RuntimeCompileError("binding", "a binding must be an expression.");
  return emit(next);
}

function stripExpression(source: string): string {
  return emitStripped(parseExpr(source));
}

function requireCall(specifier: string): t.CallExpression {
  return t.callExpression(t.identifier("__require"), [t.stringLiteral(specifier)]);
}

interface CompiledImports {
  readonly code: string;
  readonly bound: ReadonlySet<string>;
}

function compileImports(source: string): CompiledImports {
  const out: t.Statement[] = [];
  const bound = new Set<string>();
  for (const statement of parseStatements("imports", source)) {
    if (!t.isImportDeclaration(statement)) {
      throw new RuntimeCompileError("imports", "only import statements belong in the imports.", statement.loc?.start);
    }
    if (statement.importKind === "type" || statement.importKind === "typeof") continue;
    const specifier = statement.source.value;
    if (!isRuntimeModuleSpecifier(specifier)) {
      throw new RuntimeCompileError(
        "imports",
        `"${specifier}" is not available at runtime. Allowed modules: ${RUNTIME_ALLOWED_MODULES.join(", ")}.`,
        statement.loc?.start,
      );
    }
    const valueSpecifiers = statement.specifiers.filter(
      (spec) => !(t.isImportSpecifier(spec) && (spec.importKind === "type" || spec.importKind === "typeof")),
    );
    if (statement.specifiers.length === 0) {
      out.push(t.expressionStatement(requireCall(specifier)));
      continue;
    }
    const named: t.ObjectProperty[] = [];
    for (const spec of valueSpecifiers) {
      bound.add(spec.local.name);
      if (t.isImportDefaultSpecifier(spec)) {
        out.push(
          t.variableDeclaration("const", [
            t.variableDeclarator(
              t.identifier(spec.local.name),
              t.logicalExpression("??", t.memberExpression(requireCall(specifier), t.identifier("default")), requireCall(specifier)),
            ),
          ]),
        );
      } else if (t.isImportNamespaceSpecifier(spec)) {
        out.push(t.variableDeclaration("const", [t.variableDeclarator(t.identifier(spec.local.name), requireCall(specifier))]));
      } else {
        const key = t.isIdentifier(spec.imported) ? t.identifier(spec.imported.name) : t.stringLiteral(spec.imported.value);
        const shorthand = t.isIdentifier(spec.imported) && spec.imported.name === spec.local.name;
        named.push(t.objectProperty(key, t.identifier(spec.local.name), false, shorthand));
      }
    }
    if (named.length > 0) {
      out.push(t.variableDeclaration("const", [t.variableDeclarator(t.objectPattern(named), requireCall(specifier))]));
    }
  }
  return { code: out.map(emit).join("\n"), bound };
}

function topLevelNames(statements: readonly t.Statement[]): Set<string> {
  const names = new Set<string>();
  for (const statement of statements) {
    for (const name of Object.keys(t.getBindingIdentifiers(statement, false, true))) names.add(name);
  }
  return names;
}

function propKey(name: t.JSXIdentifier | t.JSXNamespacedName): string {
  return t.isJSXIdentifier(name) ? name.name : `${name.namespace.name}:${name.name.name}`;
}

function compileProps(entries: readonly string[]): string {
  const parts: string[] = [];
  for (const source of entries) {
    let tag: t.Expression;
    try {
      tag = parseExpression(`<x ${source} />`, { plugins: ["jsx", "typescript"] });
    } catch {
      throw new RuntimeCompileError("binding", `could not read the attribute \`${source}\`.`);
    }
    if (!t.isJSXElement(tag)) throw new RuntimeCompileError("binding", `could not read the attribute \`${source}\`.`);
    for (const attr of tag.openingElement.attributes) {
      if (t.isJSXSpreadAttribute(attr)) {
        parts.push(`...(${emitStripped(attr.argument)})`);
        continue;
      }
      const key = JSON.stringify(propKey(attr.name));
      if (attr.value === null || attr.value === undefined) {
        parts.push(`${key}: true`);
      } else if (t.isStringLiteral(attr.value)) {
        parts.push(`${key}: ${JSON.stringify(attr.value.value)}`);
      } else if (t.isJSXExpressionContainer(attr.value)) {
        if (t.isJSXEmptyExpression(attr.value.expression)) continue;
        parts.push(`${key}: (${emitStripped(attr.value.expression)})`);
      } else {
        throw new RuntimeCompileError("binding", `JSX is not supported as the value of ${propKey(attr.name)}.`);
      }
    }
  }
  return `{ ${parts.join(", ")} }`;
}

function compileBinding(element: BoundElement): string {
  const fields: string[] = [];
  if (element.visible !== undefined) fields.push(`visible: Boolean(${stripExpression(element.visible)})`);
  if (element.text !== undefined) {
    const segments = element.text.map((segment) =>
      typeof segment === "string" ? JSON.stringify(segment) : `__wbText(${stripExpression(segment.expr)})`,
    );
    fields.push(`text: [${segments.join(", ")}].join("")`);
  }
  if (element.props !== undefined) fields.push(`props: ${compileProps(element.props)}`);
  const id = JSON.stringify(element.id);
  return [
    "try {",
    `  __wbBindings[${id}] = { ${fields.join(", ")} };`,
    "} catch (__wbError) {",
    `  __wbWarn(${id}, __wbError);`,
    "}",
  ].join("\n");
}

const RUNTIME_HELPERS = [
  'const __wbText = (value) => (value === null || value === undefined || typeof value === "boolean" ? "" : String(value));',
  'const __wbWarn = (id, error) => { if (typeof console !== "undefined") console.warn(`[code-runtime] binding for element ${id} failed`, error); };',
].join("\n");

function compileUnsafe(preamble: Preamble, elements: readonly EditorElement[]): string {
  const bound = collectBoundElements(elements, []);
  if (isEmptyPreamble(preamble) && bound.length === 0) return "";

  const imports = compileImports(preamble.imports);
  const top = stripStatements("top", parseStatements("top", preamble.top));
  const bodyStatements = parseStatements("body", preamble.body);
  for (const statement of bodyStatements) {
    if (t.isReturnStatement(statement)) {
      throw new RuntimeCompileError("body", "the component body cannot return before the JSX.", statement.loc?.start);
    }
  }
  const body = stripStatements("body", bodyStatements);
  const declared = new Set([...imports.bound, ...topLevelNames(top)]);

  const lines = ['"use strict";', RUNTIME_HELPERS];
  if (!declared.has("cn")) lines.push("const cn = __cn;");
  if (!declared.has("React")) lines.push('const React = __require("react");');
  if (imports.code) lines.push(imports.code);
  if (top.length > 0) lines.push(top.map(emit).join("\n"));
  lines.push("return function useCompiledPageBindings() {");
  if (body.length > 0) lines.push(body.map(emit).join("\n"));
  lines.push("const __wbBindings = Object.create(null);");
  for (const element of bound) lines.push(compileBinding(element));
  lines.push("return __wbBindings;", "};");
  const compiledJs = lines.join("\n");

  parseStatements("binding", compiledJs);
  return compiledJs;
}

/**
 * Compiles the page's preamble and element code bindings into the body of a
 * factory `(__require, __cn) => useCompiledPageBindings`, run by site-runtime's
 * CodeBindingsProvider on the client.
 */
export function compilePageRuntime(preamble: Preamble, elements: readonly EditorElement[]): CompileRuntimeResult {
  try {
    const compiledJs = compileUnsafe(preamble, elements);
    if (compiledJs.length > MAX_COMPILED_JS_LENGTH) {
      return { ok: false, error: "Compiled runtime exceeds 150 KB limit." };
    }
    return { ok: true, compiledJs };
  } catch (err) {
    if (err instanceof RuntimeCompileError) {
      return {
        ok: false,
        error: err.message,
        ...(err.line !== undefined ? { line: err.line } : {}),
        ...(err.column !== undefined ? { column: err.column } : {}),
      };
    }
    return { ok: false, error: err instanceof Error ? err.message : "Could not compile the page code." };
  }
}
````

- [ ] **Run the tests and confirm they pass.** Expect 10/10, and the package boundaries still holding:

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/code-runtime-compiler.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/architecture-boundaries.test.ts
````

- [ ] **Run the gates.** Run each command one at a time, and expect no new errors or warnings.

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2
bunx tsc --noEmit -p . 2>&1 | grep -v -E "tests/(code-editing|element-label|select-layer-menu).test.ts"
(cd packages/site-runtime && bun run typecheck)
(cd apps/editor && bun run typecheck)
(cd apps/sites && bun run typecheck)
````

- [ ] **Lint:** `cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && bunx oxlint packages/site-runtime/src/preview/codeRuntimeModules.ts apps/editor/src/features/editor/lib/code/compileRuntime.ts tests/code-runtime-compiler.test.ts`

- [ ] **Commit.**

````bash
git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 add packages/site-runtime/src/preview/codeRuntimeModules.ts apps/editor/src/features/editor/lib/code/compileRuntime.ts tests/code-runtime-compiler.test.ts
git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 commit -m "feat(editor): compile page code into a bindings hook" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
````

## Task 4: Client loader, safe prop merge, bindings context, and the element loader

**Files:**
- Create: `packages/site-runtime/src/preview/codeRuntime.ts`
- Create: `packages/site-runtime/src/preview/runtimeElementProps.ts`
- Create: `packages/site-runtime/src/preview/CodeBindingsContext.tsx`
- Modify: `packages/site-runtime/src/preview/PreviewElementLoader.tsx`
- Test: `tests/code-runtime-bindings.test.ts`
- Test: `tests/code-runtime-client.test.ts`

**Interfaces:**
- `loadCompiledBindingsHook(code: string, theme: unknown): CompiledBindingsHook | null`
  - Returns null on the server, where `typeof window === "undefined"`.
  - Throws "did not produce a bindings hook" when the code does not return one.
- `compiledFactoryCacheSize(): number`, backed by an LRU of 32 entries.
- `mergeRuntimeElementProps(base, runtimeProps)` and `applyRuntimeText(element, text)`
- `CodeBindingsProvider`, with these props:
  - `readonly pageId: string`
  - `readonly compiledJs?: string`
  - `readonly theme?: unknown`
  - `readonly isPreview: boolean`
  - `readonly children?: React.ReactNode`
- `useElementCodeBindings(elementId: string): ElementCodeBinding | undefined`
- `interface ElementCodeBinding { readonly text?: string; readonly visible?: boolean; readonly props?: Readonly<Record<string, unknown>> }`

- [ ] **Write the failing tests.** Create `tests/code-runtime-bindings.test.ts`:

````ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import {
  RUNTIME_ALLOWED_MODULES,
  createRuntimeRequire,
  runtimeCn,
} from "../packages/site-runtime/src/preview/codeRuntimeModules";
import { loadCompiledBindingsHook } from "../packages/site-runtime/src/preview/codeRuntime";
import { applyRuntimeText, mergeRuntimeElementProps } from "../packages/site-runtime/src/preview/runtimeElementProps";
import { CodeBindingsProvider, readThemeTokens } from "../packages/site-runtime/src/preview/CodeBindingsContext";
import PreviewElementLoader from "../packages/site-runtime/src/preview/PreviewElementLoader";

test("createRuntimeRequire resolves every allowlisted module and nothing else", () => {
  const require = createRuntimeRequire({ primary: "#111" });
  for (const specifier of RUNTIME_ALLOWED_MODULES) assert.equal(typeof require(specifier), "object", specifier);
  assert.equal(typeof require("react").useState, "function");
  assert.equal(require("react").default, require("react").default);
  assert.equal(typeof require("clsx").default, "function");
  assert.equal(typeof require("lodash-es").default, "object");
  assert.deepEqual(require("@/theme"), { theme: { primary: "#111" }, default: { primary: "#111" } });
  assert.equal(require("zod"), require("zod"), "modules are built once per require");
  for (const specifier of ["fs", "axios", "./evil", "react-dom", "@/theme/extra"]) {
    assert.throws(() => require(specifier), new RegExp(`Disallowed runtime module: "${specifier.replace(/[./]/g, "\\$&")}"`));
  }
  assert.equal(runtimeCn("p-2", false, "p-4"), "p-4");
});

test("mergeRuntimeElementProps keeps safe props and drops the rest", () => {
  const onClick = (): void => {};
  const merged = mergeRuntimeElementProps(
    { id: "a", "data-element-id": "a", className: "p-2 text-sm", style: { color: "red" } },
    {
      className: "p-4",
      style: { fontWeight: 700 },
      onClick,
      onMouseOver: () => {},
      disabled: true,
      title: "Hi",
      "aria-label": "Add",
      "data-count": 3,
      "data-obj": { no: true },
      dangerouslySetInnerHTML: { __html: "<img onerror=alert(1)>" },
      innerHTML: "x",
      constructor: "x",
      id: "hijack",
      "data-element-id": "hijack",
      href: " java\tscript:alert(1)",
      src: "JAVASCRIPT:alert(1)",
      onKeyDown: "alert(1)",
      unknownProp: 1,
    },
  );
  assert.deepEqual(merged, {
    id: "a",
    "data-element-id": "a",
    className: "text-sm p-4",
    style: { color: "red", fontWeight: 700 },
    onClick,
    disabled: true,
    title: "Hi",
    "aria-label": "Add",
    "data-count": 3,
  });
  assert.equal(
    mergeRuntimeElementProps({ id: "b" }, { href: "https://example.com", src: "/img.png" }).href,
    "https://example.com",
  );
  const root = { id: "c" };
  assert.equal(mergeRuntimeElementProps(root, undefined), root);
});

test("bound text is escaped for views that render content as HTML", () => {
  const text = { id: "t", type: "Text", content: "", settings: {} } as unknown as EditorElement;
  const input = { id: "i", type: "Input", content: "", settings: {} } as unknown as EditorElement;
  assert.equal(applyRuntimeText(text, "<b>1 & 2</b>").content, "&lt;b&gt;1 &amp; 2&lt;/b&gt;");
  assert.equal(applyRuntimeText(input, "<b>").content, "<b>");
});

test("readThemeTokens keeps flat primitive entries only", () => {
  assert.deepEqual(readThemeTokens({ primary: "#000", radius: 4, dark: false, nested: { a: 1 }, list: [1] }), {
    primary: "#000",
    radius: 4,
    dark: false,
  });
  assert.deepEqual(readThemeTokens(null), {});
});

test("compiled code never runs on the server", () => {
  assert.equal(typeof window, "undefined");
  assert.equal(loadCompiledBindingsHook('throw new Error("ran on the server")', {}), null);
  const element = { id: "t", type: "Text", content: "Static", settings: {}, tailwindStyles: "" } as unknown as EditorElement;
  const html = renderToStaticMarkup(
    createElement(
      CodeBindingsProvider,
      { pageId: "p", compiledJs: 'throw new Error("ran on the server")', isPreview: true },
      createElement(PreviewElementLoader, { elements: [element] }),
    ),
  );
  assert.equal(html, '<div id="t" data-element-id="t" class="">Static</div>');
});
````

Create `tests/code-runtime-client.test.ts`:

````ts
import "./support/app-dom-harness";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act, createElement, type ReactElement } from "react";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { mount, type Mounted } from "./support/app-dom-harness";
import { CodeBindingsProvider } from "../packages/site-runtime/src/preview/CodeBindingsContext";
import { compiledFactoryCacheSize, loadCompiledBindingsHook } from "../packages/site-runtime/src/preview/codeRuntime";
import PreviewElementLoader from "../packages/site-runtime/src/preview/PreviewElementLoader";
import { parseCode } from "../apps/editor/src/features/editor/lib/code/parseCode";
import { compilePageRuntime } from "../apps/editor/src/features/editor/lib/code/compileRuntime";

const mounted: Mounted[] = [];
afterEach(async () => {
  while (mounted.length > 0) await mounted.pop()?.unmount();
});

async function settle(check: () => boolean, label: string): Promise<void> {
  for (let i = 0; i < 50; i += 1) {
    if (check()) return;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
  assert.fail(`timed out waiting for ${label}`);
}

function page(compiledJs: string, elements: EditorElement[], isPreview = true): ReactElement {
  return createElement(
    CodeBindingsProvider,
    { pageId: "page", compiledJs, isPreview },
    createElement(PreviewElementLoader, { elements }),
  );
}

const counterSource = `
import { useState } from "react";

export default function Page() {
  const [count, setCount] = useState(0);
  return (
    <section>
      <button onClick={() => setCount((c) => c + 1)}>Clicked {count} times</button>
      {count > 1 && <p>Two or more</p>}
    </section>
  );
}
`;

function compileCounter(): { compiledJs: string; elements: EditorElement[] } {
  const parsed = parseCode(counterSource, [], "page");
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.diagnostic.message);
  if (!parsed.ok) throw new Error("parse failed");
  const compiled = compilePageRuntime(parsed.preamble, parsed.elements);
  assert.ok(compiled.ok, compiled.ok ? "" : compiled.error);
  if (!compiled.ok) throw new Error("compile failed");
  return { compiledJs: compiled.compiledJs, elements: parsed.elements };
}

test("code from the code view runs live: useState, codeText, codeVisible and onClick", async () => {
  const { compiledJs, elements } = compileCounter();
  const view = await mount(page(compiledJs, elements));
  mounted.push(view);
  const button = (): HTMLButtonElement | null => view.container.querySelector("button");
  await settle(() => button()?.textContent === "Clicked 0 times", "bindings to load");
  assert.equal(view.container.textContent?.includes("Two or more"), false);

  const staticButton = button();
  for (let i = 0; i < 2; i += 1) {
    await act(async () => {
      button()?.click();
    });
  }
  assert.equal(button()?.textContent, "Clicked 2 times");
  assert.equal(view.container.textContent?.includes("Two or more"), true);
  assert.equal(button(), staticButton, "the hydrated tree is not remounted");
});

test("a throwing hook falls back to the static page with a preview banner", async (t) => {
  const { elements } = compileCounter();
  const original = console.error;
  console.error = () => {};
  t.after(() => {
    console.error = original;
  });
  const failing = 'return function useCompiledPageBindings() { throw new Error("boom"); };';
  const view = await mount(page(failing, elements));
  mounted.push(view);
  await settle(() => view.container.querySelector("[data-code-runtime-error]") !== null, "the banner");
  assert.match(view.container.querySelector("[role=alert]")?.textContent ?? "", /boom/);
  assert.ok(view.container.querySelector("button"), "the static page still renders");
  await act(async () => {
    view.container.querySelector<HTMLButtonElement>("[aria-label='Dismiss page code error']")?.click();
  });
  assert.equal(view.container.querySelector("[data-code-runtime-error]"), null);
});

test("on a live site a broken factory logs to the console and shows no banner", async () => {
  const { elements } = compileCounter();
  const errors: unknown[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => errors.push(args);
  try {
    const view = await mount(page("this is not javascript", elements, false));
    mounted.push(view);
    await settle(() => errors.length > 0, "console.error");
    assert.equal(view.container.querySelector("[data-code-runtime-error]"), null);
    assert.ok(view.container.querySelector("button"));
  } finally {
    console.error = original;
  }
});

test("loaded factories are cached by code with at most 32 entries", () => {
  const first = loadCompiledBindingsHook("return function useCompiledPageBindings() { return {}; };", {});
  assert.equal(loadCompiledBindingsHook("return function useCompiledPageBindings() { return {}; };", {}), first);
  for (let i = 0; i < 40; i += 1) {
    loadCompiledBindingsHook(`return function useCompiledPageBindings() { return { n: { text: "${i}" } }; };`, {});
  }
  assert.equal(compiledFactoryCacheSize(), 32);
  assert.throws(() => loadCompiledBindingsHook("return 42;", {}), /did not produce a bindings hook/);
});
````

- [ ] **Run them one at a time and confirm they fail** (missing modules):

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/code-runtime-bindings.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/code-runtime-client.test.ts
````

- [ ] **Add the client loader.** Create `packages/site-runtime/src/preview/codeRuntime.ts`:

````ts
import { createRuntimeRequire, runtimeCn } from "./codeRuntimeModules";

export interface RuntimeElementBindings {
  readonly visible?: boolean;
  readonly text?: string;
  readonly props?: Readonly<Record<string, unknown>>;
}
export type RuntimeBindingsMap = Readonly<Record<string, RuntimeElementBindings>>;
export type CompiledBindingsHook = () => RuntimeBindingsMap;

const CACHE_LIMIT = 32;
const factoryCache = new Map<string, CompiledBindingsHook>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toElementBindings(value: unknown): RuntimeElementBindings | null {
  if (!isRecord(value)) return null;
  return {
    ...(typeof value.visible === "boolean" ? { visible: value.visible } : {}),
    ...(typeof value.text === "string" ? { text: value.text } : {}),
    ...(isRecord(value.props) ? { props: value.props } : {}),
  };
}

function toBindingsMap(value: unknown): RuntimeBindingsMap {
  if (!isRecord(value)) throw new Error("Compiled page code did not return a bindings object.");
  const out: Record<string, RuntimeElementBindings> = {};
  for (const [id, entry] of Object.entries(value)) {
    const bindings = toElementBindings(entry);
    if (bindings) out[id] = bindings;
  }
  return out;
}

function cacheKey(compiledJs: string, themeTokens: Readonly<Record<string, unknown>>): string {
  return `${JSON.stringify(themeTokens)}\x00${compiledJs}`;
}

/** Number of loaded factories kept; exported for tests. */
export function compiledFactoryCacheSize(): number {
  return factoryCache.size;
}

/**
 * Turns compiled page code into the hook that computes element bindings.
 * Returns null on the server or for empty code; throws when the code fails to load.
 */
export function loadCompiledBindingsHook(
  compiledJs: string,
  themeTokens: Readonly<Record<string, unknown>>,
): CompiledBindingsHook | null {
  if (typeof window === "undefined" || !compiledJs.trim()) return null;
  const key = cacheKey(compiledJs, themeTokens);
  const cached = factoryCache.get(key);
  if (cached) {
    factoryCache.delete(key);
    factoryCache.set(key, cached);
    return cached;
  }
  const factory = new Function("__require", "__cn", compiledJs);
  const produced: unknown = factory(createRuntimeRequire(themeTokens), runtimeCn);
  if (typeof produced !== "function") {
    throw new Error("Compiled page code did not produce a bindings hook.");
  }
  const hook: CompiledBindingsHook = () => toBindingsMap(produced());
  factoryCache.set(key, hook);
  if (factoryCache.size > CACHE_LIMIT) {
    const oldest = factoryCache.keys().next();
    if (!oldest.done) factoryCache.delete(oldest.value);
  }
  return hook;
}
````

- [ ] **Add the safe prop merge.** Create `packages/site-runtime/src/preview/runtimeElementProps.ts`:

````ts
import type { CSSProperties } from "react";
import type { ViewRootProps } from "../elements/view-props";
import type { EditorElement } from "../types/global.type";
import { runtimeCn } from "./codeRuntimeModules";

const EVENT_KEYS: ReadonlySet<string> = new Set([
  "onClick", "onDoubleClick", "onChange", "onInput", "onSubmit", "onFocus", "onBlur",
  "onKeyDown", "onKeyUp", "onMouseEnter", "onMouseLeave", "onPointerDown", "onPointerUp",
]);

const ATTRIBUTE_KEYS: ReadonlySet<string> = new Set([
  "disabled", "value", "defaultValue", "checked", "defaultChecked", "placeholder", "href", "target",
  "rel", "src", "alt", "title", "type", "name", "role", "tabIndex", "readOnly", "required",
  "min", "max", "step", "rows", "cols",
]);

const BLOCKED_KEYS: ReadonlySet<string> = new Set([
  "dangerouslySetInnerHTML", "innerHTML", "outerHTML", "__proto__", "constructor", "prototype",
  "id", "data-element-id",
]);

const URL_KEYS: ReadonlySet<string> = new Set(["href", "src"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStyle(value: unknown): value is CSSProperties {
  return isRecord(value) && Object.values(value).every((v) => typeof v === "string" || typeof v === "number" || v === undefined);
}

function isPrimitiveAttribute(value: unknown): value is string | number | boolean {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

/** Browsers drop ASCII whitespace and control characters before reading a URL scheme. */
function isScriptUrl(value: string): boolean {
  // oxlint-disable-next-line no-control-regex -- stripping control characters is the point
  return /^javascript:/i.test(value.replace(/[\x00-\x20]/g, ""));
}

const HTML_CONTENT_TYPES: ReadonlySet<string> = new Set([
  "Text", "Span", "Label", "Heading", "Blockquote", "Button", "Link",
]);

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * The element with code-bound text as its content. Views that render content
 * as HTML get it escaped, so the text shows as written, like a JSX text child.
 */
export function applyRuntimeText(element: EditorElement, text: string): EditorElement {
  return { ...element, content: HTML_CONTENT_TYPES.has(element.type) ? escapeHtml(text) : text };
}

/** Applies code-bound props to an element's root props, keeping only safe keys and values. */
export function mergeRuntimeElementProps(
  rootProps: ViewRootProps,
  bindingProps: Readonly<Record<string, unknown>> | undefined,
): ViewRootProps {
  if (!bindingProps) return rootProps;
  const out: ViewRootProps = { ...rootProps };
  for (const [key, value] of Object.entries(bindingProps)) {
    if (BLOCKED_KEYS.has(key)) continue;
    if (key === "className") {
      if (typeof value === "string") out.className = runtimeCn(rootProps.className, value);
    } else if (key === "style") {
      if (isStyle(value)) out.style = { ...(isStyle(rootProps.style) ? rootProps.style : {}), ...value };
    } else if (EVENT_KEYS.has(key)) {
      if (typeof value === "function") out[key] = value;
    } else if (ATTRIBUTE_KEYS.has(key) || key.startsWith("aria-") || key.startsWith("data-")) {
      if (!isPrimitiveAttribute(value)) continue;
      if (URL_KEYS.has(key) && typeof value === "string" && isScriptUrl(value)) continue;
      out[key] = value;
    }
  }
  return out;
}
````

- [ ] **Add the bindings context.** Create `packages/site-runtime/src/preview/CodeBindingsContext.tsx`:

````tsx
import React, { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { CompiledBindingsHook, RuntimeBindingsMap, RuntimeElementBindings } from "./codeRuntime";

const EMPTY_BINDINGS: RuntimeBindingsMap = {};

interface BindingsStore {
  get(): RuntimeBindingsMap;
  set(next: RuntimeBindingsMap): void;
  subscribe(listener: () => void): () => void;
}

function createBindingsStore(): BindingsStore {
  let current = EMPTY_BINDINGS;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set(next) {
      if (next === current) return;
      current = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const CodeBindingsContext = createContext<BindingsStore | null>(null);

const noSubscription = (): (() => void) => () => {};

/** The live code bindings for one element; undefined during SSR, before the runtime loads, or without page code. */
export function useElementCodeBindings(elementId: string): RuntimeElementBindings | undefined {
  const store = useContext(CodeBindingsContext);
  return useSyncExternalStore(
    store ? store.subscribe : noSubscription,
    () => store?.get()[elementId],
    () => undefined,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Flat primitive entries of the project's styles, exposed to page code as `@/theme`. */
export function readThemeTokens(theme: unknown): Readonly<Record<string, string | number | boolean>> {
  const tokens: Record<string, string | number | boolean> = {};
  if (!isRecord(theme)) return tokens;
  for (const [key, value] of Object.entries(theme)) {
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") tokens[key] = value;
  }
  return tokens;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface BoundaryProps {
  readonly onError: (error: unknown) => void;
  readonly children: React.ReactNode;
}

interface BoundaryState {
  readonly failed: boolean;
}

/** Contains a failure of the page code; the static page keeps rendering beside it. */
export class CodeRuntimeErrorBoundary extends React.Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    this.props.onError(error);
  }

  override render(): React.ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

const bannerStyle: React.CSSProperties = {
  position: "fixed",
  right: 16,
  bottom: 16,
  zIndex: 2147483000,
  maxWidth: 360,
  display: "flex",
  gap: 8,
  alignItems: "flex-start",
  padding: "8px 12px",
  borderRadius: 6,
  border: "1px solid #fca5a5",
  background: "#fef2f2",
  color: "#991b1b",
  font: "12px/1.4 ui-sans-serif, system-ui, sans-serif",
  boxShadow: "0 4px 12px rgba(0,0,0,0.12)",
};

const dismissStyle: React.CSSProperties = {
  border: 0,
  background: "transparent",
  color: "inherit",
  cursor: "pointer",
  font: "inherit",
  padding: 0,
};

function CodeRuntimeErrorBanner({ message, onDismiss }: {
  readonly message: string;
  readonly onDismiss: () => void;
}): React.JSX.Element {
  return (
    <div role="alert" data-code-runtime-error="" style={bannerStyle}>
      <p style={{ margin: 0, flex: 1 }}>
        <strong>Page code error: </strong>
        {message}
      </p>
      <button type="button" aria-label="Dismiss page code error" style={dismissStyle} onClick={onDismiss}>
        ×
      </button>
    </div>
  );
}

function CodeBindingsRunner({ run, store }: {
  readonly run: CompiledBindingsHook;
  readonly store: BindingsStore;
}): null {
  const bindings = run();
  useEffect(() => {
    store.set(bindings);
  });
  useEffect(() => () => store.set(EMPTY_BINDINGS), [store]);
  return null;
}

export interface CodeBindingsProviderProps {
  readonly pageId: string;
  readonly compiledJs?: string;
  readonly theme?: unknown;
  readonly isPreview: boolean;
  readonly children?: React.ReactNode;
}

interface LoadedHook {
  readonly key: string;
  readonly run: CompiledBindingsHook;
}

interface RuntimeFailure {
  readonly key: string;
  readonly message: string;
}

/**
 * Runs the page's compiled code on the client and feeds its bindings to
 * PreviewElementLoader. The page tree renders the same on the server and on
 * the first client render; the runner is a sibling, so it never remounts it.
 */
export function CodeBindingsProvider({
  pageId,
  compiledJs,
  theme,
  isPreview,
  children,
}: CodeBindingsProviderProps): React.JSX.Element {
  const store = useMemo(() => createBindingsStore(), []);
  const themeTokens = useMemo(() => readThemeTokens(theme), [theme]);
  const code = compiledJs?.trim() ? compiledJs : "";
  const runKey = `${pageId}:${code}`;
  const [loaded, setLoaded] = useState<LoadedHook | null>(null);
  const [failure, setFailure] = useState<RuntimeFailure | null>(null);

  const report = useMemo(
    () => (key: string, error: unknown): void => {
      store.set(EMPTY_BINDINGS);
      if (isPreview) setFailure({ key, message: errorMessage(error) });
      else console.error("[code-runtime] page code failed; showing the static page.", error);
    },
    [isPreview, store],
  );

  useEffect(() => {
    store.set(EMPTY_BINDINGS);
    if (!code) return;
    let cancelled = false;
    import("./codeRuntime").then(
      (runtime) => {
        if (cancelled) return;
        try {
          const run = runtime.loadCompiledBindingsHook(code, themeTokens);
          if (run) setLoaded({ key: runKey, run });
        } catch (error) {
          report(runKey, error);
        }
      },
      (error: unknown) => {
        if (!cancelled) report(runKey, error);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [code, runKey, report, store, themeTokens]);

  return (
    <CodeBindingsContext.Provider value={store}>
      {children}
      {loaded && loaded.key === runKey ? (
        <CodeRuntimeErrorBoundary key={runKey} onError={(error) => report(runKey, error)}>
          <CodeBindingsRunner run={loaded.run} store={store} />
        </CodeRuntimeErrorBoundary>
      ) : null}
      {failure && failure.key === runKey ? (
        <CodeRuntimeErrorBanner message={failure.message} onDismiss={() => setFailure(null)} />
      ) : null}
    </CodeBindingsContext.Provider>
  );
}
````

- [ ] **Apply bindings in the element loader.** Edit `packages/site-runtime/src/preview/PreviewElementLoader.tsx` as in this diff. It applies with `git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 apply`, or you can make the same edits by hand:

````diff
diff --git a/packages/site-runtime/src/preview/PreviewElementLoader.tsx b/packages/site-runtime/src/preview/PreviewElementLoader.tsx
index 351f0f6..d9d5181 100644
--- a/packages/site-runtime/src/preview/PreviewElementLoader.tsx
+++ b/packages/site-runtime/src/preview/PreviewElementLoader.tsx
@@ -10,6 +10,8 @@ import {
   shouldRenderForAuthVisibility,
 } from "../lib/site-auth";
 import { PreviewCMSCollection, PreviewCMSItem } from "./PreviewCMSContent";
+import { useElementCodeBindings } from "./CodeBindingsContext";
+import { applyRuntimeText, mergeRuntimeElementProps } from "./runtimeElementProps";
 
 const MissingComponentContext = createContext(false);
 
@@ -21,22 +23,25 @@ interface PreviewElementLoaderProps {
   data?: Record<string, unknown>;
 }
 
-function PreviewElement({ element, data, draggableRoot }: {
+function PreviewElement({ element: sourceElement, data, draggableRoot }: {
   element: EditorElement;
   data?: Record<string, unknown>;
   draggableRoot?: boolean;
 }) {
   const showMissing = useContext(MissingComponentContext);
   const siteNav = useSiteNavigationOptional();
+  const binding = useElementCodeBindings(sourceElement.id);
   if (
     siteNav &&
     !shouldRenderForAuthVisibility(
-      readElementAuthVisibility(element.settings),
+      readElementAuthVisibility(sourceElement.settings),
       Boolean(siteNav.user),
     )
   ) {
     return null;
   }
+  if (binding?.visible === false) return null;
+  const element = binding?.text !== undefined ? applyRuntimeText(sourceElement, binding.text) : sourceElement;
   if (isMissingComponent(element)) {
     return showMissing ? <div data-element-id={element.id} draggable={draggableRoot} className="min-h-10 rounded border border-dashed border-border bg-muted px-2 py-1.5 text-xs text-muted-foreground">Missing component</div> : null;
   }
@@ -44,13 +49,16 @@ function PreviewElement({ element, data, draggableRoot }: {
   const View = getView(element.type);
   if (!View) return null;
   const safeStyles = elementUtils.getSafeStyles(element);
-  const rootProps = {
-    id: element.id,
-    "data-element-id": element.id,
-    className: element.tailwindStyles,
-    style: Object.keys(safeStyles).length > 0 ? safeStyles : undefined,
-    draggable: draggableRoot,
-  };
+  const rootProps = mergeRuntimeElementProps(
+    {
+      id: element.id,
+      "data-element-id": element.id,
+      className: element.tailwindStyles,
+      style: Object.keys(safeStyles).length > 0 ? safeStyles : undefined,
+      draggable: draggableRoot,
+    },
+    binding?.props,
+  );
   const props = { rootProps, mode: "preview" as const };
 
   const renderElements = (
````

- [ ] **Run the tests one at a time and confirm they pass.** Expect bindings 5/5 and client 4/4, with the boundaries and existing preview tests still green:

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/code-runtime-bindings.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/code-runtime-client.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/architecture-boundaries.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/preview-data.test.ts
````

- [ ] **Run the gates.** Run each command one at a time, and expect no new errors or warnings.

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2
bunx tsc --noEmit -p . 2>&1 | grep -v -E "tests/(code-editing|element-label|select-layer-menu).test.ts"
(cd packages/site-runtime && bun run typecheck)
(cd apps/editor && bun run typecheck)
(cd apps/sites && bun run typecheck)
````

- [ ] **Lint:** `cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && bunx oxlint packages/site-runtime/src/preview/codeRuntime.ts packages/site-runtime/src/preview/runtimeElementProps.ts packages/site-runtime/src/preview/CodeBindingsContext.tsx packages/site-runtime/src/preview/PreviewElementLoader.tsx`. The `static-components` warning at PreviewElementLoader line 90 was there before this change.

- [ ] **Commit.**

````bash
git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 add packages/site-runtime/src/preview/codeRuntime.ts packages/site-runtime/src/preview/runtimeElementProps.ts packages/site-runtime/src/preview/CodeBindingsContext.tsx packages/site-runtime/src/preview/PreviewElementLoader.tsx tests/code-runtime-bindings.test.ts tests/code-runtime-client.test.ts
git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 commit -m "feat(site-runtime): run compiled page bindings on the client" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
````

## Task 5: Mount the provider in `SitePageView` (Preview and the live site)

**Files:**
- Modify: `packages/site-runtime/src/preview/SitePageView.tsx`

**Interfaces:** none new. `SitePageView` passes these to `CodeBindingsProvider`:
- `readPersistedCodePreamble(page.codePreamble)?.compiledJs`, memoized on `page.codePreamble`
- `project.styles`
- `isPreview: mode.kind === "preview"`

**Note on TDD:** this task is pure wiring. What it renders is already covered by `tests/code-runtime-client.test.ts` from Task 4, which mounts `CodeBindingsProvider` around `PreviewElementLoader` exactly as this task does. The check here is that the props typecheck and the existing site tests stay green. No unit test renders `SitePageView` directly. Adding one would need the full site data harness, and this plan does not build it.

- [ ] **Prove the gap exists.** `git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 grep -n "CodeBindingsProvider" -- packages/site-runtime/src/preview/SitePageView.tsx` prints nothing.
- [ ] **Mount the provider.** Edit `packages/site-runtime/src/preview/SitePageView.tsx` as in this diff. It applies with `git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 apply`, or you can make the same edits by hand:

````diff
diff --git a/packages/site-runtime/src/preview/SitePageView.tsx b/packages/site-runtime/src/preview/SitePageView.tsx
index abb6cea..42464bc 100644
--- a/packages/site-runtime/src/preview/SitePageView.tsx
+++ b/packages/site-runtime/src/preview/SitePageView.tsx
@@ -4,6 +4,8 @@ import { useScrollReveal } from "./useScrollReveal";
 import { sanitizeProjectCss } from "../projects/project-css";
 import { compileElementStylesCss } from "../elements/lib/compileElementStylesCss";
 import PreviewElementLoader from "./PreviewElementLoader";
+import { CodeBindingsProvider } from "./CodeBindingsContext";
+import { readPersistedCodePreamble } from "./codeRuntimeContract";
 import { InteractionHost } from "../interactions/components/InteractionHost";
 import { mergedLogic, snapshotFromServer } from "../interactions/logicSnapshot";
 import {
@@ -66,6 +68,10 @@ export function SitePageView({
     user,
   } = data;
   const projectId = project.id ?? "";
+  const compiledJs = useMemo(
+    () => readPersistedCodePreamble(page.codePreamble)?.compiledJs,
+    [page.codePreamble],
+  );
 
   const previewQuery =
     mode.kind === "preview" && projectId
@@ -257,7 +263,14 @@ export function SitePageView({
               </p>
             </div>
           ) : (
-            <PreviewElementLoader elements={elements} data={pageRootData} />
+            <CodeBindingsProvider
+              pageId={page.id}
+              compiledJs={compiledJs}
+              theme={project.styles}
+              isPreview={mode.kind === "preview"}
+            >
+              <PreviewElementLoader elements={elements} data={pageRootData} />
+            </CodeBindingsProvider>
           )}
         </InteractionHost>
       </div>
````

- [ ] **Run the existing site tests one at a time and confirm they pass:**

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/preview-data.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/site-routing.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/site-auth.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/code-runtime-client.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/architecture-boundaries.test.ts
````

- [ ] **Run the gates.** Run each command one at a time, and expect no new errors or warnings.

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2
bunx tsc --noEmit -p . 2>&1 | grep -v -E "tests/(code-editing|element-label|select-layer-menu).test.ts"
(cd packages/site-runtime && bun run typecheck)
(cd apps/editor && bun run typecheck)
(cd apps/sites && bun run typecheck)
````

- [ ] **Commit.**

````bash
git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 add packages/site-runtime/src/preview/SitePageView.tsx
git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 commit -m "feat(site-runtime): run page code on Preview and the live site" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
````

## Task 6: Editor persistence helpers and the ordered save

**Files:**
- Create: `apps/editor/src/features/editor/lib/code/runtimePersistence.ts`
- Create: `apps/editor/src/features/editor/services/code-runtime.service.ts`
- Test: `tests/code-runtime-persistence.test.ts`
- Test: `tests/code-runtime-page-api.test.ts` (extended)

**Interfaces:**
- `toPersistedCodePreamble(preamble: Preamble, compiledJs: string): PersistedCodePreamble | null`
- `readPageCodePreamble(pages, pageId): PersistedCodePreamble | null | undefined`
- `resolveInitialPreamble(persisted, readStored: () => Preamble): Preamble`
- `sameCodePreamble(current, next): boolean`
- `withPageCodePreamble(pages, pageId, codePreamble): Page[] | undefined`
- `runtimeCompileDiagnostic(error: string): CodeDiagnostic`
- `savePageCodePreamble(queryClient: QueryClient, projectId: string, pageId: string, codePreamble: PersistedCodePreamble | null): Promise<void>`

- [ ] **Write the failing tests.** Create `tests/code-runtime-persistence.test.ts`:

````ts
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "../apps/editor/src/features/pages";
import {
  readPageCodePreamble,
  resolveInitialPreamble,
  runtimeCompileDiagnostic,
  sameCodePreamble,
  toPersistedCodePreamble,
  withPageCodePreamble,
} from "../apps/editor/src/features/editor/lib/code/runtimePersistence";

const stored = { imports: "import { useState } from \"react\";", top: "", body: "const [a] = useState(1);" };
const persisted = { version: 1, imports: "", top: "const x = 1;", body: "", compiledJs: "return function useCompiledPageBindings() { return {}; };" };

function page(id: string, extra: Partial<Page> = {}): Page {
  return {
    Id: id, Name: id, Type: "sp", Styles: null, ProjectId: "p",
    CreatedAt: new Date(0), UpdatedAt: new Date(0), DeletedAt: null, ...extra,
  };
}

test("toPersistedCodePreamble stores version 1 and clears to null when there is nothing to run", () => {
  assert.equal(toPersistedCodePreamble({ imports: " ", top: "", body: "\n" }, ""), null);
  assert.deepEqual(toPersistedCodePreamble(stored, ""), { version: 1, ...stored });
  assert.deepEqual(toPersistedCodePreamble({ imports: "", top: "", body: "" }, "js"), {
    version: 1, imports: "", top: "", body: "", compiledJs: "js",
  });
});

test("the server preamble wins; the browser copy is used only when the server has none", () => {
  const readStored = () => stored;
  assert.deepEqual(resolveInitialPreamble(persisted, readStored), { imports: "", top: "const x = 1;", body: "" });
  assert.deepEqual(resolveInitialPreamble(null, readStored), { imports: "", top: "", body: "" });
  assert.deepEqual(resolveInitialPreamble(undefined, readStored), stored);
});

test("readPageCodePreamble and withPageCodePreamble work on the pages cache", () => {
  const pages = [page("a", { CodePreamble: persisted }), page("b")];
  assert.deepEqual(readPageCodePreamble(pages, "a"), persisted);
  assert.equal(readPageCodePreamble(pages, "b"), undefined);
  assert.equal(readPageCodePreamble(pages, undefined), undefined);
  assert.equal(readPageCodePreamble(undefined, "a"), undefined);
  const next = withPageCodePreamble(pages, "b", null);
  assert.equal(next?.[1].CodePreamble, null);
  assert.equal(next?.[0], pages[0], "other pages are kept as they are");
  assert.equal(withPageCodePreamble(undefined, "a", null), undefined);
});

test("sameCodePreamble treats a missing preamble as null", () => {
  assert.equal(sameCodePreamble(undefined, null), true);
  assert.equal(sameCodePreamble({ ...persisted }, persisted), true);
  assert.equal(sameCodePreamble(persisted, { ...persisted, compiledJs: "other" }), false);
  assert.equal(sameCodePreamble(undefined, persisted), false);
});

test("runtimeCompileDiagnostic marks line 1 and keeps the section in the message", () => {
  assert.deepEqual(runtimeCompileDiagnostic("body (line 2): Unexpected token"), {
    message: "This code cannot run live: body (line 2): Unexpected token",
    line: 1, column: 1, endLine: 1, endColumn: 2,
  });
});
````

Then extend `tests/code-runtime-page-api.test.ts` in two places.

First, below the `updateProjectPage` import line, add:

````ts
const { savePageCodePreamble } = await import("../apps/editor/src/features/editor/services/code-runtime.service");
const { projectKeys } = await import("../apps/editor/src/features/projects/hooks/useProjects");
const { QueryClient } = await import("@tanstack/react-query");
````

Second, append at the end of the file:

````ts
test("savePageCodePreamble updates the pages cache at once and sends saves for a page in order", async () => {
  const queryClient = new QueryClient();
  const cached = mapApiPageToPage(API_PAGE);
  queryClient.setQueryData(projectKeys.pages("p1"), [cached]);
  const first = { ...PREAMBLE, body: "first" };
  const second = { ...PREAMBLE, body: "second" };
  const saving = [
    savePageCodePreamble(queryClient, "p1", "pg1", first),
    savePageCodePreamble(queryClient, "p1", "pg1", second),
  ];
  const pages = queryClient.getQueryData<{ CodePreamble?: unknown }[]>(projectKeys.pages("p1"));
  assert.deepEqual(pages?.[0].CodePreamble, second);
  await Promise.all(saving);
  assert.deepEqual(bodies, [{ codePreamble: first }, { codePreamble: second }]);
});

test("a failed save refetches the pages so the cache does not claim it was saved", async () => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(projectKeys.pages("p1"), [mapApiPageToPage(API_PAGE)]);
  globalThis.fetch = (async () => Response.json({ error: "nope" }, { status: 500 })) as typeof fetch;
  const realError = console.error;
  console.error = () => {};
  try {
    await assert.rejects(savePageCodePreamble(queryClient, "p1", "pg1", PREAMBLE));
  } finally {
    console.error = realError;
  }
  assert.equal(queryClient.getQueryState(projectKeys.pages("p1"))?.isInvalidated, true);
});
````

- [ ] **Run them one at a time and confirm they fail** (missing modules):

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/code-runtime-persistence.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/code-runtime-page-api.test.ts
````

- [ ] **Add the persistence helpers.** Create `apps/editor/src/features/editor/lib/code/runtimePersistence.ts`:

````ts
import { isEqual } from "lodash-es";
import type { PersistedCodePreamble } from "@webbuilder/site-runtime/types/site";
import { CODE_PREAMBLE_VERSION } from "@webbuilder/site-runtime/preview/codeRuntimeContract";
import type { Page } from "@/features/pages";
import { emptyPreamble, isEmptyPreamble, type Preamble } from "./customCode";
import type { CodeDiagnostic } from "./parseCode";

/** What the server stores for a page: the preamble and its compiled bindings, or null when there is neither. */
export function toPersistedCodePreamble(preamble: Preamble, compiledJs: string): PersistedCodePreamble | null {
  if (isEmptyPreamble(preamble) && !compiledJs) return null;
  return {
    version: CODE_PREAMBLE_VERSION,
    imports: preamble.imports,
    top: preamble.top,
    body: preamble.body,
    ...(compiledJs ? { compiledJs } : {}),
  };
}

/** The page's stored code from the pages cache; undefined when the page or its code is not known. */
export function readPageCodePreamble(
  pages: readonly Page[] | undefined,
  pageId: string | undefined,
): PersistedCodePreamble | null | undefined {
  if (!pageId) return undefined;
  return pages?.find((page) => page.Id === pageId)?.CodePreamble;
}

/** The server's preamble when it has one for the page, otherwise the copy kept in this browser. */
export function resolveInitialPreamble(
  persisted: PersistedCodePreamble | null | undefined,
  readStored: () => Preamble,
): Preamble {
  if (persisted === undefined) return readStored();
  if (persisted === null) return emptyPreamble();
  return { imports: persisted.imports, top: persisted.top, body: persisted.body };
}

/** True when saving next would not change what the server has. */
export function sameCodePreamble(
  current: PersistedCodePreamble | null | undefined,
  next: PersistedCodePreamble | null,
): boolean {
  return isEqual(current ?? null, next);
}

/** The pages cache with one page's code replaced. */
export function withPageCodePreamble(
  pages: Page[] | undefined,
  pageId: string,
  codePreamble: PersistedCodePreamble | null,
): Page[] | undefined {
  return pages?.map((page) => (page.Id === pageId ? { ...page, CodePreamble: codePreamble } : page));
}

/** A Monaco marker for code that parsed but cannot run live. Section lines differ from editor lines, so it sits on line 1. */
export function runtimeCompileDiagnostic(error: string): CodeDiagnostic {
  return { message: `This code cannot run live: ${error}`, line: 1, column: 1, endLine: 1, endColumn: 2 };
}
````

- [ ] **Add the ordered save.** Create `apps/editor/src/features/editor/services/code-runtime.service.ts`:

````ts
import type { QueryClient } from "@tanstack/react-query";
import type { PersistedCodePreamble } from "@webbuilder/site-runtime/types/site";
import type { Page } from "@/features/pages";
import { updateProjectPage } from "@/features/projects/api/page.api";
import { projectKeys } from "@/features/projects/hooks/useProjects";
import { withPageCodePreamble } from "@/features/editor/lib/code/runtimePersistence";

const pendingSaves = new Map<string, Promise<void>>();

/**
 * Saves a page's code to the server and the pages cache. Saves for one page run
 * in order, so a slow earlier save cannot overwrite a later one.
 */
export function savePageCodePreamble(
  queryClient: QueryClient,
  projectId: string,
  pageId: string,
  codePreamble: PersistedCodePreamble | null,
): Promise<void> {
  queryClient.setQueryData<Page[]>(projectKeys.pages(projectId), (pages) =>
    withPageCodePreamble(pages, pageId, codePreamble),
  );
  const previous = pendingSaves.get(pageId) ?? Promise.resolve();
  const save = previous
    .catch(() => undefined)
    .then(async () => {
      await updateProjectPage({ data: { projectId, pageId, codePreamble } });
    })
    .catch((error: unknown) => {
      void queryClient.invalidateQueries({ queryKey: projectKeys.pages(projectId) });
      throw error;
    });
  pendingSaves.set(pageId, save);
  void save.then(
    () => clearPending(pageId, save),
    () => clearPending(pageId, save),
  );
  return save;
}

function clearPending(pageId: string, save: Promise<void>): void {
  if (pendingSaves.get(pageId) === save) pendingSaves.delete(pageId);
}
````

- [ ] **Run the tests one at a time and confirm they pass.** Expect persistence 5/5, page-api 5/5, and the boundaries still holding:

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/code-runtime-persistence.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/code-runtime-page-api.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/architecture-boundaries.test.ts
````

- [ ] **Run the gates.** Run each command one at a time, and expect no new errors or warnings.

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2
bunx tsc --noEmit -p . 2>&1 | grep -v -E "tests/(code-editing|element-label|select-layer-menu).test.ts"
(cd packages/site-runtime && bun run typecheck)
(cd apps/editor && bun run typecheck)
(cd apps/sites && bun run typecheck)
````

- [ ] **Commit.**

````bash
git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 add apps/editor/src/features/editor/lib/code/runtimePersistence.ts apps/editor/src/features/editor/services/code-runtime.service.ts tests/code-runtime-persistence.test.ts tests/code-runtime-page-api.test.ts
git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 commit -m "feat(editor): persist page code to the server in order" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
````

## Task 7: The code view loads the server preamble and saves on every apply

**Files:**
- Modify: `apps/editor/src/features/editor/hooks/useMonacoEditor.ts`

**Interfaces:**
- The hook's signature does not change.
- A new internal helper, `persistPageCode(activePageId, nextPreamble, nextElements): Promise<void>`, runs on each apply. That covers `applyCode`, both branches of `commitComponents`, and regenerate. It does four things:
  1. Saves to localStorage when the preamble changed.
  2. Compiles through a dynamic `import()` of `compileRuntime`.
  3. On a compile error, sets a line-1 marker and sends nothing.
  4. Otherwise saves to the server unless the result equals the cached copy.
- `useQueryClient()` moves above the preamble state, because the initial preamble now reads the pages cache.

**Note on TDD:** `useMonacoEditor` drives Monaco and has no unit harness in this repo. Every decision it makes is delegated to the pure helpers and the service from Task 6, which are tested there. Here, the typecheck shows the wiring is correct, and `tests/architecture-boundaries.test.ts` shows Babel stays behind the dynamic import. Do a manual check with the `try-editor-feature` skill:
1. Type `const [n, setN] = useState(0);` in the body.
2. Bind a button's `onClick`.
3. Open Preview and click the button.

- [ ] **Prove the gap exists.** `git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 grep -n "savePageCodePreamble" -- apps/editor/src/features/editor/hooks/useMonacoEditor.ts` prints nothing.
- [ ] **Wire up the hook.** Edit `apps/editor/src/features/editor/hooks/useMonacoEditor.ts` as in this diff. It applies with `git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 apply`, or you can make the same edits by hand:

````diff
--- a/apps/editor/src/features/editor/hooks/useMonacoEditor.ts
+++ b/apps/editor/src/features/editor/hooks/useMonacoEditor.ts
@@ -33,6 +33,14 @@
   type CatalogComponentInput,
 } from "@/features/editor/lib/code/catalog";
 import type { CodeDiagnostic } from "@/features/editor/lib/code/parseCode";
+import {
+  readPageCodePreamble,
+  resolveInitialPreamble,
+  runtimeCompileDiagnostic,
+  sameCodePreamble,
+  toPersistedCodePreamble,
+} from "@/features/editor/lib/code/runtimePersistence";
+import { savePageCodePreamble } from "@/features/editor/services/code-runtime.service";
 import { useEditorFlagsOptional } from "@/features/editor/components/context/EditorFlagsContext";
 import { useActiveLogic } from "@/features/interactions/logic-hooks";
 import type { Page } from "@/features/pages";
@@ -109,15 +117,28 @@
   const pageMetaRef = useRef(pageMeta);
   pageMetaRef.current = pageMeta;
 
-  // Imports and hooks the user wrote around the JSX; kept per page in this browser.
-  const [preamble, setPreamble] = useState<Preamble>(() => readStoredPreamble(pageId));
+  const queryClient = useQueryClient();
+
+  // Imports and hooks the user wrote around the JSX: the server's copy, else the one kept in this browser.
+  const readInitialPreamble = useCallback(
+    (id: string | undefined): Preamble =>
+      resolveInitialPreamble(
+        readPageCodePreamble(
+          projectId ? queryClient.getQueryData<Page[]>(projectKeys.pages(projectId)) : undefined,
+          id,
+        ),
+        () => readStoredPreamble(id),
+      ),
+    [projectId, queryClient],
+  );
+  const [preamble, setPreamble] = useState<Preamble>(() => readInitialPreamble(pageId));
   const preambleRef = useRef(preamble);
   preambleRef.current = preamble;
   useEffect(() => {
     forceApplyTargetRef.current = null;
     updatePendingComponentNames([]);
-    setPreamble(readStoredPreamble(pageId));
-  }, [pageId, updatePendingComponentNames]);
+    setPreamble(readInitialPreamble(pageId));
+  }, [pageId, readInitialPreamble, updatePendingComponentNames]);
   const replaceTree = useReplaceTree();
   const monacoRef = useRef<Monaco | null>(null);
   const applyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
@@ -131,8 +152,6 @@
   const lastAppliedCodeRef = useRef<string | null>(null);
   const pendingCodeRef = useRef<string | null>(null);
 
-  const queryClient = useQueryClient();
-
   const clearDiagnostics = useCallback(() => {
     const model = editorRef.current?.getModel();
     if (model && monacoRef.current) {
@@ -156,6 +175,42 @@
     ]);
   }, []);
 
+  /**
+   * Keeps the page's code in this browser right away and, once it compiles, on
+   * the server, so Preview and the live site run it. Code that cannot compile
+   * is marked in the editor and the server keeps its last good copy.
+   */
+  const persistPageCode = useCallback(
+    async (
+      activePageId: string | undefined,
+      nextPreamble: Preamble,
+      nextElements: readonly EditorElement[],
+    ): Promise<void> => {
+      if (!activePageId) return;
+      if (!isEqual(nextPreamble, preambleRef.current)) {
+        savePreamble(activePageId, nextPreamble);
+        setPreamble(nextPreamble);
+      }
+      try {
+        const { compilePageRuntime } = await import("@/features/editor/lib/code/compileRuntime");
+        const compiled = compilePageRuntime(nextPreamble, nextElements);
+        if (!compiled.ok) {
+          setDiagnosticMarker(runtimeCompileDiagnostic(compiled.error));
+          return;
+        }
+        if (!projectId) return;
+        const next = toPersistedCodePreamble(nextPreamble, compiled.compiledJs);
+        const pages = queryClient.getQueryData<Page[]>(projectKeys.pages(projectId));
+        if (sameCodePreamble(readPageCodePreamble(pages, activePageId), next)) return;
+        await savePageCodePreamble(queryClient, projectId, activePageId, next);
+      } catch (err: unknown) {
+        console.error("Failed to save the page code", err);
+        toast.error("Couldn't save the page code. Preview and the live site keep the last saved version.");
+      }
+    },
+    [projectId, queryClient, setDiagnosticMarker],
+  );
+
   const commitComponents = useCallback(async () => {
     if (!canEdit || isCommittingRef.current) return;
     if (applyTimerRef.current) {
@@ -184,10 +239,7 @@
     if (result.extractedComponents.length === 0) {
       clearDiagnostics();
       updatePendingComponentNames([]);
-      if (!isEqual(result.preamble, preambleRef.current)) {
-        savePreamble(activePageId, result.preamble);
-        setPreamble(result.preamble);
-      }
+      void persistPageCode(activePageId, result.preamble, result.elements);
       if (diffTrees(elementsRef.current, result.elements).length > 0) {
         replaceTree(result.elements);
       }
@@ -242,10 +294,7 @@
 
       clearDiagnostics();
       updatePendingComponentNames([]);
-      if (!isEqual(result.preamble, preambleRef.current)) {
-        savePreamble(activePageId, result.preamble);
-        setPreamble(result.preamble);
-      }
+      void persistPageCode(activePageId, result.preamble, boundElements);
       if (createdMasters.length > 0) {
         forceApplyTargetRef.current = boundElements;
       }
@@ -267,6 +316,7 @@
     clearDiagnostics,
     getToken,
     permissions.canCreatePages,
+    persistPageCode,
     projectId,
     queryClient,
     replaceTree,
@@ -460,10 +510,7 @@
     clearDiagnostics();
     updatePendingComponentNames(result.pendingComponentNames);
     // Code around the JSX (imports, hooks) is kept for the page so regenerating keeps it.
-    if (!isEqual(result.preamble, preambleRef.current)) {
-      savePreamble(activePageId, result.preamble);
-      setPreamble(result.preamble);
-    }
+    void persistPageCode(activePageId, result.preamble, result.elements);
     if (diffTrees(elementsRef.current, result.elements).length === 0) return;
     replaceTree(result.elements);
   };
````

- [ ] **Run the related tests one at a time and confirm they pass:**

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/code-runtime-persistence.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/architecture-boundaries.test.ts
````

- [ ] **Run the gates.** Run each command one at a time, and expect no new errors or warnings.

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2
bunx tsc --noEmit -p . 2>&1 | grep -v -E "tests/(code-editing|element-label|select-layer-menu).test.ts"
(cd packages/site-runtime && bun run typecheck)
(cd apps/editor && bun run typecheck)
(cd apps/sites && bun run typecheck)
````

- [ ] **Lint:** `cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && bunx oxlint apps/editor/src/features/editor/hooks/useMonacoEditor.ts`. Expect the same warning count as before the change. Combined with AgentHost.tsx, both before and after give 13.

- [ ] **Commit.**

````bash
git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 add apps/editor/src/features/editor/hooks/useMonacoEditor.ts
git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 commit -m "feat(editor): load and save page code from the code view" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
````

## Task 8: The CLI agent saves compiled code and reports code that cannot run

**Files:**
- Modify: `apps/editor/src/features/agent/executor.ts`
- Modify: `apps/editor/src/features/agent/AgentHost.tsx`
- Test: `tests/agent-executor.test.ts` (extended)

**Interfaces:**
- A new optional member on `AgentHost`: `persistCodeRuntime?(pageId: string, codePreamble: PersistedCodePreamble | null): void`.
- `applyCodeToOpenPage`'s ok result gains `runtimeError?: string`.
- The `write_file` and `set_code` results gain `runtimeWarning?: string`, worded "The code was applied but cannot run live: …".

- [ ] **Write the failing test.** Append to `tests/agent-executor.test.ts`. It reuses that file's existing `host()`, `req()`, `PAGE` and `createExecutor`:

````ts

test("set_code saves the compiled page code so it runs live, and reports code that cannot run", async () => {
  const saved: { pageId: string; codePreamble: unknown }[] = [];
  const { h } = host({ persistCodeRuntime: (pageId, codePreamble) => saved.push({ pageId, codePreamble }) });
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
  const persisted = saved[0].codePreamble as { version: number; body: string; compiledJs?: string };
  assert.equal(persisted.version, 1);
  assert.equal(persisted.body, "const [count, setCount] = useState(0);");
  assert.match(persisted.compiledJs ?? "", /useCompiledPageBindings/);
  assert.equal(JSON.stringify(out).includes("runtimeWarning"), false);

  const broken = code.replace('import { useState } from "react";', 'import { useState } from "react";\nimport fs from "fs";');
  const warned = await createExecutor(h)(req("set_code", { code: broken }));
  assert.equal(warned.ok, true, JSON.stringify(warned));
  assert.match(JSON.stringify(warned), /The code was applied but cannot run live: imports \(line 2\)/);
  assert.equal(saved.length, 1, "code that cannot run is not saved");
});
````

- [ ] **Run it and confirm it fails.** Expect `saved.length` 0 instead of 1, and a typecheck error because `persistCodeRuntime` is not on `AgentHost`:

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/agent-executor.test.ts
````

- [ ] **Compile and persist in the executor.** Edit `apps/editor/src/features/agent/executor.ts` as in this diff. It applies with `git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 apply`, or you can make the same edits by hand:

````diff
diff --git a/apps/editor/src/features/agent/executor.ts b/apps/editor/src/features/agent/executor.ts
index 309a80b..e3c84ef 100644
--- a/apps/editor/src/features/agent/executor.ts
+++ b/apps/editor/src/features/agent/executor.ts
@@ -16,6 +16,9 @@ import {
   parseCode,
 } from "@/features/editor/lib/code/parseCode";
 import type { Preamble } from "@/features/editor/lib/code/customCode";
+import { compilePageRuntime } from "@/features/editor/lib/code/compileRuntime";
+import { toPersistedCodePreamble } from "@/features/editor/lib/code/runtimePersistence";
+import type { PersistedCodePreamble } from "@webbuilder/site-runtime/types/site";
 import { generateThemeFile, parseThemeFile } from "@/features/editor/lib/workspace/themeFile";
 import {
   buildVirtualFileTree,
@@ -110,6 +113,8 @@ export interface AgentHost {
   generateCode(): Promise<string>;
   getPreamble(): Preamble;
   setPreamble(next: Preamble): void;
+  /** Saves the page's compiled code to the server so Preview and the live site run it; null clears it. */
+  persistCodeRuntime?(pageId: string, codePreamble: PersistedCodePreamble | null): void;
   /** After a successful write: for the toast and the status badge. */
   notifyChanged(summary: string): void;
 }
@@ -123,6 +128,11 @@ const REMEMBER = 50;
 
 const error = (code: string, message: string, issues?: { path: string; message: string }[]): AgentOutcome => ({ ok: false, error: { code, message, ...(issues && { issues }) } });
 
+/** Tells the CLI that applied code will not run live, and why. */
+function runtimeWarning(runtimeError: string | undefined): { runtimeWarning?: string } {
+  return runtimeError ? { runtimeWarning: `The code was applied but cannot run live: ${runtimeError}` } : {};
+}
+
 function toRecord(value: unknown): Record<string, unknown> {
   if (typeof value !== "object" || value === null || Array.isArray(value)) {
     return {};
@@ -332,7 +342,7 @@ export function createExecutor(host: AgentHost): (req: AgentRequest) => Promise<
     code: string,
     isCompPageOverride?: boolean,
   ): Promise<
-    | { readonly ok: true; readonly createdComponents: readonly string[] }
+    | { readonly ok: true; readonly createdComponents: readonly string[]; readonly runtimeError?: string }
     | { readonly ok: false; readonly outcome: AgentOutcome }
   > {
     if (!code) {
@@ -415,7 +425,13 @@ export function createExecutor(host: AgentHost): (req: AgentRequest) => Promise<
       host.replaceTree(finalElements);
       host.notifyChanged("code updated");
     }
-    return { ok: true, createdComponents: parsed.extractedComponents.map((c) => c.name) };
+    const runtime = compilePageRuntime(parsed.preamble, finalElements);
+    if (runtime.ok) host.persistCodeRuntime?.(pageId, toPersistedCodePreamble(parsed.preamble, runtime.compiledJs));
+    return {
+      ok: true,
+      createdComponents: parsed.extractedComponents.map((c) => c.name),
+      ...(runtime.ok ? {} : { runtimeError: runtime.error }),
+    };
   }
 
   async function listVirtualFiles(): Promise<AgentOutcome> {
@@ -608,6 +624,7 @@ export function createExecutor(host: AgentHost): (req: AgentRequest) => Promise<
           pageId: existing.pageId,
           updated: true,
           ...(applied.createdComponents.length > 0 ? { createdComponents: applied.createdComponents } : {}),
+          ...runtimeWarning(applied.runtimeError),
         },
       };
     }
@@ -872,6 +889,7 @@ export function createExecutor(host: AgentHost): (req: AgentRequest) => Promise<
             ...(applied.createdComponents.length > 0
               ? { createdComponents: applied.createdComponents }
               : {}),
+            ...runtimeWarning(applied.runtimeError),
           },
         };
       }
````

- [ ] **Implement it in the real host.** Edit `apps/editor/src/features/agent/AgentHost.tsx` as in this diff. It applies with `git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 apply`, or you can make the same edits by hand:

````diff
diff --git a/apps/editor/src/features/agent/AgentHost.tsx b/apps/editor/src/features/agent/AgentHost.tsx
index f9432ac..0a8b696 100644
--- a/apps/editor/src/features/agent/AgentHost.tsx
+++ b/apps/editor/src/features/agent/AgentHost.tsx
@@ -21,6 +21,8 @@ import { useCollaborationOptional } from "@/features/collaboration/context/Colla
 import { useEditorPermissions } from "@/features/editor/hooks/useEditorPermissions";
 import { useActiveLogic } from "@/features/interactions/logic-hooks";
 import { readStoredPreamble, savePreamble } from "@/features/editor/lib/code/customCode";
+import { readPageCodePreamble, sameCodePreamble } from "@/features/editor/lib/code/runtimePersistence";
+import { savePageCodePreamble } from "@/features/editor/services/code-runtime.service";
 import { elementService } from "@/features/elements/services/element.service";
 import { getProjectById, getProjectPages, updateProject } from "@/features/projects/api/project.api";
 import { createPage, deleteProjectPage } from "@/features/projects/api/page.api";
@@ -353,6 +355,16 @@ export function AgentHost(): null {
       },
       getPreamble: () => readStoredPreamble(pageOf()),
       setPreamble: (next) => savePreamble(pageOf(), next),
+      persistCodeRuntime: (pageId, codePreamble) => {
+        const { projectId } = live.current;
+        if (!projectId) return;
+        const pages = queryClient.getQueryData<Page[]>(projectKeys.pages(projectId));
+        if (sameCodePreamble(readPageCodePreamble(pages, pageId), codePreamble)) return;
+        savePageCodePreamble(queryClient, projectId, pageId, codePreamble).catch((err: unknown) => {
+          console.error("Failed to save the page code", err);
+          toast.error("Couldn't save the page code from your CLI.");
+        });
+      },
       notifyChanged: (summary) => {
         useAgentActivity.getState().mark(false);
         toast("Your CLI changed the page", {
````

- [ ] **Run the tests one at a time and confirm they pass.** Expect agent-executor 34/34, and the boundaries still holding:

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/agent-executor.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/architecture-boundaries.test.ts
````

- [ ] **Run the gates.** Run each command one at a time, and expect no new errors or warnings.

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2
bunx tsc --noEmit -p . 2>&1 | grep -v -E "tests/(code-editing|element-label|select-layer-menu).test.ts"
(cd packages/site-runtime && bun run typecheck)
(cd apps/editor && bun run typecheck)
(cd apps/sites && bun run typecheck)
````

- [ ] **Commit.**

````bash
git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 add apps/editor/src/features/agent/executor.ts apps/editor/src/features/agent/AgentHost.tsx tests/agent-executor.test.ts
git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 commit -m "feat(agent): save compiled page code from the CLI" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
````

## Task 9: Final verification

**Files:** none.

- [ ] **Go checks:** `cd /home/ghug/Code/Go/webbuilder/webbuilder.api.go && go vet ./... && go test ./...`
- [ ] **New and touched TS tests, one command at a time.** Each prints `fail 0`:

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/code-runtime-page-api.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/code-runtime-compiler.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/code-runtime-bindings.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/code-runtime-client.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/code-runtime-persistence.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/agent-executor.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/project-user-services.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/preview-data.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/site-auth.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/site-routing.test.ts
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && node --import tsx --test --test-concurrency=1 tests/architecture-boundaries.test.ts
````

- [ ] **Run the gates.** Run each command one at a time, and expect no new errors or warnings.

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2
bunx tsc --noEmit -p . 2>&1 | grep -v -E "tests/(code-editing|element-label|select-layer-menu).test.ts"
(cd packages/site-runtime && bun run typecheck)
(cd apps/editor && bun run typecheck)
(cd apps/sites && bun run typecheck)
````

- [ ] **Lint every changed file:**

````bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && bunx oxlint packages/site-runtime/src/preview/codeRuntimeContract.ts packages/site-runtime/src/preview/codeRuntimeModules.ts packages/site-runtime/src/preview/codeRuntime.ts packages/site-runtime/src/preview/runtimeElementProps.ts packages/site-runtime/src/preview/CodeBindingsContext.tsx packages/site-runtime/src/preview/PreviewElementLoader.tsx packages/site-runtime/src/preview/SitePageView.tsx packages/site-runtime/src/types/site.ts apps/editor/src/features/editor/lib/code/compileRuntime.ts apps/editor/src/features/editor/lib/code/runtimePersistence.ts apps/editor/src/features/editor/services/code-runtime.service.ts apps/editor/src/features/editor/hooks/useMonacoEditor.ts apps/editor/src/features/agent/executor.ts apps/editor/src/features/agent/AgentHost.tsx apps/editor/src/features/projects/api/page.api.ts apps/editor/src/features/projects/services/project.service.ts apps/editor/src/features/pages/interfaces/page.interface.ts
````

- [ ] **Check the tree is clean.** `git -C /home/ghug/Code/Go/webbuilder/webbuilderv2 status --short` lists only ` M apps/editor/src/app/__root.tsx` and ` M apps/sites/src/app/__root.tsx`, the unrelated edits that are not ours.
- [ ] **Manual check** with the `try-editor-feature` skill:
  1. A counter with `useState` in the code view increments on Preview.
  2. Bind `codeVisible={false}`, and the element disappears on Preview.
  3. `import fs from "fs"` shows the "cannot run live" marker, and Preview keeps the last good code.
  4. Reload the editor, and the preamble comes back from the server.

## Self-review

- **Spec coverage.**
  - Persistence: Tasks 1, 2, 6, 7 and 8.
  - Compile with an allowlist, no JSX, and size limits: Task 3.
  - Client-only evaluation, LRU, safe props, escaped text and no remount: Task 4.
  - Preview and live mounting: Task 5.
  - Fallback banner on Preview, console only on live: Task 4's client test.
  - CLI parity: Task 8.
- **No placeholders.** Every created file appears in full. Every modified file appears as an exact unified diff. All were checked with `git apply --check` and `patch --dry-run` against the current tree.
- **How the code was checked.** All of it was run in a scratch copy of the tree before this plan was written:
  - The new and extended tests pass: 3+2, 10, 5, 4, 5 and 34.
  - `go vet` and `go test` are clean.
  - The root and all three workspace typechecks are clean, apart from the errors that were already there.
  - oxlint shows no new warnings.
  - architecture-boundaries passes 14/14.
  - The scratch changes were then reverted.
- **Types match across tasks.**
  - `PersistedCodePreamble` is defined once, in Task 2, and used by Tasks 6–8.
  - `compilePageRuntime` comes from Task 3 and is used by Tasks 4, 7 and 8.
  - `CodeBindingsProvider`'s props in Task 5 match Task 4.
  - `savePageCodePreamble` comes from Task 6 and is used by Tasks 7 and 8.
- **Known gaps in TDD.**
  - Task 5 (SitePageView) and Task 7 (useMonacoEditor) are wiring without a unit test of their own. Their logic is tested through the pieces they call. Each has a manual check.
  - The Go work cannot be committed from here, because the API directory is not a git repository.

## Execution handoff

Two options:

1. **Subagent-driven** (superpowers:subagent-driven-development). This is the recommended option. You dispatch one fresh subagent per task and review between tasks.
   - The tasks are self-contained, and each carries its full code.
   - Tasks 1–6 touch disjoint files.
   - Tests must still run serially. Dispatch tasks one after another, never in parallel, because the test rule forbids concurrent runs.
2. **Native** (superpowers:executing-plans). You run the tasks in this session, with a checkpoint after Tasks 4 and 8.

I recommend subagent-driven. It keeps each 16 KB compiler or diff chunk out of the coordinating context, and the per-task gates make review between tasks cheap.
