# Figma Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A user pastes a Figma frame link in the editor and gets an editable section (flex containers, text, images) inserted into the current page.

**Architecture:** The Go API (`../webbuilder.api.go`) stores an encrypted Figma personal access token per user, fetches the frame's node tree from the Figma REST API, re-hosts image fills and rasterized vectors through the existing image pipeline, and returns `{ document, assets, warnings }`. A pure TypeScript converter in the editor maps the Figma tree to an `ElementTemplate`, which is inserted with the existing `useSectionActions().insertTemplateAt`.

**Tech Stack:** Go 1.27, Fiber v3, GORM, goose migrations, AES-256-GCM (stdlib). TypeScript, React, node:test via tsx, bun.

**Spec:** `docs/superpowers/specs/2026-12-06-figma-import-design.md`

## Global Constraints

- Two repos: editor = `/home/ghug/Code/Go/webbuilder/webbuilderv2` (this repo), API = `/home/ghug/Code/Go/webbuilder/webbuilder.api.go` (Go module `my-go-app`).
- Work on branch `feat/figma-import` in **both** repos. The API repo has unrelated uncommitted edits in `internal/handlers/{contentType,element,page}.handler.go` and their tests: never `git add -A` / `git commit -a` there; add only the files a task names.
- Use bun, never pnpm. Unit tests: `node --import tsx --test tests/<file>.test.ts`; all: `bun run test:unit`; types: `bun run typecheck`; lint: `bun run lint`.
- Go tests: `go test ./internal/figma/... ./internal/handlers/... ./internal/services/... ./internal/routes/...` from the API repo root.
- Migration file: `migrations/20261206120000_user_integrations.sql`, goose format (`-- +goose Up` / `-- +goose Down`).
- Env var: `INTEGRATION_ENCRYPTION_KEY` = base64 of exactly 32 bytes. Missing → Figma routes answer 503 `integration_unavailable`; server still starts.
- Limits: 2,000 nodes, 60 assets, 4 concurrent downloads, 10 MB per asset, 15 s per download, 60 s per import (service), 75 s client timeout.
- Asset keys: `image:<imageRef>` and `vector:<nodeId>`. Vectors are rendered as PNG at scale 2, never SVG.
- Error codes (sent as the `error` field via `utils.SendError(c, status, code, nil)`): `figma_not_connected` 409, `figma_token_invalid` 400, `figma_bad_request` 400, `figma_no_access` 403, `figma_node_not_found` 404, `figma_too_large` 413, `figma_too_many_assets` 413, `figma_rate_limited` 429, `integration_unavailable` 503, `figma_timeout` 504. Never send 401 for Figma problems (`apiClient` treats 401 as an expired session).
- Valid input: fileKey `^[A-Za-z0-9]{10,128}$`; nodeId (after `-`→`:`) `^I?\d+:\d+(;\d+:\d+)*$`. Same regexes on both sides.
- The Figma token is never logged and never returned in any response.
- Text content is sanitized with `style` forbidden: inline formatting may only use `<strong>`, `<em>`, `<u>`, `<s>`, `<br>`.

## Review Focus

1. Text containing emoji or other surrogate pairs combined with style overrides must keep every character (no dropped or split characters). Test in Task 10.
2. A Figma link copied from a branch (`/design/KEY/branch/BRANCHKEY/...`) or with a URL-encoded node id (`node-id=12%3A34`) must import the branch's frame. Test in Task 7.
3. A Figma asset URL that redirects to a host outside the allowlist must be rejected, not downloaded. Test in Task 4.
4. A frame whose children are all hidden must import as an empty frame, not be rasterized as a vector. Tests in Task 3 and Task 8.
5. Importing while a nested element (not a top-level section) is selected must append the section at the end of the page. Test in Task 12.

---

## File Structure

API repo (`webbuilder.api.go`):

| File | Responsibility |
| --- | --- |
| `internal/figma/errors.go` | `CodedError` + the error code values |
| `internal/figma/secretbox.go` | AES-GCM seal/open bound to the user id |
| `internal/figma/client.go` | Figma REST calls + status mapping |
| `internal/figma/walker.go` | Node count, image refs, vector-like node ids |
| `internal/figma/download.go` | Allowlisted, size-bounded asset download |
| `internal/figma/service.go` | Connect / Status / Disconnect / Import orchestration |
| `internal/figma/testdata/icons.json` | Fixture shared with the editor tests (byte-identical copy) |
| `internal/models/userIntegration.go` | GORM model |
| `internal/repositories/userIntegration.repository.go` | Get / Upsert / Delete |
| `internal/services/image.service.go` | + `UploadBytes` |
| `internal/handlers/figma.handler.go` | HTTP layer |
| `internal/routes/figma.routes.go` | Wiring + permission guard |
| `migrations/20261206120000_user_integrations.sql` | Table |

Editor repo (`webbuilderv2`):

| File | Responsibility |
| --- | --- |
| `apps/editor/src/features/editor/lib/figma/figmaTypes.ts` | Figma node types we read |
| `apps/editor/src/features/editor/lib/figma/isVectorLike.ts` | Vector rule (mirror of Go walker) + `isVisible` |
| `apps/editor/src/features/editor/lib/figma/parseFigmaUrl.ts` | URL → `{ fileKey, nodeId }` |
| `apps/editor/src/features/editor/lib/figma/mapPaint.ts` | Colors, fills, strokes, radius, effects |
| `apps/editor/src/features/editor/lib/figma/mapLayout.ts` | Auto-layout, sizing, constraints |
| `apps/editor/src/features/editor/lib/figma/mapText.ts` | Text → Text/Heading, rich content, typography |
| `apps/editor/src/features/editor/lib/figma/figmaToTemplate.ts` | Tree conversion entry point |
| `apps/editor/src/features/editor/lib/figma/figmaErrors.ts` | ApiError → message |
| `apps/editor/src/features/editor/lib/figma/importResult.ts` | Insert index + toast summary |
| `apps/editor/src/features/editor/services/figma.service.ts` | API calls |
| `apps/editor/src/features/editor/components/figma/FigmaImportDialog.tsx` | Button + dialog |
| `apps/editor/src/services/apiclient.ts` | + `timeoutMs` option |
| `apps/editor/src/utils/shared/constants/endpoints.ts` | + `FIGMA` endpoints |
| `apps/editor/src/features/editor/components/layout/railItems.tsx` | Mount the button in `InsertPanel` |
| `tests/fixtures/figma/icons.json` | Shared fixture |
| `tests/figma-*.test.ts` | Unit tests |

---

### Task 0: Branches

- [ ] **Step 1: Create branches**

```bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2 && git switch -c feat/figma-import
cd /home/ghug/Code/Go/webbuilder/webbuilder.api.go && git switch -c feat/figma-import
git status --short   # expect the unrelated handler edits only; leave them alone
```

---

### Task 1: Coded errors and secret box (API)

**Files:**
- Create: `internal/figma/errors.go`, `internal/figma/secretbox.go`
- Test: `internal/figma/secretbox_test.go`

**Interfaces:**
- Produces: `type CodedError struct{ Code string; Status int }`; vars `ErrBadRequest, ErrNotConnected, ErrTokenInvalid, ErrNoAccess, ErrNodeNotFound, ErrTooLarge, ErrTooManyAssets, ErrRateLimited, ErrUnavailable, ErrTimeout`; `NewSecretBox(key []byte) (*SecretBox, error)`, `NewSecretBoxFromEnv() (*SecretBox, error)`, `(*SecretBox).Seal(plain, associated []byte) ([]byte, error)`, `(*SecretBox).Open(sealed, associated []byte) ([]byte, error)`, `ErrCiphertext`, `const EncryptionKeyEnv = "INTEGRATION_ENCRYPTION_KEY"`.

- [ ] **Step 1: Write the failing test** — `internal/figma/secretbox_test.go`

```go
package figma

import (
	"bytes"
	"encoding/base64"
	"errors"
	"testing"
)

func testBox(t *testing.T) *SecretBox {
	t.Helper()
	box, err := NewSecretBox(bytes.Repeat([]byte{7}, 32))
	if err != nil {
		t.Fatal(err)
	}
	return box
}

func TestSecretBoxRoundTrip(t *testing.T) {
	box := testBox(t)
	sealed, err := box.Seal([]byte("figd_secret"), []byte("user-1"))
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(sealed, []byte("figd_secret")) {
		t.Fatal("ciphertext contains the plaintext")
	}
	plain, err := box.Open(sealed, []byte("user-1"))
	if err != nil || string(plain) != "figd_secret" {
		t.Fatalf("Open = %q, %v", plain, err)
	}
}

func TestSecretBoxRejectsTamperingAndWrongUser(t *testing.T) {
	box := testBox(t)
	sealed, _ := box.Seal([]byte("figd_secret"), []byte("user-1"))

	tampered := append([]byte(nil), sealed...)
	tampered[len(tampered)-1] ^= 1
	if _, err := box.Open(tampered, []byte("user-1")); !errors.Is(err, ErrCiphertext) {
		t.Errorf("tampered: err = %v", err)
	}
	if _, err := box.Open(sealed, []byte("user-2")); !errors.Is(err, ErrCiphertext) {
		t.Errorf("other user: err = %v", err)
	}
	if _, err := box.Open([]byte("short"), []byte("user-1")); !errors.Is(err, ErrCiphertext) {
		t.Errorf("short: err = %v", err)
	}
}

func TestSecretBoxKeyValidation(t *testing.T) {
	if _, err := NewSecretBox(make([]byte, 16)); err == nil {
		t.Error("16-byte key accepted")
	}
	t.Setenv(EncryptionKeyEnv, "")
	if _, err := NewSecretBoxFromEnv(); err == nil {
		t.Error("missing env accepted")
	}
	t.Setenv(EncryptionKeyEnv, "not base64!!")
	if _, err := NewSecretBoxFromEnv(); err == nil {
		t.Error("bad base64 accepted")
	}
	t.Setenv(EncryptionKeyEnv, base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{1}, 32)))
	if _, err := NewSecretBoxFromEnv(); err != nil {
		t.Errorf("valid key rejected: %v", err)
	}
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `go test ./internal/figma/ -run SecretBox`
Expected: FAIL (`undefined: NewSecretBox`).

- [ ] **Step 3: Implement** — `internal/figma/errors.go`

```go
package figma

import "net/http"

// CodedError is an import failure the client can act on. Code is sent as the
// response's `error` field; the editor maps it to a message.
type CodedError struct {
	Code   string
	Status int
}

func (e *CodedError) Error() string { return e.Code }

var (
	ErrBadRequest    = &CodedError{"figma_bad_request", http.StatusBadRequest}
	ErrTokenInvalid  = &CodedError{"figma_token_invalid", http.StatusBadRequest}
	ErrNoAccess      = &CodedError{"figma_no_access", http.StatusForbidden}
	ErrNodeNotFound  = &CodedError{"figma_node_not_found", http.StatusNotFound}
	ErrNotConnected  = &CodedError{"figma_not_connected", http.StatusConflict}
	ErrTooLarge      = &CodedError{"figma_too_large", http.StatusRequestEntityTooLarge}
	ErrTooManyAssets = &CodedError{"figma_too_many_assets", http.StatusRequestEntityTooLarge}
	ErrRateLimited   = &CodedError{"figma_rate_limited", http.StatusTooManyRequests}
	ErrUnavailable   = &CodedError{"integration_unavailable", http.StatusServiceUnavailable}
	ErrTimeout       = &CodedError{"figma_timeout", http.StatusGatewayTimeout}
)
```

`internal/figma/secretbox.go`

```go
package figma

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"strings"
)

const EncryptionKeyEnv = "INTEGRATION_ENCRYPTION_KEY"

var ErrCiphertext = errors.New("secretbox: ciphertext is invalid")

// SecretBox seals integration secrets with AES-256-GCM. The output is
// nonce || ciphertext. The associated data (the owner's user id) binds a
// ciphertext to its row, so a sealed token copied to another user won't open.
type SecretBox struct{ aead cipher.AEAD }

func NewSecretBox(key []byte) (*SecretBox, error) {
	if len(key) != 32 {
		return nil, fmt.Errorf("secretbox: key must be 32 bytes, got %d", len(key))
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	return &SecretBox{aead: aead}, nil
}

func NewSecretBoxFromEnv() (*SecretBox, error) {
	raw := strings.TrimSpace(os.Getenv(EncryptionKeyEnv))
	if raw == "" {
		return nil, fmt.Errorf("%s is not set", EncryptionKeyEnv)
	}
	key, err := base64.StdEncoding.DecodeString(raw)
	if err != nil {
		return nil, fmt.Errorf("%s is not valid base64: %w", EncryptionKeyEnv, err)
	}
	return NewSecretBox(key)
}

func (b *SecretBox) Seal(plain, associated []byte) ([]byte, error) {
	nonce := make([]byte, b.aead.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, err
	}
	return b.aead.Seal(nonce, nonce, plain, associated), nil
}

func (b *SecretBox) Open(sealed, associated []byte) ([]byte, error) {
	n := b.aead.NonceSize()
	if len(sealed) < n+b.aead.Overhead() {
		return nil, ErrCiphertext
	}
	plain, err := b.aead.Open(nil, sealed[:n], sealed[n:], associated)
	if err != nil {
		return nil, ErrCiphertext
	}
	return plain, nil
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `go test ./internal/figma/ -run SecretBox -v`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add internal/figma/errors.go internal/figma/secretbox.go internal/figma/secretbox_test.go
git commit -m "feat(figma): add coded errors and AES-GCM secret box"
```

---

### Task 2: Figma REST client (API)

**Files:**
- Create: `internal/figma/client.go`
- Test: `internal/figma/client_test.go`

**Interfaces:**
- Consumes: error vars from Task 1.
- Produces: `const DefaultBaseURL`; `var ErrForbidden`; `type Me struct{ ID, Handle, Email string }`; `NewClient(baseURL string, hc *http.Client) *Client`; methods `Me(ctx, token) (Me, error)`, `Nodes(ctx, token, fileKey, nodeID) (json.RawMessage, error)`, `ImageFills(ctx, token, fileKey) (map[string]string, error)`, `RenderPNG(ctx, token, fileKey string, ids []string) (map[string]string, error)`.

- [ ] **Step 1: Write the failing test** — `internal/figma/client_test.go`

```go
package figma

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func figmaServer(t *testing.T, h http.HandlerFunc) *Client {
	t.Helper()
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	return NewClient(srv.URL, srv.Client())
}

func TestClientSendsTokenAndDecodesNodes(t *testing.T) {
	c := figmaServer(t, func(w http.ResponseWriter, r *http.Request) {
		if got := r.Header.Get("X-Figma-Token"); got != "tok" {
			t.Errorf("token header = %q", got)
		}
		if r.URL.Path != "/v1/files/FILEKEY1234/nodes" || r.URL.Query().Get("ids") != "1:2" {
			t.Errorf("url = %s", r.URL)
		}
		fmt.Fprint(w, `{"nodes":{"1:2":{"document":{"id":"1:2","type":"FRAME"}}}}`)
	})
	doc, err := c.Nodes(context.Background(), "tok", "FILEKEY1234", "1:2")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(doc), `"FRAME"`) {
		t.Fatalf("doc = %s", doc)
	}
}

func TestClientMapsStatusCodes(t *testing.T) {
	cases := []struct {
		status int
		want   error
	}{
		{http.StatusUnauthorized, ErrTokenInvalid},
		{http.StatusForbidden, ErrForbidden},
		{http.StatusNotFound, ErrNodeNotFound},
		{http.StatusTooManyRequests, ErrRateLimited},
	}
	for _, tc := range cases {
		c := figmaServer(t, func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(tc.status) })
		if _, err := c.Nodes(context.Background(), "tok", "FILEKEY1234", "1:2"); !errors.Is(err, tc.want) {
			t.Errorf("status %d: err = %v, want %v", tc.status, err, tc.want)
		}
	}
}

func TestClientNullNodeIsNotFound(t *testing.T) {
	c := figmaServer(t, func(w http.ResponseWriter, _ *http.Request) { fmt.Fprint(w, `{"nodes":{"1:2":null}}`) })
	if _, err := c.Nodes(context.Background(), "tok", "FILEKEY1234", "1:2"); !errors.Is(err, ErrNodeNotFound) {
		t.Fatalf("err = %v", err)
	}
}

func TestClientMeForbiddenMeansInvalidToken(t *testing.T) {
	c := figmaServer(t, func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusForbidden) })
	if _, err := c.Me(context.Background(), "tok"); !errors.Is(err, ErrTokenInvalid) {
		t.Fatalf("err = %v", err)
	}
}

func TestClientRenderPNGBatchesAndSkipsNulls(t *testing.T) {
	var calls atomic.Int32
	c := figmaServer(t, func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		q := r.URL.Query()
		if q.Get("format") != "png" || q.Get("scale") != "2" {
			t.Errorf("query = %s", r.URL.RawQuery)
		}
		ids := strings.Split(q.Get("ids"), ",")
		parts := make([]string, 0, len(ids))
		for _, id := range ids {
			if id == "1:7" {
				parts = append(parts, fmt.Sprintf("%q:null", id))
				continue
			}
			parts = append(parts, fmt.Sprintf("%q:%q", id, "https://figma.com/r/"+id))
		}
		fmt.Fprintf(w, `{"images":{%s}}`, strings.Join(parts, ","))
	})
	ids := make([]string, 120)
	for i := range ids {
		ids[i] = fmt.Sprintf("1:%d", i)
	}
	got, err := c.RenderPNG(context.Background(), "tok", "FILEKEY1234", ids)
	if err != nil {
		t.Fatal(err)
	}
	if calls.Load() != 3 {
		t.Errorf("calls = %d, want 3", calls.Load())
	}
	if len(got) != 119 || got["1:7"] != "" || got["1:0"] != "https://figma.com/r/1:0" {
		t.Errorf("got %d urls, 1:7=%q, 1:0=%q", len(got), got["1:7"], got["1:0"])
	}
}

