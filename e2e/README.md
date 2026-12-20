# End-to-end tests

The suite uses Firefox, a Zitadel OIDC instance (Login V1 enabled), and the configured backend. Install the browser with `bunx playwright install firefox` if needed.

## Configuration

### Option 1: Zitadel OIDC (browser E2E suite)

Create a dedicated, existing test user in your Zitadel test/dev instance (no MFA or pending password reset). Set these values in the ignored `.env.test` file or in the environment (`E2E_ZITADEL_ISSUER` falls back to `ZITADEL_ISSUER` from `.env` when unset):

```dotenv
E2E_AUTH_MODE=oidc
E2E_ZITADEL_ISSUER=http://localhost:8085
E2E_EMAIL=e2e-owner@example.test
E2E_PASSWORD=...
```

The setup script validates the issuer URL (`https://` everywhere except loopback `http://`) and signs in via `/api/auth/login?redirect=/dashboard` through Zitadel's Login V1 form, then saves the encrypted `wb_session` cookie state in the ignored `e2e/.auth/session.json`.

For the two-user collaboration test, also configure a second distinct test user:

```dotenv
E2E_COLLAB_EMAIL=e2e-collab@example.test
E2E_COLLAB_PASSWORD=...
```

### Option 2: `TEST_AUTH_BYPASS` (direct local Go API / smoke seeding only)

The Go API supports `TEST_AUTH_BYPASS=true` with an `X-Test-User-Id` header **only** when `ENV` is `test`, `local`, or `development` (it is rejected in `production`, `prod`, and `staging`). For local API scripts or database seeding:

```dotenv
E2E_AUTH_MODE=bypass
TEST_AUTH_BYPASS=true
E2E_EMAIL=e2e-owner@example.test
E2E_TEST_USER_ID=00000000-0000-4000-8000-000000000001
E2E_COLLAB_EMAIL=e2e-collab@example.test
E2E_COLLAB_USER_ID=00000000-0000-4000-8000-000000000002
```

Browser Playwright specs (`global.setup.ts`, `collaboration.spec.ts`, and `editor-bot.ts`) require Zitadel OIDC mode because the editor BFF authenticates solely through encrypted OIDC session cookies.

## Running the suite

Run `bun run test:e2e` for the suite, `bun run test:e2e:ui` for the interactive runner, or `bun run test:e2e:report` to view the latest report. The configuration starts Vite on port 3000 unless an existing server is listening there. Start the backend separately and point it at an isolated test database: project creation tests write and delete real project records. Both the backend and Zitadel must be available.

The tests in `create-project.spec.ts` cover the dashboard's project creation dialog, including validation, persistence, and a failing server. Projects are named `e2e-<run>-<label>` and deleted after each test through `helpers/projects.ts`; if a run crashes, delete leftover `e2e-…` projects by hand. `sanity.spec.ts` checks basic navigation and unauthenticated access.

For the live two-user editor check, run `bun run test:e2e:collab`. It starts throwaway PostgreSQL and Redis, applies the API's migrations, starts the API from `GO_API_DIR` (default `~/Code/Go/webbuilder/webbuilder.api.go`) with an explicit environment (`ENV=test` plus either `ZITADEL_ISSUER`/`ZITADEL_AUDIENCE` or `TEST_AUTH_BYPASS=true` when `E2E_AUTH_MODE=bypass` for seeding/API smoke), runs the test and removes everything. Port 3000 must be free. It needs docker, go, psql, node and bunx; extra arguments go to Playwright (for example `--headed`).

To run it by hand instead, start the API on a loopback address using an isolated test database. Set `E2E_COLLAB_EMAIL`, `E2E_COLLAB_PASSWORD`, and `E2E_TEST_API_URL` (for example `http://127.0.0.1:8080`). Run:

```bash
E2E_COLLAB=1 bunx playwright test e2e/collaboration.spec.ts
```

