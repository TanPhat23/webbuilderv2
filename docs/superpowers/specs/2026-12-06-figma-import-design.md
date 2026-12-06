# Figma Import — Design

Date: 2026-12-06
Status: Draft, awaiting review

## Goal

A user pastes a link to a Figma frame and gets an editable section inserted into the
current page. The result should look close to the design and be built from normal
webbuilder elements (containers with flex layout, text, headings, images) that the user
can keep editing with the existing controls. Pixel-perfect reproduction is a non-goal.

### Decisions already made

| Question | Decision |
| --- | --- |
| How design data arrives | User pastes a Figma URL; backend calls the Figma REST API |
| Fidelity target | Editable layout over pixel-perfect |
| Placement | Insert into the current page (selection, or end of page) |
| Auth | Personal access token, saved per user, encrypted at rest. OAuth is a later replacement |
| Where conversion runs | Editor (TypeScript), behind a backend proxy that fetches and re-hosts images |

### Non-goals (v1)

- Figma OAuth, Figma plugin, multi-frame or whole-file import, new-page-per-frame.
- Components/variants mapped to webbuilder reusable components (instances import as plain trees).
- Responsive breakpoints derived from Figma (everything lands in `styles.default`).
- Effects beyond drop shadow and layer blur; blend modes; masks; prototype interactions.
- Syncing or re-importing changes from Figma.

## Architecture

```
Editor                            api.go                              Figma
------                            ------                              -----
Settings > Integrations
  PUT token  ───────────────────▶ validate (GET /v1/me) ────────────▶
                                  encrypt + store user_integrations
Import dialog
  paste URL → parse fileKey/nodeId
  POST /projects/:id/figma/import ▶ load + decrypt token
                                  GET /v1/files/:key/nodes?ids= ────▶
                                  walk tree: collect imageRefs,
                                    vector node ids
                                  GET /v1/files/:key/images ────────▶ (image fills)
                                  GET /v1/images/:key?format=svg ───▶ (vectors)
                                  download + persist via ImageService
  ◀──────────────────────────────  { document, assets }
figmaToTemplate(document, assets)
  → ElementTemplate
insertTemplateAt(template, index)  (one undoable op)
```

The backend never interprets layout. It fetches, enforces limits, re-hosts assets, and
returns the raw Figma node subtree plus a map from asset key to our image URL. All mapping
logic is in one pure TS module, so it can be unit-tested from captured Figma JSON and
changed without a backend deploy.

Why re-host: Figma image URLs expire (~14 days). Imported sites must not break later.

## Backend (webbuilder.api.go)

### Migration `20261206120000_user_integrations.sql` (goose)

```sql
-- +goose Up
CREATE TABLE IF NOT EXISTS public."UserIntegration" (
    "Id"            TEXT PRIMARY KEY,
    "UserId"        TEXT NOT NULL,
    "Provider"      TEXT NOT NULL,          -- 'figma'
    "SecretCipher"  BYTEA NOT NULL,         -- AES-256-GCM: nonce || ciphertext
    "AccountHandle" TEXT,                   -- Figma handle/email from /v1/me, for display
    "CreatedAt"     TIMESTAMPTZ NOT NULL DEFAULT now(),
    "UpdatedAt"     TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE ("UserId", "Provider")
);
-- +goose Down
DROP TABLE IF EXISTS public."UserIntegration";
```

### Secret encryption

New `pkg/secretbox` (or `internal/services/secretbox.go`): `Seal(plain []byte) ([]byte, error)`
and `Open(cipher []byte) ([]byte, error)` using AES-256-GCM with a random 12-byte nonce
prefixed to the ciphertext. Key from env `INTEGRATION_ENCRYPTION_KEY` (32 bytes, base64).
Missing/invalid key: the Figma routes return 503 `integration_unavailable`; the rest of the
server starts normally. The token is never logged and never returned to the client.

### Endpoints (authenticated group)

| Method | Path | Behaviour |
| --- | --- | --- |
| `GET` | `/integrations/figma` | `{ connected: bool, accountHandle?: string }` |
| `PUT` | `/integrations/figma` | body `{ token }`. Calls Figma `GET /v1/me` with `X-Figma-Token`; 400 `figma_token_invalid` on 401/403. On success encrypt + upsert |
| `DELETE` | `/integrations/figma` | delete row |
| `POST` | `/projects/:projectid/figma/import` | body `{ fileKey, nodeId }`. Requires edit access to the project (existing authz). Returns `{ document, assets }` |

### Import service (`figma.service.go`)