func TestClientTimeout(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case <-r.Context().Done():
		case <-time.After(time.Second):
		}
	}))
	t.Cleanup(srv.Close)
	c := NewClient(srv.URL, &http.Client{Timeout: 20 * time.Millisecond})
	if _, err := c.Me(context.Background(), "tok"); !errors.Is(err, ErrTimeout) {
		t.Fatalf("err = %v", err)
	}
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `go test ./internal/figma/ -run Client`
Expected: FAIL (`undefined: NewClient`).

- [ ] **Step 3: Implement** — `internal/figma/client.go`

```go
package figma

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const (
	DefaultBaseURL  = "https://api.figma.com"
	renderBatchSize = 50
	maxJSONBytes    = 64 << 20
)

// ErrForbidden is Figma's 403. It means either a bad token or no access to the
// file; Service tells the two apart with a /v1/me call.
var ErrForbidden = errors.New("figma: forbidden")

type Me struct {
	ID     string `json:"id"`
	Handle string `json:"handle"`
	Email  string `json:"email"`
}

type Client struct {
	baseURL string
	http    *http.Client
}

func NewClient(baseURL string, hc *http.Client) *Client {
	if hc == nil {
		hc = &http.Client{Timeout: 30 * time.Second}
	}
	return &Client{baseURL: strings.TrimRight(baseURL, "/"), http: hc}
}

func (c *Client) Me(ctx context.Context, token string) (Me, error) {
	var me Me
	err := c.get(ctx, token, "/v1/me", nil, &me)
	if errors.Is(err, ErrForbidden) {
		return Me{}, ErrTokenInvalid
	}
	return me, err
}

func (c *Client) Nodes(ctx context.Context, token, fileKey, nodeID string) (json.RawMessage, error) {
	var body struct {
		Nodes map[string]*struct {
			Document json.RawMessage `json:"document"`
		} `json:"nodes"`
	}
	path := "/v1/files/" + url.PathEscape(fileKey) + "/nodes"
	if err := c.get(ctx, token, path, url.Values{"ids": {nodeID}}, &body); err != nil {
		return nil, err
	}
	n := body.Nodes[nodeID]
	if n == nil || len(n.Document) == 0 || string(n.Document) == "null" {
		return nil, ErrNodeNotFound
	}
	return n.Document, nil
}

func (c *Client) ImageFills(ctx context.Context, token, fileKey string) (map[string]string, error) {
	var body struct {
		Meta struct {
			Images map[string]string `json:"images"`
		} `json:"meta"`
	}
	if err := c.get(ctx, token, "/v1/files/"+url.PathEscape(fileKey)+"/images", nil, &body); err != nil {
		return nil, err
	}
	return body.Meta.Images, nil
}

func (c *Client) RenderPNG(ctx context.Context, token, fileKey string, ids []string) (map[string]string, error) {
	out := make(map[string]string, len(ids))
	for start := 0; start < len(ids); start += renderBatchSize {
		end := min(start+renderBatchSize, len(ids))
		var body struct {
			Images map[string]*string `json:"images"`
		}
		q := url.Values{"ids": {strings.Join(ids[start:end], ",")}, "format": {"png"}, "scale": {"2"}}
		if err := c.get(ctx, token, "/v1/images/"+url.PathEscape(fileKey), q, &body); err != nil {
			return nil, err
		}
		for id, u := range body.Images {
			if u != nil && *u != "" {
				out[id] = *u
			}
		}
	}
	return out, nil
}

func (c *Client) get(ctx context.Context, token, path string, query url.Values, out any) error {
	u := c.baseURL + path
	if len(query) > 0 {
		u += "?" + query.Encode()
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return err
	}
	req.Header.Set("X-Figma-Token", token)
	resp, err := c.http.Do(req)
	if err != nil {
		var ne net.Error
		if errors.Is(err, context.DeadlineExceeded) || (errors.As(err, &ne) && ne.Timeout()) {
			return ErrTimeout
		}
		return fmt.Errorf("figma request %s: %w", path, err)
	}
	defer resp.Body.Close()
	switch {
	case resp.StatusCode == http.StatusUnauthorized:
		return ErrTokenInvalid
	case resp.StatusCode == http.StatusForbidden:
		return ErrForbidden
	case resp.StatusCode == http.StatusNotFound:
		return ErrNodeNotFound
	case resp.StatusCode == http.StatusTooManyRequests:
		return ErrRateLimited
	case resp.StatusCode >= 400:
		return fmt.Errorf("figma %s: unexpected status %d", path, resp.StatusCode)
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, maxJSONBytes)).Decode(out); err != nil {
		return fmt.Errorf("figma %s: decode: %w", path, err)
	}
	return nil
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `go test ./internal/figma/ -run Client -v`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add internal/figma/client.go internal/figma/client_test.go
git commit -m "feat(figma): add REST client with status mapping"
```

---

### Task 3: Tree walker + shared fixture (API + editor fixture)

**Files:**
- Create: `tests/fixtures/figma/icons.json` (editor repo) and a byte-identical copy at `internal/figma/testdata/icons.json` (API repo)
- Create: `internal/figma/walker.go`
- Test: `internal/figma/walker_test.go`

**Interfaces:**
- Produces: `type Paint`, `type Node`, `IsVectorLike(n Node) bool`, `type WalkResult struct{ NodeCount int; ImageRefs []string; VectorIDs []string }`, `Walk(root Node) WalkResult`.

- [ ] **Step 1: Write the fixture** — `tests/fixtures/figma/icons.json` in the editor repo, then copy it

```json
{
  "id": "1:1",
  "name": "Card",
  "type": "FRAME",
  "layoutMode": "VERTICAL",
  "itemSpacing": 8,
  "absoluteBoundingBox": { "x": 0, "y": 0, "width": 320, "height": 240 },
  "fills": [{ "type": "SOLID", "color": { "r": 1, "g": 1, "b": 1, "a": 1 } }],
  "children": [
    {
      "id": "2:1",
      "name": "Icon / star",
      "type": "INSTANCE",
      "layoutMode": "NONE",
      "absoluteBoundingBox": { "x": 16, "y": 16, "width": 24, "height": 24 },
      "children": [
        { "id": "2:2", "name": "Vector", "type": "VECTOR", "absoluteBoundingBox": { "x": 18, "y": 18, "width": 20, "height": 20 } }
      ]
    },
    { "id": "2:3", "name": "Badge", "type": "STAR", "absoluteBoundingBox": { "x": 48, "y": 16, "width": 24, "height": 24 } },
    {
      "id": "2:4",
      "name": "Hero",
      "type": "RECTANGLE",
      "absoluteBoundingBox": { "x": 0, "y": 48, "width": 320, "height": 120 },
      "fills": [{ "type": "IMAGE", "imageRef": "abc123", "scaleMode": "FILL" }]
    },
    { "id": "2:5", "name": "Hidden icon", "type": "VECTOR", "visible": false, "absoluteBoundingBox": { "x": 0, "y": 0, "width": 10, "height": 10 } },
    {
      "id": "2:6",
      "name": "Row",
      "type": "FRAME",
      "layoutMode": "HORIZONTAL",
      "absoluteBoundingBox": { "x": 0, "y": 176, "width": 320, "height": 32 },
      "children": [
        { "id": "2:7", "name": "Dot", "type": "VECTOR", "absoluteBoundingBox": { "x": 0, "y": 176, "width": 8, "height": 8 } }
      ]
    },
    {
      "id": "2:8",
      "name": "Empty",
      "type": "FRAME",
      "layoutMode": "NONE",
      "absoluteBoundingBox": { "x": 0, "y": 216, "width": 40, "height": 24 },
      "children": [
        { "id": "2:9", "name": "Hidden", "type": "VECTOR", "visible": false, "absoluteBoundingBox": { "x": 0, "y": 216, "width": 8, "height": 8 } }
      ]
    }
  ]
}
```

```bash
mkdir -p /home/ghug/Code/Go/webbuilder/webbuilder.api.go/internal/figma/testdata
cp tests/fixtures/figma/icons.json /home/ghug/Code/Go/webbuilder/webbuilder.api.go/internal/figma/testdata/icons.json
```

Expected walk: `VectorIDs = ["2:1","2:3","2:7"]` (Row has auto-layout so it isn't vector-like, but its child is; Empty has no visible children, so it isn't). `ImageRefs = ["abc123"]`. `NodeCount = 10` (every node, hidden included, since the count bounds payload size).

- [ ] **Step 2: Write the failing test** — `internal/figma/walker_test.go`

```go
package figma

import (
	"encoding/json"
	"os"
	"reflect"
	"testing"
)

func loadFixture(t *testing.T, name string) (json.RawMessage, Node) {
	t.Helper()
	raw, err := os.ReadFile("testdata/" + name)
	if err != nil {
		t.Fatal(err)
	}
	var n Node
	if err := json.Unmarshal(raw, &n); err != nil {
		t.Fatal(err)
	}
	return raw, n
}

// The editor's tests/figma-vector.test.ts asserts the same ids on the same file.
func TestWalkIconsFixture(t *testing.T) {
	_, root := loadFixture(t, "icons.json")
	got := Walk(root)
	if want := []string{"2:1", "2:3", "2:7"}; !reflect.DeepEqual(got.VectorIDs, want) {
		t.Errorf("VectorIDs = %v, want %v", got.VectorIDs, want)
	}
	if want := []string{"abc123"}; !reflect.DeepEqual(got.ImageRefs, want) {
		t.Errorf("ImageRefs = %v, want %v", got.ImageRefs, want)
	}
	if got.NodeCount != 10 {
		t.Errorf("NodeCount = %d, want 10", got.NodeCount)
	}
}

func TestRootIsNeverVectorLike(t *testing.T) {
	root := Node{ID: "1:1", Type: "VECTOR"}
	if got := Walk(root); len(got.VectorIDs) != 0 {
		t.Errorf("VectorIDs = %v", got.VectorIDs)
	}
}

func TestHiddenImageFillsAreIgnored(t *testing.T) {
	hidden := false
	root := Node{ID: "1:1", Type: "FRAME", Fills: []Paint{{Type: "IMAGE", ImageRef: "x", Visible: &hidden}}}
	if got := Walk(root); len(got.ImageRefs) != 0 {
		t.Errorf("ImageRefs = %v", got.ImageRefs)
	}
}
```

- [ ] **Step 3: Run test to verify it fails**

Run: `go test ./internal/figma/ -run 'Walk|Vector|Hidden'`
Expected: FAIL (`undefined: Walk`).

- [ ] **Step 4: Implement** — `internal/figma/walker.go`

```go
package figma

// Node is the subset of a Figma node the backend needs. The editor reads the
// full document; the server only counts nodes and finds assets.
type Node struct {
	ID         string  `json:"id"`
	Type       string  `json:"type"`
	Visible    *bool   `json:"visible"`
	LayoutMode string  `json:"layoutMode"`
	Fills      []Paint `json:"fills"`
	Children   []Node  `json:"children"`
}

type Paint struct {
	Type     string `json:"type"`
	Visible  *bool  `json:"visible"`
	ImageRef string `json:"imageRef"`
}

func isShown(v *bool) bool { return v == nil || *v }

var (
	vectorPrimitives = map[string]bool{"VECTOR": true, "BOOLEAN_OPERATION": true, "STAR": true, "REGULAR_POLYGON": true}
	vectorContainers = map[string]bool{"GROUP": true, "FRAME": true, "COMPONENT": true, "INSTANCE": true}
)

// IsVectorLike mirrors isVectorLike in the editor
// (apps/editor/src/features/editor/lib/figma/isVectorLike.ts). Change both together.
func IsVectorLike(n Node) bool {
	if vectorPrimitives[n.Type] {
		return true
	}
	if !vectorContainers[n.Type] || (n.LayoutMode != "" && n.LayoutMode != "NONE") {
		return false
	}
	shown := 0
	for _, c := range n.Children {
		if !isShown(c.Visible) {
			continue
		}
		if !IsVectorLike(c) {
			return false
		}
		shown++
	}
	return shown > 0
}

type WalkResult struct {
	NodeCount int
	ImageRefs []string
	VectorIDs []string
}

func countNodes(n Node) int {
	total := 1
	for _, c := range n.Children {
		total += countNodes(c)
	}
	return total
}

// Walk collects what the import must fetch: image fills, and the outermost
// vector-like nodes (rendered as one PNG each, so it doesn't descend into them).
func Walk(root Node) WalkResult {
	r := WalkResult{NodeCount: countNodes(root)}
	seen := map[string]bool{}
	var visit func(n Node, isRoot bool)
	visit = func(n Node, isRoot bool) {
		if !isShown(n.Visible) {
			return
		}
		if !isRoot && IsVectorLike(n) {
			r.VectorIDs = append(r.VectorIDs, n.ID)
			return
		}
		for _, p := range n.Fills {
			if p.Type == "IMAGE" && p.ImageRef != "" && isShown(p.Visible) && !seen[p.ImageRef] {
				seen[p.ImageRef] = true
				r.ImageRefs = append(r.ImageRefs, p.ImageRef)
			}
		}
		for _, c := range n.Children {
			visit(c, false)
		}
	}
	visit(root, true)
	return r
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `go test ./internal/figma/ -v -run 'Walk|Vector|Hidden'`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit (both repos)**

```bash
# API repo
git add internal/figma/walker.go internal/figma/walker_test.go internal/figma/testdata/icons.json
git commit -m "feat(figma): walk node tree for assets and vector nodes"
# editor repo
git add tests/fixtures/figma/icons.json
git commit -m "test(figma): add shared icons fixture"
```

---

### Task 4: Asset downloader (API)

**Files:**
- Create: `internal/figma/download.go`
- Test: `internal/figma/download_test.go`

**Interfaces:**
- Produces: `type Downloader func(ctx context.Context, rawURL string) ([]byte, error)`; `NewDownloader(hc *http.Client, maxBytes int64, allow func(host string) bool) Downloader`; `AllowedAssetHost(host string) bool`; `const MaxAssetBytes = 10 << 20`.

- [ ] **Step 1: Write the failing test** — `internal/figma/download_test.go`

```go
package figma

import (
	"context"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func only(host string) func(string) bool { return func(h string) bool { return h == host } }

func TestAllowedAssetHost(t *testing.T) {
	cases := map[string]bool{
		"s3-alpha-sig.figma.com":                      true,
		"figma.com":                                   true,
		"figma-alpha-api.s3.us-west-2.amazonaws.com": true,
		"figma.com.evil.test":                         false,
		"evilfigma.com":                               false,
		"127.0.0.1":                                   false,
	}
	for host, want := range cases {
		if got := AllowedAssetHost(host); got != want {
			t.Errorf("AllowedAssetHost(%q) = %v, want %v", host, got, want)
		}
	}
}

func TestDownloaderFetchesAllowedHTTPS(t *testing.T) {
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.Write([]byte("png-bytes")) }))
	defer srv.Close()
	dl := NewDownloader(srv.Client(), 100, only("127.0.0.1"))
	got, err := dl(context.Background(), srv.URL+"/a.png")
	if err != nil || string(got) != "png-bytes" {
		t.Fatalf("got %q, %v", got, err)
	}
}

func TestDownloaderRejectsPlainHTTPAndOtherHosts(t *testing.T) {
	dl := NewDownloader(http.DefaultClient, 100, only("127.0.0.1"))
	if _, err := dl(context.Background(), "http://127.0.0.1/a.png"); err == nil {
		t.Error("plain http accepted")
	}
	if _, err := dl(context.Background(), "https://example.com/a.png"); err == nil {
		t.Error("other host accepted")
	}
}

func TestDownloaderRejectsOversizedBodies(t *testing.T) {
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.Write([]byte(strings.Repeat("x", 11))) }))
	defer srv.Close()
	if _, err := NewDownloader(srv.Client(), 10, only("127.0.0.1"))(context.Background(), srv.URL); err == nil {
		t.Fatal("11-byte body accepted with a 10-byte limit")
	}
}

// Review Focus 3: a redirect must not escape the allowlist.
func TestDownloaderRejectsRedirectToDisallowedHost(t *testing.T) {
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/start" {
			_, port, _ := net.SplitHostPort(r.Host)
			http.Redirect(w, r, "https://localhost:"+port+"/target", http.StatusFound)
			return
		}
		w.Write([]byte("should not be read"))
	}))
	defer srv.Close()
	if _, err := NewDownloader(srv.Client(), 100, only("127.0.0.1"))(context.Background(), srv.URL+"/start"); err == nil {
		t.Fatal("redirect to localhost was followed")
	}
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `go test ./internal/figma/ -run 'Download|AllowedAssetHost'`
Expected: FAIL (`undefined: NewDownloader`).

- [ ] **Step 3: Implement** — `internal/figma/download.go`

```go
package figma

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const (
	MaxAssetBytes   = 10 << 20
	downloadTimeout = 15 * time.Second
	maxRedirects    = 5
)

// Downloader fetches one Figma-hosted asset.
type Downloader func(ctx context.Context, rawURL string) ([]byte, error)

// AllowedAssetHost accepts the hosts Figma serves rendered images and fills
// from. URLs come from Figma's API responses, never from the user.
func AllowedAssetHost(host string) bool {
	h := strings.ToLower(host)
	return h == "figma.com" || strings.HasSuffix(h, ".figma.com") || strings.HasSuffix(h, ".amazonaws.com")
}

func NewDownloader(hc *http.Client, maxBytes int64, allow func(host string) bool) Downloader {
	client := *hc
	client.CheckRedirect = func(req *http.Request, via []*http.Request) error {
		if len(via) >= maxRedirects {
			return errors.New("figma asset: too many redirects")
		}
		if req.URL.Scheme != "https" || !allow(req.URL.Hostname()) {
			return fmt.Errorf("figma asset: redirect to %q not allowed", req.URL.Hostname())
		}
		return nil
	}
	return func(ctx context.Context, rawURL string) ([]byte, error) {
		u, err := url.Parse(rawURL)
		if err != nil || u.Scheme != "https" || !allow(u.Hostname()) {
			return nil, fmt.Errorf("figma asset: host not allowed: %q", rawURL)
		}
		ctx, cancel := context.WithTimeout(ctx, downloadTimeout)
		defer cancel()
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
		if err != nil {
			return nil, err
		}
		resp, err := client.Do(req)
		if err != nil {
			return nil, err
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return nil, fmt.Errorf("figma asset: status %d", resp.StatusCode)
		}
		data, err := io.ReadAll(io.LimitReader(resp.Body, maxBytes+1))
		if err != nil {
			return nil, err
		}
		if int64(len(data)) > maxBytes {
			return nil, fmt.Errorf("figma asset: larger than %d bytes", maxBytes)
		}
		return data, nil
	}
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `go test ./internal/figma/ -v -run 'Download|AllowedAssetHost'`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add internal/figma/download.go internal/figma/download_test.go
git commit -m "feat(figma): add allowlisted, size-bounded asset downloader"
```

