# Publish Snapshots & Domain Management Design

## Overview

Separate **draft editing** from **published live sites** using immutable PostgreSQL `publish_snapshots`, and add **subdomain + custom domain** management with DNS verification directly in the Editor's Publish Popover.

## 1. Data Model (`webbuilder.api.go`)

### `publish_snapshots` Table
- `id` (`varchar(191)`, primary key, CUID/UUID)
- `project_id` (`varchar(191)`, indexed, foreign key to `projects.id` ON DELETE CASCADE)
- `version` (`int`, monotonic per project)
- `note` (`text`, optional publish note)
- `published_by` (`varchar(191)`, Clerk user ID)
- `pages` (`jsonb`, snapshot of all project `Page` records)
- `elements` (`jsonb`, snapshot of all project `Element` records)
- `styles` (`text`, snapshot of `Project.Styles`)
- `header` (`jsonb`, snapshot of `Project.Header`)
- `created_at` (`timestamptz`)

### `Project` Additions
- `active_snapshot_id` (`*string`, nullable)
- `published_at` (`*time.Time`, nullable)
- `custom_domain` (`*string`, nullable, unique index when non-empty)
- `custom_domain_verified` (`bool`, default `false`)
- `custom_domain_token` (`*string`, nullable)
- Computed DTO field: `hasUnpublishedChanges` (`published && (publishedAt == nil || updatedAt > publishedAt)`).

## 2. Backend API (`webbuilder.api.go`)

### Publish & Rollback (`PermProjectPublish` / `PermProjectView`)
- `POST /api/v1/projects/:projectid/publish` — Atomically snapshots draft `pages`, `elements`, `styles`, and `header` into `publish_snapshots` (`version = max + 1`), sets `active_snapshot_id`, `published = true`, `published_at = now`.
- `POST /api/v1/projects/:projectid/unpublish` — Sets `published = false` (preserves snapshot history).
- `GET /api/v1/projects/:projectid/publish-snapshots` — Lists snapshot metadata (`id`, `version`, `note`, `publishedBy`, `createdAt`, `isActive`).
- `POST /api/v1/projects/:projectid/publish-snapshots/:snapshotId/rollback` — Points `active_snapshot_id` to `:snapshotId`, sets `published = true`, `published_at = now`.

### Custom Domain (`PermProjectSettings` & Public)
- `PATCH /api/v1/projects/:projectid/domain` — Validates and normalizes `customDomain` (rejects IPs, `localhost`, reserved app domains), generates `customDomainToken`, resets `customDomainVerified = false`.
- `POST /api/v1/projects/:projectid/domain/verify` — Verifies DNS via `net.LookupTXT("_webbuilder." + domain)` matching `customDomainToken` or `net.LookupCNAME(domain)` matching `SITES_CNAME_TARGET`, setting `customDomainVerified = true`.
- `GET /api/v1/projects/public/by-domain/:domain` — Public lookup for published projects with `custom_domain = :domain AND custom_domain_verified = true`.

### Public vs. Draft Serving
- Live public endpoints (`GetPublicByID`, `GetPublicBySubdomain`, `GetPublicByDomain`, `GetPublicPages`, `GetPublicElements`) serve from `active_snapshot_id` when set, falling back to live tables only when `active_snapshot_id` is nil (legacy published projects).
- Preview endpoints (`/preview/*`) continue serving live draft tables.

## 3. Site Runtime (`webbuilderv2/apps/sites`)
- Add `fetchPublicProjectByDomain(domain)` in `go-api.ts` and `site-loaders.ts` so `apps/sites` resolves verified custom domains from the incoming `Host` header.

## 4. Editor UI (`webbuilderv2/apps/editor`)
- Upgrade `PublishButton.tsx` into a **Publish Popover** featuring:
  - Status badge (`Live` / `Draft` + `Unpublished changes`)
  - **Publish** / **Publish changes** & **Unpublish** actions
  - Inline **Subdomain** editor + **Custom Domain** input with copyable DNS `TXT`/`CNAME` instructions & **Verify DNS** button
  - Compact **Version History** list with 1-click **Rollback**
- Keep `GeneralTab.tsx` in Project Settings synced with `subdomain` and `customDomain`.