1. Load + decrypt token; 409 `figma_not_connected` if none.
2. `GET https://api.figma.com/v1/files/{fileKey}/nodes?ids={nodeId}` → `nodes[nodeId].document`.
   404 → `figma_node_not_found`; 403 → `figma_no_access`; 429 → `figma_rate_limited` (pass
   `Retry-After`).
3. Walk the subtree (skip `visible: false`):
   - count nodes; over **2,000** → 413 `figma_too_large`.
   - collect `imageRef` from `IMAGE` paints in `fills`.
   - collect ids of "vector-like" nodes (definition shared with the TS side, see Mapping):
     `VECTOR`, `BOOLEAN_OPERATION`, `STAR`, `LINE`, `ELLIPSE`/`REGULAR_POLYGON` with
     non-solid content, and any `GROUP`/`FRAME` whose descendants are all vector-like.
     Only the outermost vector-like node of a run is collected.
   - total assets over **60** → 413 `figma_too_many_assets`.
4. Fetch URLs: `GET /v1/files/{fileKey}/images` (imageRef → url) and
   `GET /v1/images/{fileKey}?ids=...&format=svg&svg_outline_text=false` (in batches of 50).
5. Download each asset with bounded concurrency (4), 10 MB per asset (existing limit),
   15 s per request, 60 s overall context. Only `https://*.figma.com` / `*.amazonaws.com`
   hosts from Figma responses are fetched (no user-controlled URLs → no SSRF surface).
   Content type must be `image/png|jpeg|gif|webp|svg+xml`.
6. Persist through a new `ImageService.UploadBytes(ctx, userID, name, data, contentType)`
   that wraps the existing `persistUploadedObject`. Images appear in the user's image
   library. Names: `figma-<node name>`.
7. Respond:

```jsonc
{
  "document": { /* raw Figma node subtree, unchanged */ },
  "assets": {
    "image:<imageRef>": "https://.../public/images/<id>",
    "svg:<nodeId>":     "https://.../public/images/<id>"
  },
  "warnings": ["2 images failed to download"]
}
```

Individual asset failures don't fail the import: the asset is omitted and a warning added.
The client renders a placeholder.

SVGs are served as files and rendered via `<img src>`, never inlined, so a script inside the
SVG can't run in the page.

## Editor

### Settings UI

A "Figma" card in the existing settings/profile area: shows connection status
(`accountHandle`), a token input with a link to Figma's token page, plus Save and
Disconnect buttons. The token field is write-only.

### Import dialog

Entry points: the add-section menu/sections library ("Import from Figma") and the command
palette. Dialog:

- URL input. `parseFigmaUrl(url) → { fileKey, nodeId } | error` accepts
  `figma.com/file/:key/...`, `figma.com/design/:key/...`, with `node-id=12-34` or `12:34`.
  Missing `node-id` → inline error: "Select a frame in Figma, then use Copy link to selection."
- When not connected: inline prompt linking to Settings instead of the URL field.
- Submit → loading state ("Fetching from Figma…") → call import → convert → insert at the
  current selection's section index (after the selected section) or at the end of the page →
  select the inserted element → toast with warnings if any.
- Errors map from codes to messages (see Error handling).

### Module layout

```
apps/editor/src/features/editor/lib/figma/
  parseFigmaUrl.ts        URL → { fileKey, nodeId }
  figmaTypes.ts           minimal Figma node/paint/type-style types we read
  figmaToTemplate.ts      entry: (document, assets) → ElementTemplate
  mapLayout.ts            auto-layout / sizing / constraints → CSS
  mapPaint.ts             fills, strokes, effects, corner radius → CSS
  mapText.ts              TEXT node → Text/Heading + typography CSS
  isVectorLike.ts         shared definition mirrored by the Go walker
apps/editor/src/features/editor/services/figma.service.ts   API calls
apps/editor/src/features/editor/components/figma/FigmaImportDialog.tsx
```

`figmaToTemplate` is pure: no stores, no fetch, so it can be unit-tested.

## Mapping rules

Every output element gets `name` = Figma layer name. Styles go to `styles.default`. Figma
values are px and stay px, except where noted.

### Node type → element