---

### Task 5: `ImageService.UploadBytes` (API)

**Files:**
- Modify: `internal/services/image.service.go` (add method after `UploadBase64`, ~line 192)
- Modify: `internal/services/interface.go:74-84` (add to `ImageServiceInterface`)
- Test: `internal/services/image_test.go` (add a variant to `TestImageService_Uploads`, ~line 130)

**Interfaces:**
- Produces: `(*ImageService).UploadBytes(ctx context.Context, userID string, imageName *string, data []byte) (*models.ImageUploadResponse, error)`.

- [ ] **Step 1: Write the failing test** — in `TestImageService_Uploads`, add to `variants`:

```go
		{"bytes", func(ctx context.Context, s *ImageService, uid string) (*models.ImageUploadResponse, error) {
			return s.UploadBytes(ctx, uid, &name, pngRaw)
		}},
```

And a standalone test at the end of the file:

```go
func TestImageService_UploadBytesRejectsNonImagesAndOversize(t *testing.T) {
	s := NewImageServiceWithBaseURL(&fkImageRepo{}, &fakeObjectStorage{}, "https://api.example.com")
	if _, err := s.UploadBytes(context.Background(), "u", nil, []byte("<svg onload=alert(1)>")); err == nil {
		t.Error("svg/text accepted")
	}
	big := append([]byte("\x89PNG\r\n\x1a\n"), make([]byte, maxImageUploadBytes)...)
	if _, err := s.UploadBytes(context.Background(), "u", nil, big); err == nil {
		t.Error("oversized image accepted")
	}
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `go test ./internal/services/ -run 'TestImageService_Upload'`
Expected: FAIL (`s.UploadBytes undefined`).

- [ ] **Step 3: Implement** — add to `image.service.go` after `UploadBase64`:

```go
// UploadBytes stores raw image bytes fetched server-side (e.g. Figma assets).
// The content type comes from the magic bytes, as for uploads.
func (s *ImageService) UploadBytes(ctx context.Context, userID string, imageName *string, data []byte) (*models.ImageUploadResponse, error) {
	if userID == "" {
		return nil, errors.New("userId is required")
	}
	if len(data) == 0 {
		return nil, errors.New("image data is required")
	}
	if int64(len(data)) > maxImageUploadBytes {
		return nil, errors.New("image exceeds maximum allowed size of 10MB")
	}
	if s.storage == nil {
		return nil, errors.New("image upload service is not configured")
	}
	contentType, err := DetectImageContentType(bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	return s.persistUploadedObject(ctx, userID, imageName, bytes.NewReader(data), int64(len(data)), contentType)
}
```

Add to `ImageServiceInterface` in `interface.go`:

```go
	UploadBytes(ctx context.Context, userID string, imageName *string, data []byte) (*models.ImageUploadResponse, error)
```

Then check other implementers compile: `grep -rn "ImageServiceInterface" internal`. The handler test stub embeds the interface, so it needs nothing.

- [ ] **Step 4: Run tests**

Run: `go test ./internal/services/ ./internal/handlers/ -run 'Image'`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add internal/services/image.service.go internal/services/interface.go internal/services/image_test.go
git commit -m "feat(images): add UploadBytes for server-fetched images"
```

---

### Task 6: Model, migration, repository, service, handler, routes (API)

**Files:**
- Create: `migrations/20261206120000_user_integrations.sql`
- Create: `internal/models/userIntegration.go`
- Create: `internal/repositories/userIntegration.repository.go`
- Modify: `internal/repositories/interface.repository.go` (interface near line 369; struct field at line 392; constructor at line 415)
- Create: `internal/figma/service.go`
- Test: `internal/figma/service_test.go`
- Create: `internal/handlers/figma.handler.go`
- Test: `internal/handlers/figma_handler_test.go`
- Create: `internal/routes/figma.routes.go`
- Modify: `internal/routes/routes.go:59` (register after `RegisterImages`)

**Interfaces:**
- Consumes: everything from Tasks 1–5.
- Produces (HTTP): `GET/PUT/DELETE /api/v1/integrations/figma` → `{ connected: bool, accountHandle?: string }` (DELETE → 204); `POST /api/v1/projects/:projectid/figma/import` body `{ fileKey, nodeId }` → `{ document, assets: Record<string,string>, warnings: string[] }`.

- [ ] **Step 1: Migration + model + repository**

`migrations/20261206120000_user_integrations.sql`

```sql
-- +goose Up
CREATE TABLE IF NOT EXISTS public."UserIntegration" (
    "Id"            VARCHAR(255) PRIMARY KEY,
    "UserId"        VARCHAR(255) NOT NULL,
    "Provider"      VARCHAR(32)  NOT NULL,
    "SecretCipher"  BYTEA        NOT NULL,
    "AccountHandle" VARCHAR(255),
    "CreatedAt"     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    "UpdatedAt"     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT "UserIntegration_UserId_Provider_key" UNIQUE ("UserId", "Provider")
);

-- +goose Down
DROP TABLE IF EXISTS public."UserIntegration";
```

`internal/models/userIntegration.go`

```go
package models

import "time"

// UserIntegration holds a user's credential for a third-party service. The
// secret is sealed (see internal/figma/secretbox.go) and never serialized.
type UserIntegration struct {
	Id            string    `gorm:"primaryKey;column:Id;type:varchar(255)" json:"-"`
	UserId        string    `gorm:"column:UserId;type:varchar(255);not null" json:"-"`
	Provider      string    `gorm:"column:Provider;type:varchar(32);not null" json:"provider"`
	SecretCipher  []byte    `gorm:"column:SecretCipher;not null" json:"-"`
	AccountHandle *string   `gorm:"column:AccountHandle;type:varchar(255)" json:"accountHandle,omitempty"`
	CreatedAt     time.Time `gorm:"column:CreatedAt" json:"createdAt"`
	UpdatedAt     time.Time `gorm:"column:UpdatedAt" json:"updatedAt"`
}

func (UserIntegration) TableName() string {
	return `public."UserIntegration"`
}
```

`internal/repositories/userIntegration.repository.go`

```go
package repositories

import (
	"context"
	"errors"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"my-go-app/internal/models"
)

type UserIntegrationRepository struct{ db *gorm.DB }

func NewUserIntegrationRepository(db *gorm.DB) UserIntegrationRepositoryInterface {
	return &UserIntegrationRepository{db: db}
}

// Get returns nil, nil when the user has no integration for provider.
func (r *UserIntegrationRepository) Get(ctx context.Context, userID, provider string) (*models.UserIntegration, error) {
	var out models.UserIntegration
	err := r.db.WithContext(ctx).
		Where(`"UserId" = ? AND "Provider" = ?`, userID, provider).
		First(&out).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &out, nil
}

func (r *UserIntegrationRepository) Upsert(ctx context.Context, in *models.UserIntegration) error {
	return r.db.WithContext(ctx).Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "UserId"}, {Name: "Provider"}},
		DoUpdates: clause.AssignmentColumns([]string{"SecretCipher", "AccountHandle", "UpdatedAt"}),
	}).Create(in).Error
}

func (r *UserIntegrationRepository) Delete(ctx context.Context, userID, provider string) error {
	return r.db.WithContext(ctx).
		Where(`"UserId" = ? AND "Provider" = ?`, userID, provider).
		Delete(&models.UserIntegration{}).Error
}
```

In `interface.repository.go` add the interface (next to `AgentTokenRepositoryInterface`):

```go
type UserIntegrationRepositoryInterface interface {
	Get(ctx context.Context, userID, provider string) (*models.UserIntegration, error)
	Upsert(ctx context.Context, in *models.UserIntegration) error
	Delete(ctx context.Context, userID, provider string) error
}
```

Add field `UserIntegrationRepository UserIntegrationRepositoryInterface` to `Repositories` and `UserIntegrationRepository: NewUserIntegrationRepository(db),` to `NewRepositories`.

Run: `go build ./...`. Expected: success.

- [ ] **Step 2: Write the failing service test** — `internal/figma/service_test.go`

```go
package figma

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"path"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"

	"my-go-app/internal/models"
)

type fakeStore struct{ row *models.UserIntegration }

func (s *fakeStore) Get(_ context.Context, userID, provider string) (*models.UserIntegration, error) {
	if s.row != nil && s.row.UserId == userID && s.row.Provider == provider {
		return s.row, nil
	}
	return nil, nil
}
func (s *fakeStore) Upsert(_ context.Context, in *models.UserIntegration) error {
	cp := *in
	s.row = &cp
	return nil
}
func (s *fakeStore) Delete(context.Context, string, string) error { s.row = nil; return nil }

type fakeAPI struct {
	meErr    error
	nodes    json.RawMessage
	nodesErr error
	fills    map[string]string
	renders  map[string]string
}

func (a *fakeAPI) Me(context.Context, string) (Me, error) {
	return Me{Handle: "ada"}, a.meErr
}
func (a *fakeAPI) Nodes(context.Context, string, string, string) (json.RawMessage, error) {
	return a.nodes, a.nodesErr
}
func (a *fakeAPI) ImageFills(context.Context, string, string) (map[string]string, error) {
	return a.fills, nil
}
func (a *fakeAPI) RenderPNG(_ context.Context, _, _ string, ids []string) (map[string]string, error) {
	out := map[string]string{}
	for _, id := range ids {
		if u, ok := a.renders[id]; ok {
			out[id] = u
		}
	}
	return out, nil
}

type fakeUploader struct {
	mu    sync.Mutex
	names []string
}

func (u *fakeUploader) UploadBytes(_ context.Context, _ string, name *string, data []byte) (*models.ImageUploadResponse, error) {
	u.mu.Lock()
	defer u.mu.Unlock()
	u.names = append(u.names, *name)
	return &models.ImageUploadResponse{ImageId: "img", ImageLink: "https://cdn.test/" + string(data)}, nil
}

func fakeDownload(_ context.Context, src string) ([]byte, error) {
	if strings.Contains(src, "broken") {
		return nil, errors.New("boom")
	}
	return []byte(path.Base(src)), nil
}

func newTestService(t *testing.T, api *fakeAPI, store *fakeStore) *Service {
	t.Helper()
	box, err := NewSecretBox(bytes.Repeat([]byte{7}, 32))
	if err != nil {
		t.Fatal(err)
	}
	s := NewService(store, box, api, &fakeUploader{}, fakeDownload)
	s.now = func() time.Time { return time.Unix(0, 0) }
	return s
}

func connected(t *testing.T, s *Service) {
	t.Helper()
	if _, err := s.Connect(context.Background(), "u1", "figd_tok"); err != nil {
		t.Fatal(err)
	}
}

func TestConnectStoresSealedTokenOnly(t *testing.T) {
	store := &fakeStore{}
	s := newTestService(t, &fakeAPI{}, store)
	st, err := s.Connect(context.Background(), "u1", "  figd_tok  ")
	if err != nil || !st.Connected || st.AccountHandle != "ada" {
		t.Fatalf("Connect = %+v, %v", st, err)
	}
	if bytes.Contains(store.row.SecretCipher, []byte("figd_tok")) {
		t.Fatal("token stored in plaintext")
	}
	if got, _ := s.Status(context.Background(), "u1"); !got.Connected || got.AccountHandle != "ada" {
		t.Fatalf("Status = %+v", got)
	}
}

func TestConnectRejectsInvalidToken(t *testing.T) {
	store := &fakeStore{}
	s := newTestService(t, &fakeAPI{meErr: ErrTokenInvalid}, store)
	if _, err := s.Connect(context.Background(), "u1", "bad"); !errors.Is(err, ErrTokenInvalid) {
		t.Fatalf("err = %v", err)
	}
	if _, err := s.Connect(context.Background(), "u1", "   "); !errors.Is(err, ErrTokenInvalid) {
		t.Fatalf("blank: err = %v", err)
	}
	if store.row != nil {
		t.Fatal("invalid token was stored")
	}
}

func TestWithoutKeyConnectAndImportAreUnavailable(t *testing.T) {
	s := NewService(&fakeStore{}, nil, &fakeAPI{}, &fakeUploader{}, fakeDownload)
	if _, err := s.Connect(context.Background(), "u1", "tok"); !errors.Is(err, ErrUnavailable) {
		t.Errorf("Connect err = %v", err)
	}
	if _, err := s.Import(context.Background(), "u1", "FILEKEY1234", "1:2"); !errors.Is(err, ErrUnavailable) {
		t.Errorf("Import err = %v", err)
	}
}

func TestImportValidatesInputAndConnection(t *testing.T) {
	s := newTestService(t, &fakeAPI{}, &fakeStore{})
	for _, tc := range []struct{ key, node string }{{"short", "1:2"}, {"FILEKEY1234", "1-2"}, {"FILEKEY1234", "x"}, {"FILE/KEY123", "1:2"}} {
		if _, err := s.Import(context.Background(), "u1", tc.key, tc.node); !errors.Is(err, ErrBadRequest) {
			t.Errorf("%q %q: err = %v", tc.key, tc.node, err)
		}
	}
	if _, err := s.Import(context.Background(), "u1", "FILEKEY1234", "I1:2;3:4"); !errors.Is(err, ErrNotConnected) {
		t.Errorf("not connected: err = %v", err)
	}
}

func TestImportForbiddenIsTokenOrAccess(t *testing.T) {
	api := &fakeAPI{nodesErr: ErrForbidden}
	s := newTestService(t, api, &fakeStore{})
	connected(t, s)

	if _, err := s.Import(context.Background(), "u1", "FILEKEY1234", "1:2"); !errors.Is(err, ErrNoAccess) {
		t.Errorf("token ok: err = %v, want no access", err)
	}
	api.meErr = ErrTokenInvalid
	if _, err := s.Import(context.Background(), "u1", "FILEKEY1234", "1:2"); !errors.Is(err, ErrTokenInvalid) {
		t.Errorf("token bad: err = %v, want token invalid", err)
	}
}

func TestImportEnforcesLimits(t *testing.T) {
	raw, _ := loadFixture(t, "icons.json")
	api := &fakeAPI{nodes: raw}
	s := newTestService(t, api, &fakeStore{})
	connected(t, s)

	s.limits.MaxNodes = 5
	if _, err := s.Import(context.Background(), "u1", "FILEKEY1234", "1:1"); !errors.Is(err, ErrTooLarge) {
		t.Errorf("nodes: err = %v", err)
	}
	s.limits.MaxNodes = 100
	s.limits.MaxAssets = 3
	if _, err := s.Import(context.Background(), "u1", "FILEKEY1234", "1:1"); !errors.Is(err, ErrTooManyAssets) {
		t.Errorf("assets: err = %v", err)
	}
}

func TestImportRehostsAssetsAndReportsFailures(t *testing.T) {
	raw, _ := loadFixture(t, "icons.json")
	api := &fakeAPI{
		nodes:   raw,
		fills:   map[string]string{"abc123": "https://s3-alpha.figma.com/fill-abc"},
		renders: map[string]string{"2:1": "https://figma.com/r/star", "2:3": "https://figma.com/r/broken", "2:7": "https://figma.com/r/dot"},
	}
	s := newTestService(t, api, &fakeStore{})
	connected(t, s)

	res, err := s.Import(context.Background(), "u1", "FILEKEY1234", "1:1")
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]string{
		"image:abc123": "https://cdn.test/fill-abc",
		"vector:2:1":   "https://cdn.test/star",
		"vector:2:7":   "https://cdn.test/dot",
	}
	if !reflect.DeepEqual(res.Assets, want) {
		t.Errorf("Assets = %v", res.Assets)
	}
	if !reflect.DeepEqual(res.Warnings, []string{"1 image could not be imported"}) {
		t.Errorf("Warnings = %v", res.Warnings)
	}
	if string(res.Document) != string(raw) {
		t.Error("document was modified")
	}
}

func TestDisconnect(t *testing.T) {
	store := &fakeStore{}
	s := newTestService(t, &fakeAPI{}, store)
	connected(t, s)
	if err := s.Disconnect(context.Background(), "u1"); err != nil || store.row != nil {
		t.Fatalf("Disconnect: %v, row=%v", err, store.row)
	}
}
```

- [ ] **Step 3: Run test to verify it fails**

Run: `go test ./internal/figma/ -run 'Connect|Import|Disconnect|WithoutKey'`
Expected: FAIL (`undefined: NewService`).

- [ ] **Step 4: Implement** — `internal/figma/service.go`

```go
package figma

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/lucsky/cuid"

	"my-go-app/internal/models"
)

const Provider = "figma"

var (
	fileKeyPattern = regexp.MustCompile(`^[A-Za-z0-9]{10,128}$`)
	nodeIDPattern  = regexp.MustCompile(`^I?\d+:\d+(;\d+:\d+)*$`)
)

type Store interface {
	Get(ctx context.Context, userID, provider string) (*models.UserIntegration, error)
	Upsert(ctx context.Context, in *models.UserIntegration) error
	Delete(ctx context.Context, userID, provider string) error
}

type API interface {
	Me(ctx context.Context, token string) (Me, error)
	Nodes(ctx context.Context, token, fileKey, nodeID string) (json.RawMessage, error)
	ImageFills(ctx context.Context, token, fileKey string) (map[string]string, error)
	RenderPNG(ctx context.Context, token, fileKey string, ids []string) (map[string]string, error)
}

type ImageUploader interface {
	UploadBytes(ctx context.Context, userID string, imageName *string, data []byte) (*models.ImageUploadResponse, error)
}

type Limits struct {
	MaxNodes      int
	MaxAssets     int
	Concurrency   int
	ImportTimeout time.Duration
}

var DefaultLimits = Limits{MaxNodes: 2000, MaxAssets: 60, Concurrency: 4, ImportTimeout: 60 * time.Second}

type Status struct {
	Connected     bool   `json:"connected"`
	AccountHandle string `json:"accountHandle,omitempty"`
}

type ImportResult struct {
	Document json.RawMessage   `json:"document"`
	Assets   map[string]string `json:"assets"`
	Warnings []string          `json:"warnings"`
}

type Service struct {
	store    Store
	box      *SecretBox // nil when INTEGRATION_ENCRYPTION_KEY is missing
	api      API
	images   ImageUploader
	download Downloader
	limits   Limits
	now      func() time.Time
}

func NewService(store Store, box *SecretBox, api API, images ImageUploader, download Downloader) *Service {
	return &Service{store: store, box: box, api: api, images: images, download: download, limits: DefaultLimits, now: time.Now}
}

func (s *Service) Status(ctx context.Context, userID string) (Status, error) {
	row, err := s.store.Get(ctx, userID, Provider)
	if err != nil || row == nil {
		return Status{}, err
	}
	st := Status{Connected: true}
	if row.AccountHandle != nil {
		st.AccountHandle = *row.AccountHandle
	}
	return st, nil
}

func (s *Service) Connect(ctx context.Context, userID, token string) (Status, error) {
	if s.box == nil {
		return Status{}, ErrUnavailable
	}
	token = strings.TrimSpace(token)
	if token == "" || len(token) > 256 {
		return Status{}, ErrTokenInvalid
	}
	me, err := s.api.Me(ctx, token)
	if err != nil {
		return Status{}, err
	}
	sealed, err := s.box.Seal([]byte(token), []byte(userID))
	if err != nil {
		return Status{}, err
	}
	handle := me.Handle
	if handle == "" {
		handle = me.Email
	}
	now := s.now()
	row := &models.UserIntegration{
		Id: cuid.New(), UserId: userID, Provider: Provider, SecretCipher: sealed,
		AccountHandle: &handle, CreatedAt: now, UpdatedAt: now,
	}
	if err := s.store.Upsert(ctx, row); err != nil {
		return Status{}, err
	}
	return Status{Connected: true, AccountHandle: handle}, nil
}

func (s *Service) Disconnect(ctx context.Context, userID string) error {
	return s.store.Delete(ctx, userID, Provider)
}

func (s *Service) Import(ctx context.Context, userID, fileKey, nodeID string) (*ImportResult, error) {
	if !fileKeyPattern.MatchString(fileKey) || !nodeIDPattern.MatchString(nodeID) {
		return nil, ErrBadRequest
	}
	if s.box == nil {
		return nil, ErrUnavailable
	}
	token, err := s.token(ctx, userID)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(ctx, s.limits.ImportTimeout)
	defer cancel()

	doc, err := s.api.Nodes(ctx, token, fileKey, nodeID)
	if err != nil {
		return nil, s.classify(ctx, token, err)
	}
	var root Node
	if err := json.Unmarshal(doc, &root); err != nil {
		return nil, fmt.Errorf("decode figma document: %w", err)
	}
	walk := Walk(root)
	if walk.NodeCount > s.limits.MaxNodes {
		return nil, ErrTooLarge
	}
	expected := len(walk.ImageRefs) + len(walk.VectorIDs)
	if expected > s.limits.MaxAssets {
		return nil, ErrTooManyAssets
	}

	sources := map[string]string{}
	if len(walk.ImageRefs) > 0 {
		fills, err := s.api.ImageFills(ctx, token, fileKey)
		if err != nil {
			return nil, s.classify(ctx, token, err)
		}
		for _, ref := range walk.ImageRefs {
			if u := fills[ref]; u != "" {
				sources["image:"+ref] = u
			}
		}
	}
	if len(walk.VectorIDs) > 0 {
		renders, err := s.api.RenderPNG(ctx, token, fileKey, walk.VectorIDs)
		if err != nil {
			return nil, s.classify(ctx, token, err)
		}
		for _, id := range walk.VectorIDs {
			if u := renders[id]; u != "" {
				sources["vector:"+id] = u
			}
		}
	}

	assets := s.rehost(ctx, userID, sources)
	warnings := []string{}
	if missing := expected - len(assets); missing > 0 {
		noun := "images"
		if missing == 1 {
			noun = "image"
		}
		warnings = append(warnings, fmt.Sprintf("%d %s could not be imported", missing, noun))
	}
	return &ImportResult{Document: doc, Assets: assets, Warnings: warnings}, nil
}

func (s *Service) token(ctx context.Context, userID string) (string, error) {
	row, err := s.store.Get(ctx, userID, Provider)
	if err != nil {
		return "", err
	}
	if row == nil {
		return "", ErrNotConnected
	}
	plain, err := s.box.Open(row.SecretCipher, []byte(userID))
	if err != nil {
		// The key changed or the row is corrupt: the user has to reconnect.
		return "", ErrTokenInvalid
	}
	return string(plain), nil
}

// classify turns Figma's ambiguous 403 into token-invalid or no-access.
func (s *Service) classify(ctx context.Context, token string, err error) error {
	if !errors.Is(err, ErrForbidden) {
		return err
	}
	if _, meErr := s.api.Me(ctx, token); meErr != nil {
		if errors.Is(meErr, ErrTokenInvalid) {
			return ErrTokenInvalid
		}
		return meErr
	}
	return ErrNoAccess
}

var assetNameReplacer = strings.NewReplacer(":", "-", ";", "-")

func (s *Service) rehost(ctx context.Context, userID string, sources map[string]string) map[string]string {
	out := make(map[string]string, len(sources))
	var mu sync.Mutex
	var wg sync.WaitGroup
	sem := make(chan struct{}, s.limits.Concurrency)
	for key, src := range sources {
		wg.Add(1)
		go func() {
			defer wg.Done()
			select {
			case sem <- struct{}{}:
			case <-ctx.Done():
				return
			}
			defer func() { <-sem }()
			data, err := s.download(ctx, src)
			if err != nil {
				slog.Warn("figma asset download failed", slog.String("asset", key), slog.String("error", err.Error()))
				return
			}
			name := "figma-" + assetNameReplacer.Replace(key)
			resp, err := s.images.UploadBytes(ctx, userID, &name, data)
			if err != nil {
				slog.Warn("figma asset upload failed", slog.String("asset", key), slog.String("error", err.Error()))
				return
			}
			mu.Lock()
			out[key] = resp.ImageLink
			mu.Unlock()
		}()
	}
	wg.Wait()
	return out
}
```

- [ ] **Step 5: Run service tests**

Run: `go test ./internal/figma/ -v`
Expected: PASS (all figma package tests).

- [ ] **Step 6: Write the failing handler test** — `internal/handlers/figma_handler_test.go`

```go
package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v3"

	"my-go-app/internal/figma"
)

type figmaManagerStub struct {
	connectErr error
	importErr  error
	gotImport  [3]string
}

func (s *figmaManagerStub) Status(context.Context, string) (figma.Status, error) {
	return figma.Status{Connected: true, AccountHandle: "ada"}, nil
}
func (s *figmaManagerStub) Connect(_ context.Context, _, _ string) (figma.Status, error) {
	if s.connectErr != nil {
		return figma.Status{}, s.connectErr
	}
	return figma.Status{Connected: true, AccountHandle: "ada"}, nil
}
func (s *figmaManagerStub) Disconnect(context.Context, string) error { return nil }
func (s *figmaManagerStub) Import(_ context.Context, userID, fileKey, nodeID string) (*figma.ImportResult, error) {
	s.gotImport = [3]string{userID, fileKey, nodeID}
	if s.importErr != nil {
		return nil, s.importErr
	}
	return &figma.ImportResult{Document: json.RawMessage(`{"id":"1:1"}`), Assets: map[string]string{}, Warnings: []string{}}, nil
}

func figmaApp(stub *figmaManagerStub) *fiber.App {
	app := fiber.New()
	h := NewFigmaHandler(stub)
	app.Use(func(c fiber.Ctx) error { c.Locals("userId", "user-1"); return c.Next() })
	app.Get("/integrations/figma", h.Status)
	app.Put("/integrations/figma", h.Connect)
	app.Delete("/integrations/figma", h.Disconnect)
	app.Post("/projects/:projectid/figma/import", h.Import)
	return app
}

func doJSON(t *testing.T, app *fiber.App, method, url, body string) (int, string) {
	t.Helper()
	req := httptest.NewRequest(method, url, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, string(raw)
}

func TestFigmaConnectNeverEchoesToken(t *testing.T) {
	status, body := doJSON(t, figmaApp(&figmaManagerStub{}), "PUT", "/integrations/figma", `{"token":"figd_supersecret"}`)
	if status != 200 || strings.Contains(body, "figd_supersecret") || !strings.Contains(body, `"accountHandle":"ada"`) {
		t.Fatalf("status=%d body=%s", status, body)
	}
}

func TestFigmaErrorsUseCodes(t *testing.T) {
	status, body := doJSON(t, figmaApp(&figmaManagerStub{connectErr: figma.ErrTokenInvalid}), "PUT", "/integrations/figma", `{"token":"x"}`)
	if status != 400 || !strings.Contains(body, `"error":"figma_token_invalid"`) {
		t.Fatalf("connect: status=%d body=%s", status, body)
	}
	status, body = doJSON(t, figmaApp(&figmaManagerStub{importErr: figma.ErrTooLarge}), "POST", "/projects/p1/figma/import", `{"fileKey":"FILEKEY1234","nodeId":"1:2"}`)
	if status != 413 || !strings.Contains(body, `"error":"figma_too_large"`) {
		t.Fatalf("import: status=%d body=%s", status, body)
	}
	status, _ = doJSON(t, figmaApp(&figmaManagerStub{importErr: errors.New("db down")}), "POST", "/projects/p1/figma/import", `{"fileKey":"FILEKEY1234","nodeId":"1:2"}`)
	if status != 500 {
		t.Fatalf("unknown error: status=%d", status)
	}
}

func TestFigmaImportPassesUserAndTarget(t *testing.T) {
	stub := &figmaManagerStub{}
	status, body := doJSON(t, figmaApp(stub), "POST", "/projects/p1/figma/import", `{"fileKey":"FILEKEY1234","nodeId":"1:2"}`)
	if status != 200 || !strings.Contains(body, `"document":{"id":"1:1"}`) {
		t.Fatalf("status=%d body=%s", status, body)
	}
	if stub.gotImport != [3]string{"user-1", "FILEKEY1234", "1:2"} {
		t.Fatalf("Import got %v", stub.gotImport)
	}
}
```

- [ ] **Step 7: Run to verify it fails**

Run: `go test ./internal/handlers/ -run Figma`
Expected: FAIL (`undefined: NewFigmaHandler`).

- [ ] **Step 8: Implement** — `internal/handlers/figma.handler.go`

```go
package handlers

import (
	"context"
	"errors"
	"time"

	"github.com/gofiber/fiber/v3"

	"my-go-app/internal/figma"
	"my-go-app/pkg/utils"
)

type FigmaManager interface {
	Status(ctx context.Context, userID string) (figma.Status, error)
	Connect(ctx context.Context, userID, token string) (figma.Status, error)
	Disconnect(ctx context.Context, userID string) error
	Import(ctx context.Context, userID, fileKey, nodeID string) (*figma.ImportResult, error)
}

type FigmaHandler struct{ manager FigmaManager }

func NewFigmaHandler(manager FigmaManager) *FigmaHandler { return &FigmaHandler{manager: manager} }

type figmaConnectRequest struct {
	Token string `json:"token"`
}

type figmaImportRequest struct {
	FileKey string `json:"fileKey"`
	NodeID  string `json:"nodeId"`
}

func sendFigmaError(c fiber.Ctx, err error) error {
	var coded *figma.CodedError
	if errors.As(err, &coded) {
		return utils.SendError(c, coded.Status, coded.Code, nil)
	}
	return utils.SendError(c, fiber.StatusInternalServerError, "figma_failed", err)
}

func (h *FigmaHandler) Status(c fiber.Ctx) error {
	userID, err := utils.RequireUserID(c)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	st, err := h.manager.Status(ctx, userID)
	if err != nil {
		return sendFigmaError(c, err)
	}
	return utils.SendJSON(c, fiber.StatusOK, st)
}

func (h *FigmaHandler) Connect(c fiber.Ctx) error {
	userID, err := utils.RequireUserID(c)
	if err != nil {
		return err
	}
	req := new(figmaConnectRequest)
	if err := c.Bind().Body(req); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	st, err := h.manager.Connect(ctx, userID, req.Token)
	if err != nil {
		return sendFigmaError(c, err)
	}
	return utils.SendJSON(c, fiber.StatusOK, st)
}

func (h *FigmaHandler) Disconnect(c fiber.Ctx) error {
	userID, err := utils.RequireUserID(c)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := h.manager.Disconnect(ctx, userID); err != nil {
		return sendFigmaError(c, err)
	}
	return utils.SendNoContent(c)
}

func (h *FigmaHandler) Import(c fiber.Ctx) error {
	userID, err := utils.RequireUserID(c)
	if err != nil {
		return err
	}
	req := new(figmaImportRequest)
	if err := c.Bind().Body(req); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 70*time.Second)
	defer cancel()
	res, err := h.manager.Import(ctx, userID, req.FileKey, req.NodeID)
	if err != nil {
		return sendFigmaError(c, err)
	}
	return utils.SendJSON(c, fiber.StatusOK, res)
}
```

`internal/routes/figma.routes.go`

```go
package routes

import (
	"log/slog"
	"net/http"

	"github.com/gofiber/fiber/v3"

	"my-go-app/internal/authz"
	"my-go-app/internal/figma"
	"my-go-app/internal/handlers"
	"my-go-app/internal/repositories"
	"my-go-app/internal/services"
)

func RegisterFigma(group fiber.Router, repos *repositories.Repositories, storage services.ObjectStorage) {
	box, err := figma.NewSecretBoxFromEnv()
	if err != nil {
		slog.Warn("figma import disabled", slog.String("reason", err.Error()))
		box = nil
	}
	service := figma.NewService(
		repos.UserIntegrationRepository,
		box,
		figma.NewClient(figma.DefaultBaseURL, nil),
		services.NewImageService(repos.ImageRepository, storage),
		figma.NewDownloader(&http.Client{}, figma.MaxAssetBytes, figma.AllowedAssetHost),
	)
	handler := handlers.NewFigmaHandler(service)
	authorizer := services.NewProjectAuthorizer(repos.ProjectRepository)

	group.Get("/integrations/figma", handler.Status)
	group.Put("/integrations/figma", handler.Connect)
	group.Delete("/integrations/figma", handler.Disconnect)
	group.Post("/projects/:projectid/figma/import", authorizer.RequireProjectPermission("projectid", authz.PermElementCreate), handler.Import)
}
```

In `routes.go`, after `RegisterImages(publicGroup, privateGroup, repos, storage)`:

```go
	RegisterFigma(privateGroup, repos, storage)
```

- [ ] **Step 9: Run all affected Go tests**

Run: `go vet ./internal/... && go test ./internal/figma/... ./internal/handlers/... ./internal/services/... ./internal/routes/...`
Expected: PASS, including `TestNoRouteIsShadowed` (it registers routes with nil deps, so `RegisterFigma` must not panic without the env var).

- [ ] **Step 10: Commit**

```bash
git add migrations/20261206120000_user_integrations.sql internal/models/userIntegration.go \
  internal/repositories/userIntegration.repository.go internal/repositories/interface.repository.go \
  internal/figma/service.go internal/figma/service_test.go \
  internal/handlers/figma.handler.go internal/handlers/figma_handler_test.go \
  internal/routes/figma.routes.go internal/routes/routes.go
git commit -m "feat(figma): connect, status and import endpoints"
```

---

### Task 7: Figma types, vector rule, URL parser (editor)

**Files:**
- Create: `apps/editor/src/features/editor/lib/figma/figmaTypes.ts`, `isVectorLike.ts`, `parseFigmaUrl.ts`
- Test: `tests/figma-vector.test.ts`, `tests/figma-url.test.ts`

**Interfaces:**
- Produces: types `FigmaColor, FigmaPaint, FigmaEffect, FigmaTypeStyle, FigmaRect, FigmaNode`; `isVisible(x: { visible?: boolean }): boolean`; `isVectorLike(node: FigmaNode): boolean`; `interface FigmaTarget { fileKey: string; nodeId: string }`; `parseFigmaUrl(input: string): { ok: true; target: FigmaTarget } | { ok: false; error: string }`.

- [ ] **Step 1: Write the failing tests**

`tests/figma-vector.test.ts`

```ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isVectorLike } from "../apps/editor/src/features/editor/lib/figma/isVectorLike";
import type { FigmaNode } from "../apps/editor/src/features/editor/lib/figma/figmaTypes";

const icons = JSON.parse(readFileSync(new URL("./fixtures/figma/icons.json", import.meta.url), "utf8")) as FigmaNode;

// Mirrors TestWalkIconsFixture in webbuilder.api.go/internal/figma/walker_test.go.
test("isVectorLike matches the Go walker on the shared fixture", () => {
  const vectorChildren = (icons.children ?? []).filter((c) => c.visible !== false && isVectorLike(c)).map((c) => c.id);
  assert.deepEqual(vectorChildren, ["2:1", "2:3"]);
  const row = icons.children!.find((c) => c.id === "2:6")!;
  assert.equal(isVectorLike(row), false);
  assert.equal(isVectorLike(row.children![0]), true);
});

test("a frame whose children are all hidden is not vector-like", () => {
  const empty = icons.children!.find((c) => c.id === "2:8")!;
  assert.equal(isVectorLike(empty), false);
});

test("text and auto-layout frames are never vector-like", () => {
  assert.equal(isVectorLike({ id: "1", name: "t", type: "TEXT" }), false);
  assert.equal(
    isVectorLike({ id: "1", name: "f", type: "FRAME", layoutMode: "VERTICAL", children: [{ id: "2", name: "v", type: "VECTOR" }] }),
    false,
  );
});
```

`tests/figma-url.test.ts`

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseFigmaUrl } from "../apps/editor/src/features/editor/lib/figma/parseFigmaUrl";