The test creates a uniquely named temporary project and adds the second user as an editor, checks a live logic edit and reload, then removes the collaborator and soft-deletes the project. It never deletes either test user. The current collaborator API requires the test project to be published, so use only an isolated local backend and database. If interrupted, remove any leftover `e2e_…` projects from the test database. This test is skipped in ordinary suite runs unless `E2E_COLLAB=1` is set; when enabled, missing or unsafe configuration fails rather than silently skipping. The runner starts its own Vite server to ensure its API and WebSocket URLs point at the configured local API.

## Agent sandbox (`scripts/sandbox`)

A disposable copy of the whole stack for testing MCP tools and the editor together, without a human editor tab or any real data. `scripts/sandbox/sandbox.sh up` starts Postgres and Redis (docker, ports 55432/56379), applies the API migrations, optionally seeds local test users via `e2e/helpers/test-users.ts` (in `bypass` mode), builds and starts the API (18080) and MCP server (18090) from your working trees, starts Vite on 3100, and launches a headless, signed-in browser that creates a "Sandbox project" and keeps its editor tab open. It uses the same Zitadel OIDC configuration as the e2e suite (fetching bearer tokens via `/api/gettoken`), never reads the API's or MCP's `.env`, and binds only to loopback.

```bash
scripts/sandbox/sandbox.sh up                       # idempotent; prints project id, URLs, MCP token
scripts/sandbox/sandbox.sh tools                    # list MCP tools
scripts/sandbox/sandbox.sh call get_project         # projectId is filled in for you
scripts/sandbox/sandbox.sh call apply_edits '{"pageId":"…","operations":[…]}'
scripts/sandbox/sandbox.sh shot name                # screenshot of the editor -> .sandbox/shots/name.png
scripts/sandbox/sandbox.sh canvas                   # rendered canvas text + number of "Missing component" boxes
scripts/sandbox/sandbox.sh console [clear]          # browser console of the editor tab
scripts/sandbox/sandbox.sh restart api mcp          # rebuild + restart Go services (web hot-reloads)
scripts/sandbox/sandbox.sh down                     # stop and delete everything
node scripts/sandbox/smoke-components.mjs           # end-to-end check of reusable components
```

`exec` runs a script against the signed-in editor tab, so an agent can click, type, read the DOM and take screenshots, not just look. The script's default export is called with `{ page, context, projectId, baseURL, log }`; the response is JSON `{ ok, result, logs, error?, consoleErrors, durationMs }` and the command exits 1 when `ok` is false.

```bash
scripts/sandbox/sandbox.sh exec scripts/sandbox/examples/select-element.ts
scripts/sandbox/sandbox.sh exec -e "await page.getByRole('button', { name: 'Mobile' }).click(); return page.url()"
scripts/sandbox/sandbox.sh exec --timeout 120000 path/to/script.ts   # default timeout 60s
```

The file must be a `.ts`, `.mjs` or `.js` inside the repo; it is imported fresh on every run (its own imports stay cached). `-e` wraps the body in an async default export under `.sandbox/exec/`. Runs are serialised: a second `exec` while one runs is refused with `ExecBusy`. A throwing or timed-out script is reported with its stack and the bot keeps running; afterwards extra tabs are closed, routes cleared, the browser viewport reset to 1440x900 and a closed page reopened. A timed-out script cannot be killed, so it may keep running in the background. `consoleErrors` are page console errors and uncaught page exceptions raised during the run. Like the rest of the bot it listens on loopback only and every request needs `.sandbox/bot.key`; it runs only repo files, never request text. Examples are in `scripts/sandbox/examples/` (select an element, list context-menu actions, screenshot each viewport preset).

State lives in the git-ignored `.sandbox/`. Vite hot updates can leave the editor tab in a broken context after a provider file changes; run `sandbox.sh bot /editor/<projectId>` to reopen it. `SANDBOX_BROWSER=firefox` uses Playwright's Firefox instead of installed Chrome.