| Figma node | Element |
| --- | --- |
| Root (the imported node) | `Section`, layout styles from the node; `width: 100%`, `max-width: <figma width>px`, `margin: 0 auto` when the node is a top-level frame |
| `FRAME`, `COMPONENT`, `INSTANCE`, `COMPONENT_SET`, `SECTION` | `Frame` |
| `GROUP` (not vector-like) | `Frame` with no layout of its own. Children are positioned absolutely relative to the group bounds |
| `RECTANGLE` with an IMAGE fill | `Image` (`src` = `assets["image:<ref>"]`, `objectFit` from `scaleMode`: FILL→cover, FIT→contain, CROP/TILE→cover) |
| `RECTANGLE`/`ELLIPSE` with solid/gradient fills only | `Frame` (empty box; ellipse → `border-radius: 50%`) |
| `TEXT` | `Heading` or `Text` (see Text) |
| Vector-like run (see backend step 3) | `Image` with `src` = `assets["svg:<id>"]`, sized to the node bounds |
| `LINE` alone, axis-aligned | `Separator` with border from stroke |
| Anything else / unknown | skipped, counted in a client warning |
| `visible: false` | skipped |

A `FRAME` whose only content is an IMAGE fill becomes a `Frame` with
`background-image: url(...)`, `background-size` from `scaleMode`. Children still map inside it.

### Layout

Auto-layout frames (`layoutMode` HORIZONTAL/VERTICAL):

| Figma | CSS |
| --- | --- |
| `layoutMode` | `display: flex; flex-direction: row \| column` |
| `layoutWrap: WRAP` | `flex-wrap: wrap`; `counterAxisSpacing` → `row-gap`/`column-gap` |
| `itemSpacing` | `gap` (`primaryAxisAlignItems: SPACE_BETWEEN` → `justify-content: space-between`, gap omitted) |
| `paddingTop/Right/Bottom/Left` | `padding` (shorthand when possible) |
| `primaryAxisAlignItems` MIN/CENTER/MAX | `justify-content: flex-start/center/flex-end` |
| `counterAxisAlignItems` MIN/CENTER/MAX/BASELINE | `align-items: flex-start/center/flex-end/baseline` |

Child sizing inside auto-layout (`layoutSizingHorizontal` / `layoutSizingVertical`):

| Value | CSS on the child's axis |
| --- | --- |
| `FIXED` | `width`/`height: <n>px` |
| `HUG` | none (`auto`). Text uses `width: max-content` only when `textAutoResize: WIDTH_AND_HEIGHT` |
| `FILL` | primary axis: `flex: 1 1 0; min-width: 0` (or `min-height`). Counter axis: `align-self: stretch` |

`minWidth/maxWidth/minHeight/maxHeight` are copied when set.
`layoutPositioning: ABSOLUTE` children → treated like non-auto-layout children (below).

Non-auto-layout frames (`layoutMode: NONE`) and groups:

- Container gets `position: relative`, fixed `width`/`height` from `absoluteBoundingBox`.
- Children get `position: absolute; left/top` relative to the parent box, plus fixed size.
- Constraints: `horizontal: RIGHT` → `right` instead of `left`; `LEFT_RIGHT` → `left` + `right`,
  no width; `CENTER` → `left: 50%` + `transform: translateX(-50%)`; `SCALE` → percent `left`
  and `width`. Same for vertical.
- This is the main fidelity/editability trade-off. It's kept local to frames that have no
  auto-layout in Figma, so well-structured designs come out as flex throughout.

Root frame without auto-layout: same absolute rules. Root width becomes `width: 100%; max-width`
and `min-height: <h>px` instead of a fixed height.

Rotation: non-zero `rotation` → `transform: rotate(<-deg>deg)`. Children positioned from
`absoluteBoundingBox` of the unrotated `size` where available.

### Paint, border, effects

- Fills (top visible paint wins for color. Multiple paints stack as `background-image` layers):
  - `SOLID` → `background-color: rgba(...)`, combining paint `opacity` and color alpha.
  - `GRADIENT_LINEAR` → `linear-gradient(<angle from handles>deg, stops...)`.
  - `GRADIENT_RADIAL` → `radial-gradient(stops...)` (ellipse at center, approximate).
  - `GRADIENT_ANGULAR`/`DIAMOND` → first stop's solid color (approximation, warning).
  - `IMAGE` → see node table.
- Node `opacity` < 1 → `opacity`.
- Strokes: first visible SOLID stroke → `border: <strokeWeight>px solid <color>`. Per-side
  `individualStrokeWeights` → per-side borders. `strokeAlign: INSIDE` → `box-sizing: border-box`
  (default for all imported elements). `OUTSIDE` → `outline` instead. Dashes → `dashed`.
- `cornerRadius` / `rectangleCornerRadii` → `border-radius`.
- `clipsContent: true` → `overflow: hidden`.
- Effects: `DROP_SHADOW` → `box-shadow`, `INNER_SHADOW` → `box-shadow inset` (several are
  comma-joined), `LAYER_BLUR` → `filter: blur()`, `BACKGROUND_BLUR` → `backdrop-filter: blur()`.

### Text