test("parses design and file links with dashed node ids", () => {
  assert.deepEqual(parseFigmaUrl("https://www.figma.com/design/AbCdEf123456/My-File?node-id=12-34&t=x"), {
    ok: true,
    target: { fileKey: "AbCdEf123456", nodeId: "12:34" },
  });
  assert.deepEqual(parseFigmaUrl("  https://figma.com/file/AbCdEf123456/x?node-id=1%3A2  "), {
    ok: true,
    target: { fileKey: "AbCdEf123456", nodeId: "1:2" },
  });
});

test("uses the branch key for branch links", () => {
  const r = parseFigmaUrl("https://www.figma.com/design/MainKey123456/branch/BranchKey1234/File?node-id=5-6");
  assert.deepEqual(r, { ok: true, target: { fileKey: "BranchKey1234", nodeId: "5:6" } });
});

test("accepts instance node ids", () => {
  const r = parseFigmaUrl("https://www.figma.com/design/AbCdEf123456/x?node-id=I1-2%3B3-4");
  assert.deepEqual(r, { ok: true, target: { fileKey: "AbCdEf123456", nodeId: "I1:2;3:4" } });
});

test("rejects non-Figma links and links without a node", () => {
  for (const bad of ["not a url", "http://www.figma.com/design/AbCdEf123456/x?node-id=1-2", "https://figma.com.evil.test/design/AbCdEf123456/x?node-id=1-2", "https://www.figma.com/community/file/123"]) {
    const r = parseFigmaUrl(bad);
    assert.equal(r.ok, false, bad);
  }
  const noNode = parseFigmaUrl("https://www.figma.com/design/AbCdEf123456/x");
  assert.deepEqual(noNode, { ok: false, error: "Select a frame in Figma, then use Copy link to selection." });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `node --import tsx --test tests/figma-vector.test.ts tests/figma-url.test.ts`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement**

`figmaTypes.ts`

```ts
/** The subset of the Figma REST node schema the importer reads. */
export interface FigmaColor { r: number; g: number; b: number; a: number }
export interface FigmaVector { x: number; y: number }
export interface FigmaRect { x: number; y: number; width: number; height: number }

export interface FigmaPaint {
  type: "SOLID" | "GRADIENT_LINEAR" | "GRADIENT_RADIAL" | "GRADIENT_ANGULAR" | "GRADIENT_DIAMOND" | "IMAGE" | "EMOJI" | "VIDEO";
  visible?: boolean;
  opacity?: number;
  color?: FigmaColor;
  gradientHandlePositions?: FigmaVector[];
  gradientStops?: { position: number; color: FigmaColor }[];
  imageRef?: string;
  scaleMode?: "FILL" | "FIT" | "CROP" | "TILE";
}

export interface FigmaEffect {
  type: "DROP_SHADOW" | "INNER_SHADOW" | "LAYER_BLUR" | "BACKGROUND_BLUR";
  visible?: boolean;
  radius: number;
  color?: FigmaColor;
  offset?: FigmaVector;
  spread?: number;
}

export interface FigmaTypeStyle {
  fontFamily?: string;
  fontWeight?: number;
  fontSize?: number;
  italic?: boolean;
  textAlignHorizontal?: "LEFT" | "CENTER" | "RIGHT" | "JUSTIFIED";
  letterSpacing?: number;
  lineHeightPx?: number;
  lineHeightPercentFontSize?: number;
  lineHeightUnit?: "PIXELS" | "FONT_SIZE_%" | "INTRINSIC_%";
  textCase?: "ORIGINAL" | "UPPER" | "LOWER" | "TITLE" | "SMALL_CAPS" | "SMALL_CAPS_FORCED";
  textDecoration?: "NONE" | "UNDERLINE" | "STRIKETHROUGH";
  fills?: FigmaPaint[];
}

export type Sizing = "FIXED" | "HUG" | "FILL";

export interface FigmaNode {
  id: string;
  name: string;
  type: string;
  visible?: boolean;
  children?: FigmaNode[];
  absoluteBoundingBox?: FigmaRect | null;
  fills?: FigmaPaint[];
  strokes?: FigmaPaint[];
  strokeWeight?: number;
  individualStrokeWeights?: { top: number; right: number; bottom: number; left: number };
  strokeAlign?: "INSIDE" | "OUTSIDE" | "CENTER";
  strokeDashes?: number[];
  cornerRadius?: number;
  rectangleCornerRadii?: [number, number, number, number];
  opacity?: number;
  effects?: FigmaEffect[];
  clipsContent?: boolean;
  rotation?: number;
  layoutMode?: "NONE" | "HORIZONTAL" | "VERTICAL";
  layoutWrap?: "NO_WRAP" | "WRAP";
  itemSpacing?: number;
  counterAxisSpacing?: number;
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  primaryAxisAlignItems?: "MIN" | "CENTER" | "MAX" | "SPACE_BETWEEN";
  counterAxisAlignItems?: "MIN" | "CENTER" | "MAX" | "BASELINE";
  layoutSizingHorizontal?: Sizing;
  layoutSizingVertical?: Sizing;
  layoutPositioning?: "AUTO" | "ABSOLUTE";
  minWidth?: number | null;
  maxWidth?: number | null;
  minHeight?: number | null;
  maxHeight?: number | null;
  constraints?: {
    horizontal: "LEFT" | "RIGHT" | "CENTER" | "LEFT_RIGHT" | "SCALE";
    vertical: "TOP" | "BOTTOM" | "CENTER" | "TOP_BOTTOM" | "SCALE";
  };
  characters?: string;
  style?: FigmaTypeStyle;
  characterStyleOverrides?: number[];
  styleOverrideTable?: Record<string, FigmaTypeStyle>;
  textAutoResize?: "NONE" | "HEIGHT" | "WIDTH_AND_HEIGHT" | "TRUNCATE";
}
```

`isVectorLike.ts`

```ts
import type { FigmaNode } from "./figmaTypes";

const VECTOR_PRIMITIVES = new Set(["VECTOR", "BOOLEAN_OPERATION", "STAR", "REGULAR_POLYGON"]);
const VECTOR_CONTAINERS = new Set(["GROUP", "FRAME", "COMPONENT", "INSTANCE"]);

export const isVisible = (x: { visible?: boolean }): boolean => x.visible !== false;

/**
 * Mirrors IsVectorLike in webbuilder.api.go/internal/figma/walker.go: the
 * server renders these nodes to PNG. Change both together.
 */
export function isVectorLike(node: FigmaNode): boolean {
  if (VECTOR_PRIMITIVES.has(node.type)) return true;
  if (!VECTOR_CONTAINERS.has(node.type)) return false;
  if (node.layoutMode && node.layoutMode !== "NONE") return false;
  const shown = (node.children ?? []).filter(isVisible);
  return shown.length > 0 && shown.every(isVectorLike);
}
```

`parseFigmaUrl.ts`

```ts
export interface FigmaTarget { fileKey: string; nodeId: string }
export type ParseFigmaUrlResult = { ok: true; target: FigmaTarget } | { ok: false; error: string };

const NOT_FIGMA = "That doesn't look like a Figma frame link.";
const NO_NODE = "Select a frame in Figma, then use Copy link to selection.";
// Same patterns as webbuilder.api.go/internal/figma/service.go.
const KEY = "[A-Za-z0-9]{10,128}";
const PATH = new RegExp(`^/(?:file|design|proto|board)/(${KEY})(?:/branch/(${KEY}))?(?:/|$)`);
const NODE_ID = /^I?\d+:\d+(;\d+:\d+)*$/;

export function parseFigmaUrl(input: string): ParseFigmaUrlResult {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return { ok: false, error: NOT_FIGMA };
  }
  if (url.protocol !== "https:" || !/(^|\.)figma\.com$/.test(url.hostname)) return { ok: false, error: NOT_FIGMA };
  const match = PATH.exec(url.pathname);
  if (!match) return { ok: false, error: NOT_FIGMA };
  const raw = url.searchParams.get("node-id");
  const nodeId = raw?.replace(/-/g, ":");
  if (!nodeId || !NODE_ID.test(nodeId)) return { ok: false, error: NO_NODE };
  return { ok: true, target: { fileKey: match[2] ?? match[1], nodeId } };
}
```

- [ ] **Step 4: Run to verify they pass**

Run: `node --import tsx --test tests/figma-vector.test.ts tests/figma-url.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/editor/src/features/editor/lib/figma/figmaTypes.ts apps/editor/src/features/editor/lib/figma/isVectorLike.ts \
  apps/editor/src/features/editor/lib/figma/parseFigmaUrl.ts tests/figma-vector.test.ts tests/figma-url.test.ts
git commit -m "feat(figma): add node types, vector rule and URL parser"
```

---

### Task 8: Paint mapping (editor)

**Files:**
- Create: `apps/editor/src/features/editor/lib/figma/mapPaint.ts`
- Test: `tests/figma-map-paint.test.ts`

**Interfaces:**
- Consumes: `FigmaNode`, `FigmaPaint`, `FigmaColor`, `isVisible` (Task 7).
- Produces: `type Assets = Readonly<Record<string, string>>`; `interface PaintWarnings { approximatedGradients: number; missingAssets: number }`; `round(n)`, `px(n)`, `cssColor(c, opacity?)`, `linearAngle(p)`, `backgroundStyles(fills, assets, w)`, `borderStyles(node)`, `radiusStyles(node)`, `effectStyles(node)`, `opacityStyles(node)`, `paintStyles(node, assets, w, opts?: { background?: boolean })`, `assetUrl(src)` — all style returns are `CSSProperties`.

- [ ] **Step 1: Write the failing test** — `tests/figma-map-paint.test.ts`

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  backgroundStyles, borderStyles, cssColor, effectStyles, linearAngle, radiusStyles, type PaintWarnings,
} from "../apps/editor/src/features/editor/lib/figma/mapPaint";
import type { FigmaNode } from "../apps/editor/src/features/editor/lib/figma/figmaTypes";

const black = { r: 0, g: 0, b: 0, a: 1 };
const node = (extra: Partial<FigmaNode>): FigmaNode => ({ id: "1", name: "n", type: "RECTANGLE", ...extra });
const warnings = (): PaintWarnings => ({ approximatedGradients: 0, missingAssets: 0 });

test("cssColor uses hex when opaque and rgba otherwise", () => {
  assert.equal(cssColor({ r: 1, g: 0, b: 0, a: 1 }), "#ff0000");
  assert.equal(cssColor(black, 0.5), "rgba(0, 0, 0, 0.5)");
});

test("linearAngle converts Figma handles to CSS angles", () => {
  assert.equal(linearAngle({ type: "GRADIENT_LINEAR", gradientHandlePositions: [{ x: 0.5, y: 0 }, { x: 0.5, y: 1 }] }), 180);
  assert.equal(linearAngle({ type: "GRADIENT_LINEAR", gradientHandlePositions: [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }] }), 90);
});

test("backgroundStyles: solid bottom layer becomes background-color, images become layers", () => {
  const w = warnings();
  assert.deepEqual(backgroundStyles([{ type: "SOLID", color: { r: 1, g: 1, b: 1, a: 1 } }], {}, w), { backgroundColor: "#ffffff" });
  const styles = backgroundStyles(
    [{ type: "SOLID", color: black }, { type: "IMAGE", imageRef: "r1", scaleMode: "FIT" }],
    { "image:r1": "https://cdn.test/a.png" },
    w,
  );
  assert.equal(styles.backgroundColor, "#000000");
  assert.equal(styles.backgroundImage, 'url("https://cdn.test/a.png")');
  assert.equal(styles.backgroundSize, "contain");
  assert.equal(styles.backgroundRepeat, "no-repeat");
});

test("backgroundStyles counts missing assets and approximated gradients, ignores hidden fills", () => {
  const w = warnings();
  backgroundStyles([{ type: "IMAGE", imageRef: "missing" }], {}, w);
  backgroundStyles([{ type: "GRADIENT_ANGULAR", gradientStops: [{ position: 0, color: black }] }], {}, w);
  assert.deepEqual(w, { approximatedGradients: 1, missingAssets: 1 });
  assert.deepEqual(backgroundStyles([{ type: "SOLID", color: black, visible: false }], {}, w), {});
});

test("borderStyles maps stroke align and dashes", () => {
  const stroke = [{ type: "SOLID" as const, color: black }];
  assert.deepEqual(borderStyles(node({ strokes: stroke, strokeWeight: 2 })), { border: "2px solid #000000" });
  assert.deepEqual(borderStyles(node({ strokes: stroke, strokeWeight: 1, strokeAlign: "OUTSIDE" })), { outline: "1px solid #000000" });
  assert.deepEqual(borderStyles(node({ strokes: stroke, strokeWeight: 1, strokeDashes: [4, 4] })), { border: "1px dashed #000000" });
  assert.deepEqual(borderStyles(node({ strokeWeight: 1 })), {});
});

test("radiusStyles handles uniform, per-corner and ellipse radii", () => {
  assert.deepEqual(radiusStyles(node({ cornerRadius: 8 })), { borderRadius: "8px" });
  assert.deepEqual(radiusStyles(node({ rectangleCornerRadii: [8, 8, 0, 0] })), { borderRadius: "8px 8px 0px 0px" });
  assert.deepEqual(radiusStyles(node({ type: "ELLIPSE" })), { borderRadius: "50%" });
});