- Element type: `Heading` when `style.fontSize >= 28` **and** the layer name doesn't suggest body
  text, or when the layer name matches `/^h[1-6]\b/i` (level taken from the name). Levels
  without a name hint: largest text in the import → `h1` only if ≥ 40px, else by size bands
  (≥40 h1, ≥32 h2, ≥28 h3). Everything else → `Text`.
- `content` = `characters`, newlines → `<br>`, HTML-escaped. Mixed styles
  (`characterStyleOverrides` + `styleOverrideTable`) are kept: each run of characters whose
  override differs from the node's base style becomes a `<span style="...">`. Only
  `font-weight`, `font-style`, `font-size`, `font-family`, color, `text-decoration` and
  `letter-spacing` are emitted per span. Span HTML is built from escaped text and a fixed
  set of CSS properties, never from Figma strings directly.
- Typography: `font-family` (with `sans-serif` fallback), `font-size`, `font-weight`,
  `font-style: italic`, `line-height` (`lineHeightPx` when unit is PIXELS. Percent → unitless
  ratio), `letter-spacing`, `text-align` (LEFT/CENTER/RIGHT/JUSTIFIED), `text-transform` from
  `textCase`, `text-decoration`, color from the text fill.
- Fonts: emit `font-family: "<Figma family>", <generic>` (`serif` / `monospace` when the
  family name suggests it, else `sans-serif`). The project has no font-loading feature: the
  picker offers a fixed list (`PROJECT_FONTS` in `project.service.ts`: Inter, Lora,
  JetBrains Mono), and only those are loaded. Families outside that list are listed in the
  success toast ("Fonts not loaded: X, Y. Add them via an @import in project CSS"), since
  `sanitizeProjectCss` already allows https `@import`s. Auto-loading fonts is out of scope
  for v1.

### Ordering and ids

Children keep Figma order (last child = top in Figma; for flex, document order is visual
order, so no reversal is needed. For absolute children, later siblings get higher `z-index`
only when they overlap). Ids and `orderKey`s come from the existing
`ElementFactory.createElementFromTemplate`, so the converter doesn't generate them.

## Error handling

| Code | HTTP | Message shown |
| --- | --- | --- |
| `figma_not_connected` | 409 | Connect Figma in Settings first (with link) |
| `figma_token_invalid` | 400 / 401 on import | Your Figma token is invalid or expired. Update it in Settings |
| `figma_no_access` | 403 | This Figma file isn't shared with your Figma account |
| `figma_node_not_found` | 404 | Couldn't find that frame. Copy the link again from Figma |
| `figma_rate_limited` | 429 | Figma is rate-limiting requests. Try again in N seconds |
| `figma_too_large` / `figma_too_many_assets` | 413 | This frame is too large to import. Select a smaller frame |
| `integration_unavailable` | 503 | Figma import isn't configured on this server |
| network/timeout | 504 | Figma took too long to respond. Try again |

Partial asset failures → success + warning toast. Client-side mapping warnings (skipped
node types, approximated gradients) are folded into the same toast as counts, not one per node.

## Testing

- **Converter unit tests** (`tests/figma-*.test.ts`, node:test like the existing suites):
  - Fixtures: 4–6 captured Figma JSON subtrees committed under `tests/fixtures/figma/`
    (auto-layout card, nested rows/columns with FILL/HUG, absolute hero with constraints,
    text styles + mixed spans, image fill + vector icon, hidden nodes).
  - Assertions on the produced `ElementTemplate` (types, nesting, key styles), plus targeted
    unit tests for `mapLayout`, `mapPaint`, `mapText`, `parseFigmaUrl`, `isVectorLike`.
- **Go tests**:
  - secretbox round-trip and tamper detection.
  - Figma client against `httptest.Server` covering the error-status mapping, node/asset
    limits, the asset host allowlist, partial download failure, and `isVectorLike` parity
    using the same fixture JSON as the TS tests.
  - Handler test checking that import requires project edit access.
- **E2E** (Playwright, optional for v1): mock the import endpoint with a fixture response,
  open the dialog, paste a URL, and assert a section appears with expected children.

## Rollout

1. Backend: migration, secretbox, integration endpoints, import service + tests.
2. Editor: URL parser + converter + tests (can be built in parallel against fixtures).
3. Editor: settings card, import dialog, insertion.
4. Configure `INTEGRATION_ENCRYPTION_KEY` in each environment before enabling the UI entry point.

## Resolved questions

- Mixed-style text spans: kept in v1 (decided 2026-12-06).
- Font loading: no existing feature to hook into. Unloaded families are reported in the
  toast (see Text).