test("effectStyles maps shadows and halves blur radii", () => {
  const styles = effectStyles(node({
    effects: [
      { type: "DROP_SHADOW", radius: 8, color: { r: 0, g: 0, b: 0, a: 0.25 }, offset: { x: 0, y: 4 } },
      { type: "LAYER_BLUR", radius: 8 },
    ],
  }));
  assert.deepEqual(styles, { boxShadow: "0px 4px 8px 0px rgba(0, 0, 0, 0.25)", filter: "blur(4px)" });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `node --import tsx --test tests/figma-map-paint.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement** — `mapPaint.ts`

```ts
import type { CSSProperties } from "react";
import type { FigmaColor, FigmaNode, FigmaPaint } from "./figmaTypes";
import { isVisible } from "./isVectorLike";

export type Assets = Readonly<Record<string, string>>;
export interface PaintWarnings { approximatedGradients: number; missingAssets: number }

export const round = (n: number): number => Math.round(n * 100) / 100;
export const px = (n: number): string => `${round(n)}px`;

export function cssColor(c: FigmaColor, opacity = 1): string {
  const to255 = (v: number) => Math.round(v * 255);
  const alpha = round(c.a * opacity);
  if (alpha >= 1) return "#" + [c.r, c.g, c.b].map((v) => to255(v).toString(16).padStart(2, "0")).join("");
  return `rgba(${to255(c.r)}, ${to255(c.g)}, ${to255(c.b)}, ${alpha})`;
}

/** Figma handles are in the node's unit square (y down); CSS 0deg points up. */
export function linearAngle(p: FigmaPaint): number {
  const [a, b] = p.gradientHandlePositions ?? [];
  if (!a || !b) return 180;
  const deg = (Math.atan2(b.x - a.x, -(b.y - a.y)) * 180) / Math.PI;
  return round((deg + 360) % 360);
}

export const assetUrl = (src: string): string => `url("${src.replace(/["\\\n]/g, encodeURIComponent)}")`;

const stops = (p: FigmaPaint) =>
  (p.gradientStops ?? []).map((s) => `${cssColor(s.color, p.opacity ?? 1)} ${round(s.position * 100)}%`).join(", ");
const flat = (c: string) => `linear-gradient(${c}, ${c})`;
const BG_SIZE: Record<string, string> = { FILL: "cover", FIT: "contain", CROP: "cover", TILE: "auto" };

interface Layer { image: string; size: string; repeat: string }

function paintLayer(p: FigmaPaint, assets: Assets, w: PaintWarnings): Layer | null {
  const plain = (image: string): Layer => ({ image, size: "auto", repeat: "no-repeat" });
  switch (p.type) {
    case "SOLID":
      return p.color ? plain(flat(cssColor(p.color, p.opacity ?? 1))) : null;
    case "GRADIENT_LINEAR":
      return plain(`linear-gradient(${linearAngle(p)}deg, ${stops(p)})`);
    case "GRADIENT_RADIAL":
      return plain(`radial-gradient(${stops(p)})`);
    case "GRADIENT_ANGULAR":
    case "GRADIENT_DIAMOND": {
      w.approximatedGradients++;
      const first = p.gradientStops?.[0];
      return first ? plain(flat(cssColor(first.color, p.opacity ?? 1))) : null;
    }
    case "IMAGE": {
      const src = p.imageRef ? assets[`image:${p.imageRef}`] : undefined;
      if (!src) {
        w.missingAssets++;
        return null;
      }
      const mode = p.scaleMode ?? "FILL";
      return { image: assetUrl(src), size: BG_SIZE[mode] ?? "cover", repeat: mode === "TILE" ? "repeat" : "no-repeat" };
    }
    default:
      return null;
  }
}

/** Figma lists fills bottom-first; CSS lists background layers top-first. */
export function backgroundStyles(fills: readonly FigmaPaint[] | undefined, assets: Assets, w: PaintWarnings): CSSProperties {
  const visible = (fills ?? []).filter(isVisible);
  if (visible.length === 0) return {};
  const out: CSSProperties = {};
  let layered = visible;
  const [bottom, ...rest] = visible;
  if (bottom.type === "SOLID" && bottom.color) {
    out.backgroundColor = cssColor(bottom.color, bottom.opacity ?? 1);
    layered = rest;
  }
  const layers = layered.map((p) => paintLayer(p, assets, w)).filter((l): l is Layer => l !== null).reverse();
  if (layers.length > 0) {
    out.backgroundImage = layers.map((l) => l.image).join(", ");
    out.backgroundSize = layers.map((l) => l.size).join(", ");
    out.backgroundRepeat = layers.map((l) => l.repeat).join(", ");
    out.backgroundPosition = "center";
  }
  return out;
}

export function borderStyles(node: FigmaNode): CSSProperties {
  const stroke = (node.strokes ?? []).filter(isVisible).find((p) => p.type === "SOLID" && p.color);
  const weight = node.strokeWeight ?? 0;
  const sides = node.individualStrokeWeights;
  if (!stroke?.color || (!weight && !sides)) return {};
  const color = cssColor(stroke.color, stroke.opacity ?? 1);
  const style = node.strokeDashes?.length ? "dashed" : "solid";
  const line = (w: number) => `${px(w)} ${style} ${color}`;
  if (node.strokeAlign === "OUTSIDE") return { outline: line(weight) };
  if (sides) return { borderTop: line(sides.top), borderRight: line(sides.right), borderBottom: line(sides.bottom), borderLeft: line(sides.left) };
  return { border: line(weight) };
}

export function radiusStyles(node: FigmaNode): CSSProperties {
  if (node.type === "ELLIPSE") return { borderRadius: "50%" };
  const corners = node.rectangleCornerRadii;
  if (corners && corners.some((v) => v !== corners[0])) return { borderRadius: corners.map(px).join(" ") };
  const r = corners?.[0] ?? node.cornerRadius;
  return r ? { borderRadius: px(r) } : {};
}

/** Figma blur radius is about twice the CSS blur() standard deviation. */
export function effectStyles(node: FigmaNode): CSSProperties {
  const out: CSSProperties = {};
  const shadows: string[] = [];
  for (const e of (node.effects ?? []).filter(isVisible)) {
    if (e.type === "DROP_SHADOW" || e.type === "INNER_SHADOW") {
      const color = e.color ? cssColor(e.color) : "rgba(0, 0, 0, 0.25)";
      const inset = e.type === "INNER_SHADOW" ? "inset " : "";
      shadows.push(`${inset}${px(e.offset?.x ?? 0)} ${px(e.offset?.y ?? 0)} ${px(e.radius)} ${px(e.spread ?? 0)} ${color}`);
    } else if (e.type === "LAYER_BLUR") {
      out.filter = `blur(${px(e.radius / 2)})`;
    } else if (e.type === "BACKGROUND_BLUR") {
      out.backdropFilter = `blur(${px(e.radius / 2)})`;
    }
  }
  if (shadows.length > 0) out.boxShadow = shadows.join(", ");
  return out;
}

export function opacityStyles(node: FigmaNode): CSSProperties {
  return node.opacity !== undefined && node.opacity < 1 ? { opacity: String(round(node.opacity)) } : {};
}

export function paintStyles(node: FigmaNode, assets: Assets, w: PaintWarnings, opts: { background?: boolean } = {}): CSSProperties {
  return {
    ...(opts.background === false ? {} : backgroundStyles(node.fills, assets, w)),
    ...borderStyles(node),
    ...radiusStyles(node),
    ...effectStyles(node),
    ...opacityStyles(node),
    ...(node.clipsContent ? { overflow: "hidden" } : {}),
  };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `node --import tsx --test tests/figma-map-paint.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/editor/src/features/editor/lib/figma/mapPaint.ts tests/figma-map-paint.test.ts
git commit -m "feat(figma): map fills, strokes, radii and effects to CSS"
```

---

### Task 9: Layout mapping (editor)

**Files:**
- Create: `apps/editor/src/features/editor/lib/figma/mapLayout.ts`
- Test: `tests/figma-map-layout.test.ts`

**Interfaces:**
- Consumes: `FigmaNode` (Task 7), `px`, `round` (Task 8).
- Produces: `isAutoLayout(node): boolean`, `containerStyles(node): CSSProperties`, `childStyles(child, parent): CSSProperties`, `rootStyles(root): CSSProperties`.

- [ ] **Step 1: Write the failing test** — `tests/figma-map-layout.test.ts`

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { childStyles, containerStyles, rootStyles } from "../apps/editor/src/features/editor/lib/figma/mapLayout";
import type { FigmaNode } from "../apps/editor/src/features/editor/lib/figma/figmaTypes";

const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
const frame = (extra: Partial<FigmaNode>): FigmaNode => ({ id: "p", name: "p", type: "FRAME", absoluteBoundingBox: box(0, 0, 200, 100), ...extra });
const child = (extra: Partial<FigmaNode>): FigmaNode => ({ id: "c", name: "c", type: "RECTANGLE", absoluteBoundingBox: box(10, 20, 100, 40), ...extra });

test("containerStyles maps auto-layout to flex", () => {
  assert.deepEqual(
    containerStyles(frame({ layoutMode: "VERTICAL", paddingTop: 16, paddingRight: 16, paddingBottom: 16, paddingLeft: 16, itemSpacing: 8, counterAxisAlignItems: "CENTER" })),
    { display: "flex", flexDirection: "column", padding: "16px", alignItems: "center", gap: "8px" },
  );
  assert.deepEqual(
    containerStyles(frame({ layoutMode: "HORIZONTAL", primaryAxisAlignItems: "SPACE_BETWEEN", itemSpacing: 8, paddingTop: 4, paddingBottom: 4, paddingLeft: 8, paddingRight: 8 })),
    { display: "flex", flexDirection: "row", padding: "4px 8px", justifyContent: "space-between", alignItems: "flex-start" },
  );
  assert.deepEqual(
    containerStyles(frame({ layoutMode: "HORIZONTAL", layoutWrap: "WRAP", itemSpacing: 8, counterAxisSpacing: 12 })),
    { display: "flex", flexDirection: "row", alignItems: "flex-start", flexWrap: "wrap", rowGap: "12px", columnGap: "8px" },
  );
  assert.deepEqual(containerStyles(frame({ layoutMode: "NONE" })), { position: "relative" });
});

test("childStyles sizes flow children by FIXED / FILL / HUG", () => {
  const row = frame({ layoutMode: "HORIZONTAL" });
  assert.deepEqual(childStyles(child({ layoutSizingHorizontal: "FILL", layoutSizingVertical: "FIXED" }), row), {
    flex: "1 1 0", minWidth: "0px", height: "40px",
  });
  assert.deepEqual(childStyles(child({ layoutSizingHorizontal: "HUG", layoutSizingVertical: "FILL" }), row), {
    flexShrink: "0", alignSelf: "stretch",
  });
  assert.deepEqual(childStyles(child({ minWidth: 50, maxWidth: 300 }), row), {
    flexShrink: "0", width: "100px", height: "40px", minWidth: "50px", maxWidth: "300px",
  });
});

test("childStyles positions children of non-auto-layout frames by constraints", () => {
  const p = frame({ layoutMode: "NONE" });
  assert.deepEqual(childStyles(child({}), p), { position: "absolute", left: "10px", width: "100px", top: "20px", height: "40px" });
  assert.deepEqual(childStyles(child({ constraints: { horizontal: "RIGHT", vertical: "BOTTOM" } }), p), {
    position: "absolute", right: "90px", width: "100px", bottom: "40px", height: "40px",
  });
  assert.deepEqual(childStyles(child({ constraints: { horizontal: "LEFT_RIGHT", vertical: "TOP_BOTTOM" } }), p), {
    position: "absolute", left: "10px", right: "90px", top: "20px", bottom: "40px",
  });
  assert.deepEqual(childStyles(child({ constraints: { horizontal: "SCALE", vertical: "TOP" } }), p), {
    position: "absolute", left: "5%", width: "50%", top: "20px", height: "40px",
  });
  assert.deepEqual(childStyles(child({ absoluteBoundingBox: box(50, 30, 100, 40), constraints: { horizontal: "CENTER", vertical: "CENTER" } }), p), {
    position: "absolute", left: "calc(50% + 0px)", width: "100px", top: "calc(50% + 0px)", height: "40px", transform: "translate(-50%, -50%)",
  });
});

test("absolute-positioned children of auto-layout frames are placed absolutely", () => {
  const styles = childStyles(child({ layoutPositioning: "ABSOLUTE" }), frame({ layoutMode: "VERTICAL" }));
  assert.equal(styles.position, "absolute");
});

test("rootStyles centers the section at the frame's width", () => {
  assert.deepEqual(rootStyles(frame({ layoutMode: "NONE", absoluteBoundingBox: box(0, 0, 1440, 800) })), {
    position: "relative", width: "100%", marginLeft: "auto", marginRight: "auto", maxWidth: "1440px", minHeight: "800px",
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `node --import tsx --test tests/figma-map-layout.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement** — `mapLayout.ts`

```ts
import type { CSSProperties } from "react";
import type { FigmaNode } from "./figmaTypes";
import { px, round } from "./mapPaint";

const JUSTIFY = { MIN: "flex-start", CENTER: "center", MAX: "flex-end", SPACE_BETWEEN: "space-between" } as const;
const ALIGN = { MIN: "flex-start", CENTER: "center", MAX: "flex-end", BASELINE: "baseline" } as const;

export const isAutoLayout = (n: FigmaNode): boolean => n.layoutMode === "HORIZONTAL" || n.layoutMode === "VERTICAL";

function padding([t, r, b, l]: number[]): string {
  if (t === r && r === b && b === l) return px(t);
  if (t === b && r === l) return `${px(t)} ${px(r)}`;
  return [t, r, b, l].map(px).join(" ");
}

export function containerStyles(node: FigmaNode): CSSProperties {
  if (!isAutoLayout(node)) return { position: "relative" };
  const out: CSSProperties = { display: "flex", flexDirection: node.layoutMode === "HORIZONTAL" ? "row" : "column" };
  const pad = [node.paddingTop, node.paddingRight, node.paddingBottom, node.paddingLeft].map((v) => v ?? 0);
  if (pad.some((v) => v !== 0)) out.padding = padding(pad);
  const justify = node.primaryAxisAlignItems ?? "MIN";
  if (justify !== "MIN") out.justifyContent = JUSTIFY[justify];
  // Always set: CSS defaults to stretch, Figma to MIN.
  out.alignItems = ALIGN[node.counterAxisAlignItems ?? "MIN"];
  const main = justify === "SPACE_BETWEEN" ? 0 : node.itemSpacing ?? 0;
  if (node.layoutWrap === "WRAP") {
    out.flexWrap = "wrap";
    const cross = node.counterAxisSpacing ?? 0;
    const [rowGap, columnGap] = node.layoutMode === "HORIZONTAL" ? [cross, main] : [main, cross];
    if (rowGap) out.rowGap = px(rowGap);
    if (columnGap) out.columnGap = px(columnGap);
  } else if (main) {
    out.gap = px(main);
  }
  return out;
}

export function childStyles(child: FigmaNode, parent: FigmaNode): CSSProperties {
  if (isAutoLayout(parent) && child.layoutPositioning !== "ABSOLUTE") return flowChildStyles(child, parent);
  return absoluteChildStyles(child, parent);
}

function flowChildStyles(child: FigmaNode, parent: FigmaNode): CSSProperties {
  const out: Record<string, string> = { flexShrink: "0" };
  const box = child.absoluteBoundingBox;
  const horizontal = parent.layoutMode === "HORIZONTAL";
  const sizing = { width: child.layoutSizingHorizontal ?? "FIXED", height: child.layoutSizingVertical ?? "FIXED" };
  for (const axis of ["width", "height"] as const) {
    const isMain = (axis === "width") === horizontal;
    const mode = sizing[axis];
    if (mode === "FIXED" && box) {
      out[axis] = px(box[axis]);
    } else if (mode === "FILL") {
      if (isMain) {
        delete out.flexShrink;
        out.flex = "1 1 0";
        out[axis === "width" ? "minWidth" : "minHeight"] = "0px";
      } else {
        out.alignSelf = "stretch";
      }
    } else if (mode === "HUG" && axis === "width" && child.type === "TEXT" && child.textAutoResize === "WIDTH_AND_HEIGHT") {
      out.width = "max-content";
    }
  }
  for (const key of ["minWidth", "maxWidth", "minHeight", "maxHeight"] as const) {
    const v = child[key];
    if (typeof v === "number") out[key] = px(v);
  }
  return out as CSSProperties;
}

type Axis = "START" | "END" | "CENTER" | "STRETCH" | "SCALE";
const H_AXIS = { LEFT: "START", RIGHT: "END", CENTER: "CENTER", LEFT_RIGHT: "STRETCH", SCALE: "SCALE" } as const;
const V_AXIS = { TOP: "START", BOTTOM: "END", CENTER: "CENTER", TOP_BOTTOM: "STRETCH", SCALE: "SCALE" } as const;
const pct = (v: number) => `${round(v * 100)}%`;

function placeAxis(
  axis: Axis, start: number, end: number, size: number, parentSize: number,
  keys: { start: string; end: string; size: string },
): { styles: Record<string, string>; centered: boolean } {
  switch (axis) {
    case "END":
      return { styles: { [keys.end]: px(end), [keys.size]: px(size) }, centered: false };
    case "STRETCH":
      return { styles: { [keys.start]: px(start), [keys.end]: px(end) }, centered: false };
    case "CENTER":
      return { styles: { [keys.start]: `calc(50% + ${px(start + size / 2 - parentSize / 2)})`, [keys.size]: px(size) }, centered: true };
    case "SCALE":
      return { styles: { [keys.start]: pct(start / parentSize), [keys.size]: pct(size / parentSize) }, centered: false };
    default:
      return { styles: { [keys.start]: px(start), [keys.size]: px(size) }, centered: false };
  }
}

function absoluteChildStyles(child: FigmaNode, parent: FigmaNode): CSSProperties {
  const c = child.absoluteBoundingBox;
  const p = parent.absoluteBoundingBox;
  if (!c || !p) return {};
  const h = H_AXIS[child.constraints?.horizontal ?? "LEFT"];
  const v = V_AXIS[child.constraints?.vertical ?? "TOP"];
  const x = placeAxis(h, c.x - p.x, p.x + p.width - (c.x + c.width), c.width, p.width, { start: "left", end: "right", size: "width" });
  const y = placeAxis(v, c.y - p.y, p.y + p.height - (c.y + c.height), c.height, p.height, { start: "top", end: "bottom", size: "height" });
  const out: Record<string, string> = { position: "absolute", ...x.styles, ...y.styles };
  if (x.centered && y.centered) out.transform = "translate(-50%, -50%)";
  else if (x.centered) out.transform = "translateX(-50%)";
  else if (y.centered) out.transform = "translateY(-50%)";
  return out as CSSProperties;
}

export function rootStyles(root: FigmaNode): CSSProperties {
  const box = root.absoluteBoundingBox;
  const out: CSSProperties = { ...containerStyles(root), width: "100%", marginLeft: "auto", marginRight: "auto" };
  if (box) {
    out.maxWidth = px(box.width);
    if (!isAutoLayout(root)) out.minHeight = px(box.height);
  }
  return out;
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `node --import tsx --test tests/figma-map-layout.test.ts`
Expected: PASS (5 tests). If a `deepEqual` fails only on key order, it doesn't matter: `deepEqual` ignores key order. Fix only value mismatches.

- [ ] **Step 5: Commit**

```bash
git add apps/editor/src/features/editor/lib/figma/mapLayout.ts tests/figma-map-layout.test.ts
git commit -m "feat(figma): map auto-layout, sizing and constraints to CSS"
```

---

### Task 10: Text mapping (editor)

**Files:**
- Create: `apps/editor/src/features/editor/lib/figma/mapText.ts`
- Test: `tests/figma-map-text.test.ts`

**Interfaces:**
- Consumes: `FigmaNode`, `FigmaTypeStyle` (Task 7), `cssColor`, `px`, `round`, `opacityStyles` (Task 8), `isVisible`.
- Produces: `headingLevel(node): 1|2|3|4|5|6|null`; `richContent(node): { html: string; flattenedRuns: number }`; `typographyStyles(node): CSSProperties`; `mapText(node): { template: LeafElementTemplate; fonts: string[]; flattenedRuns: number }`.

- [ ] **Step 1: Write the failing test** — `tests/figma-map-text.test.ts`

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { headingLevel, mapText, richContent, typographyStyles } from "../apps/editor/src/features/editor/lib/figma/mapText";
import type { FigmaNode } from "../apps/editor/src/features/editor/lib/figma/figmaTypes";

const text = (extra: Partial<FigmaNode>): FigmaNode => ({
  id: "t", name: "Body", type: "TEXT", characters: "Hello", style: { fontFamily: "Inter", fontSize: 16, fontWeight: 400 }, ...extra,
});
const overridesFor = (chars: string, from: number, to: number) => Array.from(chars, (_, i) => (i >= from && i < to ? 1 : 0));

test("headingLevel uses the layer name, then font size bands", () => {
  assert.equal(headingLevel(text({ name: "H2 Section title" })), 2);
  assert.equal(headingLevel(text({ style: { fontSize: 48 } })), 1);
  assert.equal(headingLevel(text({ style: { fontSize: 34 } })), 2);
  assert.equal(headingLevel(text({ style: { fontSize: 30 } })), 3);
  assert.equal(headingLevel(text({ style: { fontSize: 16 } })), null);
});

test("richContent escapes HTML and converts newlines", () => {
  assert.equal(richContent(text({ characters: "<b>&\nnext" })).html, "&lt;b&gt;&amp;<br>next");
});

test("richContent wraps bold, italic, underline and strike runs", () => {
  const chars = "Hello bold world";
  const r = richContent(text({ characters: chars, characterStyleOverrides: overridesFor(chars, 6, 10), styleOverrideTable: { 1: { fontWeight: 700 } } }));
  assert.equal(r.html, "Hello <strong>bold</strong> world");
  assert.equal(r.flattenedRuns, 0);
  const em = richContent(text({ characters: "ab", characterStyleOverrides: [1], styleOverrideTable: { 1: { italic: true, textDecoration: "UNDERLINE" } } }));
  assert.equal(em.html, "<em><u>a</u></em>b");
});

test("richContent counts runs whose style can't be expressed", () => {
  const r = richContent(text({ characters: "ab", characterStyleOverrides: [1, 0], styleOverrideTable: { 1: { fills: [{ type: "SOLID", color: { r: 1, g: 0, b: 0, a: 1 } }] } } }));
  assert.equal(r.html, "ab");
  assert.equal(r.flattenedRuns, 1);
});

// Review Focus 1: no characters lost around surrogate pairs.
test("richContent keeps emoji intact next to styled runs", () => {
  const chars = "Hi 👋 there";
  const r = richContent(text({ characters: chars, characterStyleOverrides: overridesFor(chars, 6, chars.length), styleOverrideTable: { 1: { fontWeight: 700 } } }));
  assert.equal(r.html.replace(/<\/?strong>/g, ""), chars);
  assert.ok(r.html.includes("👋"));
});

test("typographyStyles maps font, size, line height, case and color", () => {
  assert.deepEqual(
    typographyStyles(text({
      style: { fontFamily: "JetBrains Mono", fontSize: 14, fontWeight: 500, lineHeightUnit: "PIXELS", lineHeightPx: 20, letterSpacing: 0.5, textAlignHorizontal: "CENTER", textCase: "UPPER", textDecoration: "UNDERLINE" },
      fills: [{ type: "SOLID", color: { r: 0, g: 0, b: 0, a: 1 } }],
    })),
    {
      margin: "0px", fontFamily: '"JetBrains Mono", monospace', fontSize: "14px", fontWeight: "500", lineHeight: "20px",
      letterSpacing: "0.5px", textAlign: "center", textTransform: "uppercase", textDecoration: "underline", color: "#000000",
    },
  );
  assert.equal(typographyStyles(text({ style: { lineHeightUnit: "FONT_SIZE_%", lineHeightPercentFontSize: 150 } })).lineHeight, "1.5");
});

test("mapText builds a Heading with level and reports fonts", () => {
  const r = mapText(text({ name: "Title", characters: "Big", style: { fontFamily: "Inter", fontSize: 48 } }));
  assert.equal(r.template.type, "Heading");
  assert.deepEqual((r.template as { settings?: unknown }).settings, { level: 1 });
  assert.equal(r.template.content, "Big");
  assert.deepEqual(r.fonts, ["Inter"]);
  assert.equal(mapText(text({})).template.type, "Text");
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `node --import tsx --test tests/figma-map-text.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement** — `mapText.ts`

```ts
import type { CSSProperties } from "react";
import type { LeafElementTemplate } from "@webbuilder/site-runtime/types/global.type";
import type { FigmaNode, FigmaTypeStyle } from "./figmaTypes";
import { isVisible } from "./isVectorLike";
import { cssColor, px, round } from "./mapPaint";

type Level = 1 | 2 | 3 | 4 | 5 | 6;

export function headingLevel(node: FigmaNode): Level | null {
  const named = /^h([1-6])\b/i.exec(node.name.trim());
  if (named) return Number(named[1]) as Level;
  const size = node.style?.fontSize ?? 0;
  if (size >= 40) return 1;
  if (size >= 32) return 2;
  if (size >= 28) return 3;
  return null;
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const textHtml = (s: string) => escapeHtml(s).replace(/\r\n|\r|\n|\u2028/g, "<br>");

interface Marks { strong: boolean; em: boolean; u: boolean; s: boolean }
const NO_MARKS: Marks = { strong: false, em: false, u: false, s: false };
/** Overrides the sanitizer can't render (it forbids `style`); counted, not shown. */
const FLATTENED_KEYS = ["fontFamily", "fontSize", "fills", "letterSpacing", "lineHeightPx", "textCase"] as const;

function marksFor(base: FigmaTypeStyle, o: FigmaTypeStyle | undefined): { marks: Marks; flattened: boolean } {
  if (!o) return { marks: NO_MARKS, flattened: false };
  const baseWeight = base.fontWeight ?? 400;
  const weight = o.fontWeight ?? baseWeight;
  const decoration = o.textDecoration ?? base.textDecoration;
  const marks: Marks = {
    strong: weight >= 600 && baseWeight < 600,
    em: (o.italic ?? base.italic ?? false) && !base.italic,
    u: decoration === "UNDERLINE" && base.textDecoration !== "UNDERLINE",
    s: decoration === "STRIKETHROUGH" && base.textDecoration !== "STRIKETHROUGH",
  };
  const lostWeight = o.fontWeight !== undefined && o.fontWeight !== baseWeight && !marks.strong;
  const flattened = lostWeight || FLATTENED_KEYS.some((k) => o[k] !== undefined && JSON.stringify(o[k]) !== JSON.stringify(base[k]));
  return { marks, flattened };
}

function wrap(html: string, m: Marks): string {
  let out = html;
  if (m.s) out = `<s>${out}</s>`;
  if (m.u) out = `<u>${out}</u>`;
  if (m.em) out = `<em>${out}</em>`;
  if (m.strong) out = `<strong>${out}</strong>`;
  return out;
}

/** Override indexes are UTF-16 offsets (JS string indexes), as Figma's own runtime uses. */
export function richContent(node: FigmaNode): { html: string; flattenedRuns: number } {
  const chars = node.characters ?? "";
  const overrides = node.characterStyleOverrides ?? [];
  const table = node.styleOverrideTable ?? {};
  const base = node.style ?? {};
  let html = "";
  let flattenedRuns = 0;
  let i = 0;
  while (i < chars.length) {
    const id = overrides[i] ?? 0;
    let j = i + 1;
    while (j < chars.length && (overrides[j] ?? 0) === id) j++;
    // Don't split a surrogate pair across runs.
    if (j < chars.length && /[\uD800-\uDBFF]/.test(chars[j - 1])) j++;
    const { marks, flattened } = marksFor(base, id ? table[String(id)] : undefined);
    if (flattened) flattenedRuns++;
    html += wrap(textHtml(chars.slice(i, j)), marks);
    i = j;
  }
  return { html, flattenedRuns };
}

const genericFamily = (family: string) =>
  /mono|code|courier/i.test(family) ? "monospace" : /serif/i.test(family) && !/sans/i.test(family) ? "serif" : "sans-serif";
const ALIGN = { LEFT: undefined, CENTER: "center", RIGHT: "right", JUSTIFIED: "justify" } as const;
const CASE = { UPPER: "uppercase", LOWER: "lowercase", TITLE: "capitalize" } as const;

export function typographyStyles(node: FigmaNode): CSSProperties {
  const s = node.style ?? {};
  const out: CSSProperties = { margin: "0px" };
  if (s.fontFamily) out.fontFamily = `"${s.fontFamily.replace(/["\\]/g, "")}", ${genericFamily(s.fontFamily)}`;
  if (s.fontSize) out.fontSize = px(s.fontSize);
  if (s.fontWeight) out.fontWeight = String(s.fontWeight);
  if (s.italic) out.fontStyle = "italic";
  if (s.lineHeightUnit === "PIXELS" && s.lineHeightPx) out.lineHeight = px(s.lineHeightPx);
  else if (s.lineHeightUnit === "FONT_SIZE_%" && s.lineHeightPercentFontSize) out.lineHeight = String(round(s.lineHeightPercentFontSize / 100));
  if (s.letterSpacing) out.letterSpacing = px(s.letterSpacing);
  const align = ALIGN[s.textAlignHorizontal ?? "LEFT"];
  if (align) out.textAlign = align;
  if (s.textCase === "SMALL_CAPS" || s.textCase === "SMALL_CAPS_FORCED") out.fontVariant = "small-caps";
  else if (s.textCase && s.textCase !== "ORIGINAL") out.textTransform = CASE[s.textCase];
  if (s.textDecoration === "UNDERLINE") out.textDecoration = "underline";
  else if (s.textDecoration === "STRIKETHROUGH") out.textDecoration = "line-through";
  const fill = (node.fills ?? []).filter(isVisible).find((p) => p.type === "SOLID" && p.color);
  if (fill?.color) out.color = cssColor(fill.color, fill.opacity ?? 1);
  const shadows = (node.effects ?? []).filter((e) => isVisible(e) && e.type === "DROP_SHADOW");
  if (shadows.length > 0) {
    out.textShadow = shadows
      .map((e) => `${px(e.offset?.x ?? 0)} ${px(e.offset?.y ?? 0)} ${px(e.radius)} ${e.color ? cssColor(e.color) : "rgba(0, 0, 0, 0.25)"}`)
      .join(", ");
  }
  return out;
}

export function mapText(node: FigmaNode): { template: LeafElementTemplate; fonts: string[]; flattenedRuns: number } {
  const { html, flattenedRuns } = richContent(node);
  const fonts = new Set<string>();
  if (node.style?.fontFamily) fonts.add(node.style.fontFamily);
  for (const o of Object.values(node.styleOverrideTable ?? {})) if (o.fontFamily) fonts.add(o.fontFamily);
  const level = headingLevel(node);
  const base = { name: node.name, content: html, styles: { default: typographyStyles(node) } };
  const template = (level ? { ...base, type: "Heading", settings: { level } } : { ...base, type: "Text" }) as LeafElementTemplate;
  return { template, fonts: [...fonts], flattenedRuns };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `node --import tsx --test tests/figma-map-text.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/editor/src/features/editor/lib/figma/mapText.ts tests/figma-map-text.test.ts
git commit -m "feat(figma): map text nodes to Text/Heading with inline marks"
```

---

### Task 11: Tree conversion (editor)

**Files:**
- Create: `apps/editor/src/features/editor/lib/figma/figmaToTemplate.ts`
- Test: `tests/figma-to-template.test.ts`

**Interfaces:**
- Consumes: Tasks 7–10.
- Produces: `interface FigmaImportWarnings { skippedNodes; approximatedGradients; missingAssets; flattenedTextRuns; rotatedNodes: number }`; `figmaToTemplate(root: FigmaNode, assets: Assets): { template: ContainerElementTemplate; warnings: FigmaImportWarnings; fonts: string[] }`.

- [ ] **Step 1: Write the failing test** — `tests/figma-to-template.test.ts`

```ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { figmaToTemplate } from "../apps/editor/src/features/editor/lib/figma/figmaToTemplate";
import type { FigmaNode } from "../apps/editor/src/features/editor/lib/figma/figmaTypes";
import type { ElementTemplate } from "@webbuilder/site-runtime/types/global.type";

const icons = JSON.parse(readFileSync(new URL("./fixtures/figma/icons.json", import.meta.url), "utf8")) as FigmaNode;
const kids = (t: ElementTemplate) => ("elements" in t ? t.elements ?? [] : []);
const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

test("icons fixture: vectors and image fills become Images, hidden nodes are dropped", () => {
  const assets = {
    "vector:2:1": "https://cdn.test/star.png",
    "vector:2:3": "https://cdn.test/badge.png",
    "vector:2:7": "https://cdn.test/dot.png",
    "image:abc123": "https://cdn.test/hero.png",
  };
  const { template, warnings } = figmaToTemplate(icons, assets);
  assert.equal(template.type, "Section");
  assert.equal(template.name, "Card");
  const children = kids(template);
  assert.deepEqual(children.map((c) => [c.type, c.name]), [
    ["Image", "Icon / star"], ["Image", "Badge"], ["Image", "Hero"], ["Frame", "Row"], ["Frame", "Empty"],
  ]);
  assert.equal(children[0].src, "https://cdn.test/star.png");
  assert.equal(children[2].src, "https://cdn.test/hero.png");
  assert.deepEqual(kids(children[3]).map((c) => c.src), ["https://cdn.test/dot.png"]);
  assert.deepEqual(kids(children[4]), []);
  assert.equal(template.styles?.default?.display, "flex");
  assert.equal(template.styles?.default?.backgroundColor, "#ffffff");
  assert.equal(warnings.missingAssets, 0);
});

test("missing vector assets become placeholders and are counted", () => {
  const { template, warnings } = figmaToTemplate(icons, {});
  const star = kids(template)[0];
  assert.equal(star.type, "Frame");
  assert.equal(star.styles?.default?.backgroundColor, "#e5e7eb");
  assert.equal(warnings.missingAssets, 4);
});

test("text, unsupported nodes and fonts", () => {
  const card: FigmaNode = {
    id: "1:1", name: "Card", type: "FRAME", layoutMode: "VERTICAL", absoluteBoundingBox: box(0, 0, 320, 200),
    children: [
      { id: "2:1", name: "Title", type: "TEXT", characters: "Hello", textAutoResize: "HEIGHT", layoutSizingHorizontal: "FILL", layoutSizingVertical: "HUG", style: { fontFamily: "Inter", fontSize: 32 }, absoluteBoundingBox: box(0, 0, 320, 40) },
      { id: "2:2", name: "Body", type: "TEXT", characters: "World", style: { fontFamily: "Roboto", fontSize: 16 }, absoluteBoundingBox: box(0, 40, 320, 20), rotation: 0.3 },
      { id: "2:3", name: "Note", type: "STICKY", absoluteBoundingBox: box(0, 60, 10, 10) },
      { id: "2:4", name: "Divider", type: "LINE", strokes: [{ type: "SOLID", color: { r: 0, g: 0, b: 0, a: 1 } }], strokeWeight: 1, absoluteBoundingBox: box(0, 80, 320, 0) },
    ],
  };
  const { template, warnings, fonts } = figmaToTemplate(card, {});
  const [title, body, divider] = kids(template);
  assert.equal(title.type, "Heading");
  assert.equal(title.styles?.default?.alignSelf, "stretch", "FILL width in a column stretches on the cross axis");
  assert.equal(body.type, "Text");
  assert.equal(body.styles?.default?.height, undefined, "auto-height text keeps no fixed height");
  assert.equal(divider.type, "Separator");
  assert.equal(divider.styles?.default?.borderTop, "1px solid #000000");
  assert.deepEqual(fonts, ["Inter", "Roboto"]);
  assert.equal(warnings.skippedNodes, 1);
  assert.equal(warnings.rotatedNodes, 1);
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `node --import tsx --test tests/figma-to-template.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement** — `figmaToTemplate.ts`

```ts
import type { CSSProperties } from "react";
import type { ContainerElementTemplate, ElementTemplate } from "@webbuilder/site-runtime/types/global.type";
import type { FigmaNode } from "./figmaTypes";
import { isVectorLike, isVisible } from "./isVectorLike";
import { childStyles, containerStyles, rootStyles } from "./mapLayout";
import { cssColor, effectStyles, opacityStyles, paintStyles, px, type Assets, type PaintWarnings } from "./mapPaint";
import { mapText } from "./mapText";

export interface FigmaImportWarnings extends PaintWarnings {
  skippedNodes: number;
  flattenedTextRuns: number;
  rotatedNodes: number;
}

export interface FigmaConversion {
  template: ContainerElementTemplate;
  warnings: FigmaImportWarnings;
  fonts: string[];
}

interface Ctx { assets: Assets; warnings: FigmaImportWarnings; fonts: Set<string> }

const FRAME_TYPES = new Set(["FRAME", "COMPONENT", "INSTANCE", "COMPONENT_SET", "SECTION", "GROUP"]);
const SHAPE_TYPES = new Set(["RECTANGLE", "ELLIPSE"]);
const OBJECT_FIT = { FILL: "cover", FIT: "contain", CROP: "cover", TILE: "cover" } as const;
const BASE: CSSProperties = { boxSizing: "border-box" };
const PLACEHOLDER: CSSProperties = { backgroundColor: "#e5e7eb" };

export function figmaToTemplate(root: FigmaNode, assets: Assets): FigmaConversion {
  const ctx: Ctx = {
    assets,
    warnings: { skippedNodes: 0, approximatedGradients: 0, missingAssets: 0, flattenedTextRuns: 0, rotatedNodes: 0 },
    fonts: new Set(),
  };
  const template: ContainerElementTemplate = {
    type: "Section",
    name: root.name,
    styles: { default: { ...BASE, ...rootStyles(root), ...paintStyles(root, assets, ctx.warnings) } },
    elements: convertChildren(root, ctx),
  };
  return { template, warnings: ctx.warnings, fonts: [...ctx.fonts].sort() };
}

function convertChildren(parent: FigmaNode, ctx: Ctx): ElementTemplate[] {
  return (parent.children ?? [])
    .filter(isVisible)
    .map((child) => convertNode(child, parent, ctx))
    .filter((t): t is ElementTemplate => t !== null);
}

function placeholder(node: FigmaNode, place: CSSProperties, ctx: Ctx): ElementTemplate {
  ctx.warnings.missingAssets++;
  return { type: "Frame", name: node.name, styles: { default: { ...place, ...PLACEHOLDER } }, elements: [] };
}

function convertNode(node: FigmaNode, parent: FigmaNode, ctx: Ctx): ElementTemplate | null {
  if (node.rotation) ctx.warnings.rotatedNodes++;
  const place: CSSProperties = { ...BASE, ...childStyles(node, parent) };

  if (isVectorLike(node)) {
    const src = ctx.assets[`vector:${node.id}`];
    if (!src) return placeholder(node, place, ctx);
    return { type: "Image", name: node.name, src, settings: { objectFit: "contain" }, styles: { default: place } } as ElementTemplate;
  }

  if (node.type === "TEXT") {
    const text = mapText(node);
    text.fonts.forEach((f) => ctx.fonts.add(f));
    ctx.warnings.flattenedTextRuns += text.flattenedRuns;
    if (node.textAutoResize !== "NONE" && node.textAutoResize !== "TRUNCATE") delete place.height;
    text.template.styles = { default: { ...place, ...opacityStyles(node), ...text.template.styles?.default } };
    return text.template;
  }

  if (node.type === "RECTANGLE") {
    const fill = node.fills?.find((f) => isVisible(f) && f.type === "IMAGE");
    if (fill) {
      const src = fill.imageRef ? ctx.assets[`image:${fill.imageRef}`] : undefined;
      if (!src) return placeholder(node, place, ctx);
      return {
        type: "Image",
        name: node.name,
        src,
        settings: { objectFit: OBJECT_FIT[fill.scaleMode ?? "FILL"] },
        styles: { default: { ...place, ...paintStyles(node, ctx.assets, ctx.warnings, { background: false }) } },
      } as ElementTemplate;
    }
  }

  if (node.type === "LINE") return separator(node, place);

  if (FRAME_TYPES.has(node.type) || SHAPE_TYPES.has(node.type)) {
    const isFrame = FRAME_TYPES.has(node.type);
    return {
      type: "Frame",
      name: node.name,
      styles: { default: { ...place, ...(isFrame ? containerStyles(node) : {}), ...paintStyles(node, ctx.assets, ctx.warnings) } },
      elements: isFrame ? convertChildren(node, ctx) : [],
    };
  }

  ctx.warnings.skippedNodes++;
  return null;
}

function separator(node: FigmaNode, place: CSSProperties): ElementTemplate {
  const stroke = (node.strokes ?? []).filter(isVisible).find((p) => p.type === "SOLID" && p.color);
  const line = stroke?.color ? `${px(node.strokeWeight ?? 1)} solid ${cssColor(stroke.color, stroke.opacity ?? 1)}` : "1px solid currentColor";
  const box = node.absoluteBoundingBox;
  const vertical = box ? box.height > box.width : false;
  const styles: CSSProperties = vertical
    ? { ...place, width: "0px", border: "none", borderLeft: line }
    : { ...place, height: "0px", border: "none", borderTop: line };
  return { type: "Separator", name: node.name, styles: { default: { ...styles, ...effectStyles(node) } } };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `node --import tsx --test tests/figma-to-template.test.ts`
Expected: PASS (3 tests). Missing-asset count in test 2 is 4: three vectors and one image fill (the Empty frame has no asset).

- [ ] **Step 5: Typecheck**

Run: `bun run typecheck`
Expected: no errors. If `ElementTemplate` rejects a literal (for example `settings` on `Image`), keep the `as ElementTemplate` cast on that literal only. Don't widen types elsewhere.

- [ ] **Step 6: Commit**

```bash
git add apps/editor/src/features/editor/lib/figma/figmaToTemplate.ts tests/figma-to-template.test.ts
git commit -m "feat(figma): convert Figma node trees to element templates"
```

---

### Task 12: Errors, placement, summary, API client and service (editor)

**Files:**
- Create: `apps/editor/src/features/editor/lib/figma/figmaErrors.ts`, `apps/editor/src/features/editor/lib/figma/importResult.ts`, `apps/editor/src/features/editor/services/figma.service.ts`
- Modify: `apps/editor/src/services/apiclient.ts` (add `timeoutMs`), `apps/editor/src/utils/shared/constants/endpoints.ts` (add `FIGMA` after `AGENT_TOKENS`, line 7)
- Test: `tests/figma-import-result.test.ts`

**Interfaces:**
- Consumes: `FigmaImportWarnings` (Task 11), `FigmaTarget` (Task 7), `ApiError`/`isApiError` from `@webbuilder/site-runtime/api-error`.
- Produces: `figmaErrorMessage(error: unknown): string`; `insertIndexAfter(sections: readonly { id: string }[], selectedId: string | undefined): number`; `importSummary(warnings: FigmaImportWarnings, serverWarnings: readonly string[], missingFonts: readonly string[]): string | null`; `figmaService.{status, connect, disconnect, importNode}`; types `FigmaStatus`, `FigmaImportResponse`; `RequestOptions = RequestInit & { timeoutMs?: number }`.

- [ ] **Step 1: Write the failing test** — `tests/figma-import-result.test.ts`

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError } from "@webbuilder/site-runtime/api-error";
import { figmaErrorMessage } from "../apps/editor/src/features/editor/lib/figma/figmaErrors";
import { importSummary, insertIndexAfter } from "../apps/editor/src/features/editor/lib/figma/importResult";

const sections = [{ id: "a" }, { id: "b" }, { id: "c" }];
const none = { skippedNodes: 0, approximatedGradients: 0, missingAssets: 0, flattenedTextRuns: 0, rotatedNodes: 0 };

test("insertIndexAfter inserts after a selected section", () => {
  assert.equal(insertIndexAfter(sections, "b"), 2);
});

// Review Focus 5
test("insertIndexAfter appends when nothing or a nested element is selected", () => {
  assert.equal(insertIndexAfter(sections, undefined), 3);
  assert.equal(insertIndexAfter(sections, "nested-child"), 3);
});

test("importSummary lists warnings and unloaded fonts, or null when clean", () => {
  assert.equal(importSummary(none, [], []), null);
  assert.equal(
    importSummary({ ...none, skippedNodes: 2, flattenedTextRuns: 1 }, ["1 image could not be imported"], ["Roboto"]),
    "1 image could not be imported\n2 unsupported layers skipped\n1 text style simplified\nFonts not loaded: Roboto. Add them with an @import in project CSS.",
  );
});

test("figmaErrorMessage maps codes and statuses", () => {
  assert.equal(figmaErrorMessage(new ApiError("figma_no_access", 403, "forbidden")), "This Figma file isn't shared with your Figma account.");
  assert.equal(figmaErrorMessage(new ApiError("Something went wrong on our side. Please try again.", 503, "server")), "Figma import isn't configured on this server.");
  assert.equal(figmaErrorMessage(new ApiError("The request took too long. Please try again.", 0, "timeout")), "Figma took too long to respond. Try again.");
  assert.equal(figmaErrorMessage(new Error("x")), "Figma import failed. Please try again.");
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `node --import tsx --test tests/figma-import-result.test.ts`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement**

`figmaErrors.ts`

```ts
import { isApiError } from "@webbuilder/site-runtime/api-error";

const MESSAGES: Record<string, string> = {
  figma_not_connected: "Connect your Figma account first.",
  figma_token_invalid: "Your Figma token is invalid or expired. Reconnect Figma.",
  figma_bad_request: "That doesn't look like a Figma frame link.",
  figma_no_access: "This Figma file isn't shared with your Figma account.",
  figma_node_not_found: "Couldn't find that frame. Copy the link again from Figma.",
  figma_too_large: "This frame is too large to import. Select a smaller frame.",
  figma_too_many_assets: "This frame is too large to import. Select a smaller frame.",
  figma_rate_limited: "Figma is rate-limiting requests. Try again in a minute.",
};
const UNAVAILABLE = "Figma import isn't configured on this server.";
const TIMEOUT = "Figma took too long to respond. Try again.";

/** 4xx bodies carry the code as the message; 5xx bodies are hidden, so map by status. */
export function figmaErrorMessage(error: unknown): string {
  if (!isApiError(error)) return "Figma import failed. Please try again.";
  if (error.kind === "timeout" || error.status === 504) return TIMEOUT;
  if (error.status === 503) return UNAVAILABLE;
  return MESSAGES[error.message] ?? error.message;
}
```

`importResult.ts`

```ts
import type { FigmaImportWarnings } from "./figmaToTemplate";

/** After the selected top-level section; otherwise at the end of the page. */
export function insertIndexAfter(sections: readonly { id: string }[], selectedId: string | undefined): number {
  const i = selectedId ? sections.findIndex((s) => s.id === selectedId) : -1;
  return i >= 0 ? i + 1 : sections.length;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function importSummary(
  warnings: FigmaImportWarnings,
  serverWarnings: readonly string[],
  missingFonts: readonly string[],
): string | null {
  const lines = [...serverWarnings];
  if (warnings.skippedNodes) lines.push(`${count(warnings.skippedNodes, "unsupported layer", "unsupported layers")} skipped`);
  if (warnings.approximatedGradients) lines.push(`${count(warnings.approximatedGradients, "gradient", "gradients")} approximated`);
  if (warnings.flattenedTextRuns) lines.push(`${count(warnings.flattenedTextRuns, "text style", "text styles")} simplified`);
  if (warnings.rotatedNodes) lines.push(`${count(warnings.rotatedNodes, "rotated layer", "rotated layers")} imported without rotation`);
  if (missingFonts.length) lines.push(`Fonts not loaded: ${missingFonts.join(", ")}. Add them with an @import in project CSS.`);
  return lines.length ? lines.join("\n") : null;
}
```

`endpoints.ts` — add after the `AGENT_TOKENS` block:

```ts
  FIGMA: {
    STATUS: "/api/v1/integrations/figma",
    CONNECT: "/api/v1/integrations/figma",
    DISCONNECT: "/api/v1/integrations/figma",
    IMPORT: (projectId: string) => `/api/v1/projects/${projectId}/figma/import`,
  },
```

`apiclient.ts` — add the option type below `type HttpMethod`:

```ts
/** `timeoutMs` overrides the default 15 s timeout for slow endpoints. */
export type RequestOptions = RequestInit & { timeoutMs?: number };
```

In `request(...)`: change the `options: RequestInit` parameter to `options: RequestOptions`, and replace the first lines of the body with:

```ts
    const { timeoutMs, ...init } = options;
    // Honour a caller-supplied signal as well as our own timeout.
    const timeout = AbortSignal.timeout(timeoutMs ?? REQUEST_TIMEOUT_MS);
    const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
```

Inside the `fetch` call use `...init` instead of `...options`, and `...(init.headers ?? {})` instead of `...(options.headers ?? {})`. In the `catch`, use `init.signal?.aborted`. Change `options: RequestInit = {}` in `execute` and `options?: RequestInit` in `get`/`post`/`put`/`patch`/`delete`/`getPublic` to `RequestOptions`.

`figma.service.ts`

```ts
import apiClient from "@/services/apiclient";
import { URLBuilder } from "@/utils/urlbuilder";
import { API_ENDPOINTS } from "@/utils/shared/constants/endpoints";
import type { FigmaNode } from "../lib/figma/figmaTypes";
import type { FigmaTarget } from "../lib/figma/parseFigmaUrl";

export interface FigmaStatus { connected: boolean; accountHandle?: string }
export interface FigmaImportResponse { document: FigmaNode; assets: Record<string, string>; warnings: string[] | null }

// apiClient needs an absolute URL; a bare path would hit the editor's own server.
const apiUrl = (path: string) => new URLBuilder("api").setPath(path).build();
// The server allows 60 s per import; leave headroom for upload and transfer.
const IMPORT_TIMEOUT_MS = 75_000;

export const figmaService = {
  status: () => apiClient.get<FigmaStatus>(apiUrl(API_ENDPOINTS.FIGMA.STATUS)),
  connect: (token: string) =>
    apiClient.put<FigmaStatus, { token: string }>(apiUrl(API_ENDPOINTS.FIGMA.CONNECT), { token }),
  disconnect: () => apiClient.delete(apiUrl(API_ENDPOINTS.FIGMA.DISCONNECT)),
  importNode: (projectId: string, target: FigmaTarget) =>
    apiClient.post<FigmaImportResponse, FigmaTarget>(apiUrl(API_ENDPOINTS.FIGMA.IMPORT(projectId)), target, {
      timeoutMs: IMPORT_TIMEOUT_MS,
    }),
};
```

- [ ] **Step 4: Run tests and typecheck**

Run: `node --import tsx --test tests/figma-import-result.test.ts && bun run typecheck`
Expected: PASS (4 tests), no type errors.

- [ ] **Step 5: Commit**

```bash
git add apps/editor/src/features/editor/lib/figma/figmaErrors.ts apps/editor/src/features/editor/lib/figma/importResult.ts \
  apps/editor/src/features/editor/services/figma.service.ts apps/editor/src/services/apiclient.ts \
  apps/editor/src/utils/shared/constants/endpoints.ts tests/figma-import-result.test.ts
git commit -m "feat(figma): add import service, error messages and placement helpers"
```

---

### Task 13: Import dialog and Insert panel entry (editor)

**Files:**
- Create: `apps/editor/src/features/editor/components/figma/FigmaImportDialog.tsx`
- Modify: `apps/editor/src/features/editor/components/layout/railItems.tsx:58-62` (`InsertPanel`)

**Interfaces:**
- Consumes: `figmaService`, `figmaErrorMessage`, `importSummary`, `insertIndexAfter`, `parseFigmaUrl`, `figmaToTemplate`; `useEditorContext` (`projectId`, `pageId`, `editor`); `useSectionActions(pageId)`; `useSelectedElement` from `@/features/editor`; `projectService.getFonts` from `@/features/projects`.
- Produces: `FigmaImportButton` (default UI entry).

- [ ] **Step 1: Implement** — `FigmaImportDialog.tsx`

```tsx
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { useSelectedElement } from "@/features/editor";
import { useEditorContext } from "@/features/editor/context/EditorContext";
import { projectService } from "@/features/projects";
import { useSectionActions } from "../wireframe/useSectionActions";
import { figmaService, type FigmaStatus } from "../../services/figma.service";
import { figmaErrorMessage } from "../../lib/figma/figmaErrors";
import { figmaToTemplate } from "../../lib/figma/figmaToTemplate";
import { importSummary, insertIndexAfter } from "../../lib/figma/importResult";
import { parseFigmaUrl } from "../../lib/figma/parseFigmaUrl";

const TOKEN_HELP_URL = "https://help.figma.com/hc/en-us/articles/8085703771159-Manage-personal-access-tokens";

export function FigmaImportButton() {
  const { editor } = useEditorContext();
  const [open, setOpen] = useState(false);
  const canAdd = !editor.isReadOnly && !editor.isLocked && editor.permissions.canCreateElements;
  return (
    <>
      <Button variant="outline" size="sm" className="w-full" disabled={!canAdd} onClick={() => setOpen(true)}>
        Import from Figma
      </Button>
      {open && <FigmaImportDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function FigmaImportDialog({ onClose }: { onClose: () => void }) {
  const { projectId, pageId } = useEditorContext();
  const actions = useSectionActions(pageId);
  const selected = useSelectedElement();
  const [status, setStatus] = useState<FigmaStatus | null>(null);
  const [token, setToken] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    figmaService.status().then(setStatus, (e) => setError(figmaErrorMessage(e)));
  }, []);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(figmaErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const connect = () =>
    run(async () => {
      setStatus(await figmaService.connect(token));
      setToken("");
    });

  const disconnect = () =>
    run(async () => {
      await figmaService.disconnect();
      setStatus({ connected: false });
    });

  const runImport = () => {
    const parsed = parseFigmaUrl(url);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    if (!projectId) return;
    return run(async () => {
      const res = await figmaService.importNode(projectId, parsed.target);
      const { template, warnings, fonts } = figmaToTemplate(res.document, res.assets);
      actions.insertTemplateAt(template, insertIndexAfter(actions.sections, selected?.id));
      const loaded = new Set(await projectService.getFonts());
      const summary = importSummary(warnings, res.warnings ?? [], fonts.filter((f) => !loaded.has(f)));
      if (summary) toast.warning("Imported from Figma", { description: summary });
      else toast.success("Imported from Figma");
      onClose();
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Import from Figma</DialogTitle>
          <DialogDescription>
            {status?.connected
              ? "Paste a link to a frame. In Figma: right-click the frame, Copy/Paste as, Copy link to selection."
              : "Connect your Figma account with a personal access token (read access to files is enough)."}
          </DialogDescription>
        </DialogHeader>

        {status === null && !error && <p className="text-sm text-muted-foreground">Checking connection…</p>}

        {status && !status.connected && (
          <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void connect(); }}>
            <Input type="password" autoComplete="off" placeholder="figd_…" value={token} onChange={(e) => setToken(e.target.value)} disabled={busy} />
            <a className="text-xs text-muted-foreground underline" href={TOKEN_HELP_URL} target="_blank" rel="noreferrer">
              How to create a token
            </a>
            <DialogFooter>
              <Button type="submit" disabled={busy || !token.trim()}>{busy ? "Connecting…" : "Connect"}</Button>
            </DialogFooter>
          </form>
        )}

        {status?.connected && (
          <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void runImport(); }}>
            <Input placeholder="https://www.figma.com/design/…?node-id=…" value={url} onChange={(e) => setUrl(e.target.value)} disabled={busy} autoFocus />
            <p className="text-xs text-muted-foreground">
              Connected{status.accountHandle ? ` as ${status.accountHandle}` : ""}.{" "}
              <button type="button" className="underline" onClick={() => void disconnect()} disabled={busy}>Disconnect</button>
            </p>
            <DialogFooter>
              <Button type="submit" disabled={busy || !url.trim()}>{busy ? "Fetching from Figma…" : "Import"}</Button>
            </DialogFooter>
          </form>
        )}

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}
```

`railItems.tsx` — add `import { FigmaImportButton } from "../figma/FigmaImportDialog";` and replace `InsertPanel`:

```tsx
/** Insert shows the element list in Design and the Sections library in Wireframe. */
function InsertPanel() {
  const { mode } = useEditorContext();
  return (
    <div className="flex h-full flex-col">
      <div className="px-2.5 pt-2">
        <FigmaImportButton />
      </div>
      <div className="min-h-0 flex-1">{mode === "wireframe" ? <SectionsLibrary /> : <ElementSelector />}</div>
    </div>
  );
}
```

- [ ] **Step 2: Typecheck and lint**

Run: `bun run typecheck && bun run lint`
Expected: no errors. If `toast.warning` doesn't exist in the installed sonner version, use `toast(...)` with the same options.

- [ ] **Step 3: See it in a browser**

Invoke the `try-editor-feature` skill and use its full-stack sandbox (the dialog needs the API). With the API from Tasks 1–6 running and `INTEGRATION_ENCRYPTION_KEY` set, check:
1. The Insert panel shows "Import from Figma" in both Design and Wireframe modes, and the panel's list still scrolls.
2. Without a key on the API: opening the dialog and connecting shows "Figma import isn't configured on this server."
3. An invalid token shows the token-invalid message and nothing is stored.
4. A non-Figma URL shows the inline error without a network call.

A real import needs a Figma token. Ask the user for one before running it (Task 14).

- [ ] **Step 4: Commit**

```bash
git add apps/editor/src/features/editor/components/figma/FigmaImportDialog.tsx apps/editor/src/features/editor/components/layout/railItems.tsx
git commit -m "feat(figma): add Import from Figma dialog to the Insert panel"
```

---

### Task 14: Full verification

- [ ] **Step 1: API repo**

```bash
cd /home/ghug/Code/Go/webbuilder/webbuilder.api.go
go vet ./... && go test ./...
cmp internal/figma/testdata/icons.json ../webbuilderv2/tests/fixtures/figma/icons.json && echo fixtures-identical
```

Expected: all pass. `fixtures-identical` printed.

- [ ] **Step 2: Editor repo**

```bash
cd /home/ghug/Code/Go/webbuilder/webbuilderv2
bun run typecheck && bun run lint && bun run test:unit
```

Expected: all pass, including the 6 new `tests/figma-*.test.ts` files.

- [ ] **Step 3: Migration**

Run the API's migrate command against the local dev database (`go run ./cmd/migrate up`, or the repo's Makefile target). Expected: `UserIntegration` table created. Run `down` then `up` once to confirm the Down migration works.

- [ ] **Step 4: Real import (needs the user's Figma token)**

With a real token, import (a) a frame built with auto-layout, (b) a frame without auto-layout, and (c) a frame with icons and photos. Confirm: the structure is flex where Figma had auto-layout, images appear in the Assets panel, the section is selected after insert, Undo removes it, and warnings show in the toast. Record what looks wrong for a follow-up rather than fixing it in this branch.
