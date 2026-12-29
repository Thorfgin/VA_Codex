# Master Specification: GitHub & Vercel Pipeline Integration

**Project:** Codex • Vortex Adventures Ruleset Hub  
**Scope:** Integrating the codebase into a GitHub + Vercel CI/CD pipeline (no local CLI workflow) and preparing it for production multi-user deployment.

---

## 1. Current Codebase Baseline & Readiness

* **Application Type:** Full-stack SPA + Serverless API (React 19, TypeScript, Vite 8, Tailwind CSS v4, Express `/api/*`, Drizzle ORM, PostgreSQL).
* **Entry & Build:**
  * Client Entry: `index.html` → `src/main.tsx` → `src/App.tsx`
  * Dev Server (AI Studio / Node): `server.ts` (`npm run dev` via `tsx server.ts`)
  * Vercel Serverless Entry: `api/index.ts` → `server/app.ts`
  * Type-check command: `npm run lint` (`tsc --noEmit`)
  * Build command: `npm run build` (`vite build` → outputs static bundle to `dist/`)
  * Asset handling: All live images (including `src/assets/images/va-crest-logo.png`) reside under `src/assets/images/`. `vite.config.ts` includes a `copy-unbundled-src-assets` plugin that copies `src/assets` into `dist/src/assets` on build.
* **Persistence, Auth & Table Query Architecture (Phases 3–4):**
  * **Database:** Neon PostgreSQL via Drizzle ORM (`src/db/schema.ts`), with idempotent schema creation, legacy migration cleanup, and additive initial canon seeding (`server/db/init.ts`).
  * **Authentication:** Pluggable server-side OAuth/OIDC registry (`server/auth/registry.ts`) with **Google Sign-In** active today and a clean adapter interface (`AuthProviderAdapter`) ready for **Eru UMS** later.
  * **Public Visitor vs. Authenticated Boundary:** Logged-out visitors receive read-only `Player` visibility (Published canon rules & calculators) with zero draft or user-email exposure; signed-in `Pending` accounts wait for Admin/Moderator approval; `j.vanrest@gmail.com` is bootstrapped as initial `Admin`.
  * **Server-Paginated Views & UI Preferences:** Committee Workbench, History & Audit, and Admin User Management fetch server-filtered, server-sorted, and server-paginated slices (`server/db/workbench.ts`, `server/db/history.ts`, `server/db/adminUsers.ts`), while client `localStorage` is used strictly for theme (`codex_theme`) and per-table UI view preferences (`codex_table_view_*`).

---

## 2. Target Pipeline Architecture

```text
AI Studio Commit ──► GitHub `development` branch
                              │
                              ▼ (Vercel GitHub Bot — auto-triggered)
                    Vercel Gatekeeper Build
                   (`npm run lint && npm run build`)
                              │
               ┌──────────────┴──────────────┐
               ▼ (fails)                     ▼ (passes)
       Blocked Deployment        Vercel Preview URL (`development`)
                                 ├──► Static SPA (`dist/`)
                                 ├──► Serverless `/api/*` & `/auth/callback`
                                 └──► Neon Preview Database Branch
                                             │
                                             ▼ (QA accepted → PR to `main`)
                                   GitHub Pull Request
                                   (`development` ──► `main`)
                                             │
                                             ▼ (merged)
                                Vercel Production Deployment
                                 └──► Neon Production Database
```

* **AI Studio → GitHub (`development`):** All code changes are committed directly from AI Studio to the `development` branch (no local development environment or CLI commands).
* **Vercel as Gatekeeper:** Vercel handles install, TypeScript validation (`tsc --noEmit`), Vite production build (`vite build`), and `/api/index.ts` Serverless bundling on every commit to `development` and every PR to `main`. GitHub Actions is intentionally omitted because Vercel enforces the gatekeeper check directly.
* **Acceptance & Promotion:** Changes are verified on the `development` Preview URL (`https://va-codex-git-development-thorfgins-projects.vercel.app/`), then promoted to `main` via a GitHub Pull Request for automatic Production deployment.

---

## 3. Repository & GitHub Setup

### 3.1 `.gitignore` & Tracked Files
`.gitignore` excludes `node_modules/`, `dist/`, `.env*`, `.aistudio`, and `public/`.

* Because commits come straight from AI Studio without local Git CLI access:
  * If `public/` was pushed to GitHub before `public/` was added to `.gitignore`, remove the `public/` folder once via the GitHub web UI on `development`.
* Lockfile: `bun.lock` is present in the repo root and automatically detected by Vercel builds—no separate `package-lock.json` is needed.

### 3.2 Branch Strategy & Protection Rules (GitHub Web UI Settings)
* **`development`:** Active integration branch receiving AI Studio commits and triggering Vercel Preview builds.
* **`main`:** Protected production branch.
  * Require a Pull Request (`development` → `main`) before merging.
  * Require the **Vercel** deployment status check to pass before merging so failed builds cannot reach `main`.
  * Disable force pushes and direct pushes to `main`.

---

## 4. Vercel Configuration Specification

### 4.1 Gatekeeper Build, Routing & Caching (`vercel.json`)
`vercel.json` at the repository root enforces typechecking before bundling, routes `/api/*` and `/auth/callback*` to the Express Serverless entrypoint (`api/index.ts`), configures SPA fallback rewrites, and applies immutable caching to hashed Vite assets:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "vite",
  "buildCommand": "npm run lint && npm run build",
  "outputDirectory": "dist",
  "rewrites": [
    { "source": "/api/(.*)", "destination": "/api/index?__path=/api/$1" },
    { "source": "/auth/callback(.*)", "destination": "/api/index?__path=/auth/callback$1" },
    { "source": "/((?!api/|auth/|assets/|src/assets/).*)", "destination": "/index.html" }
  ],
  "headers": [
    {
      "source": "/assets/(.*)",
      "headers": [
        { "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }
      ]
    }
  ]
}
```

### 4.2 Environment Variables (Vercel → Project Settings → Environment Variables)
Configure per environment (**Production** vs. **Preview**)—never commit `.env` files:

* `DATABASE_URL` / `VA_CODEX_DATABASE_URL` — Neon PostgreSQL connection string (use separate Neon branches/databases for **Preview** vs. **Production**).
* `GOOGLE_CLIENT_ID` — Google OAuth 2.0 Web Client ID.
* `GOOGLE_CLIENT_SECRET` — Google OAuth 2.0 Web Client Secret (server-side only).
* `ADMIN_BOOTSTRAP_EMAIL` — `j.vanrest@gmail.com` (initial Admin auto-activated on Google sign-in).
* `AUTH_SESSION_SECRET` — Random 32+ char secret for signing OAuth state & session cookies across serverless invocations.
* `SCHEMA_INSPECTOR_TOKEN` *(optional)* — Read-only bearer token (`>= 24` chars) scoped solely to `GET /api/admin/db/schema`; leave empty to require Admin Google session auth only.

---

## 5. Hosting & Subpage Integration Note (`www.the-vortex.nl`)

* No standalone custom domain (e.g., `codex.*`) will be attached to Vercel directly.
* Future public access will route through a subpage on `www.the-vortex.nl` once the external host configuration on `www.the-vortex.nl` is ready.
* When implementing that subpage later, verify whether Vite `base` path or reverse-proxy headers need adjustment if the app is served under a subpath (e.g., `/codex/`) rather than root `/`.

---

## 6. Production Data, Auth & RBAC Specification

1. **Pluggable Authentication (`server/auth/`):**
   * Google OAuth 2.0 / OIDC implemented behind `AuthProviderAdapter` (`googleAuthProvider` active now; future **Eru UMS** plugs into `server/auth/registry.ts`).
   * New Google sign-ins default to `status = 'Pending'` and `roles = ['Player']`. `ADMIN_BOOTSTRAP_EMAIL` (`j.vanrest@gmail.com`) is auto-activated as `Admin`.
   * Signed `HttpOnly; Secure; SameSite=None` session cookies backed by `user_sessions` in PostgreSQL, with `Origin` validation on all mutations.
2. **PostgreSQL + Drizzle Schema (`src/db/schema.ts`):**
   * **Reference & Editions:** `rule_categories`, `ruleset_versions`, `ruleset_changelogs`.
   * **Auth & RBAC:** `role_definitions`, `users`, `user_roles`, `user_sessions`.
   * **Import Audit:** `import_batches`.
   * **Normalized Domain Tables:** `rules`, `skills`, `skill_prerequisites`, `combat_calls`, `game_signals`, `spell_definitions`, `herbs`, `alchemy_recipes`, `alchemy_recipe_herbs`, `crafting_materials`, `crafting_recipes`, `crafting_recipe_materials`, `imbues`, `lands`, `land_produces`, `peoples`.
   * **Tagging & Governance:** `tags`, `entity_tags`, `review_votes`, `committee_comments`, `item_revisions`.
   * Zero-CLI auto-bootstrap (`server/db/init.ts`) creates missing tables, adds lookup indexes, and seeds missing base canon & Admin defaults non-destructively.
3. **Server-Enforced RBAC, Pagination & Canon Sync (`server/app.ts`):**
   * `GET /api/bootstrap` filters out `Draft`, `Under Review`, custom Committee imbues, internal revisions/comments, and user emails unless the signed-in caller's live roles authorize them.
   * Dedicated RBAC-scoped, server-paginated endpoints power high-volume views: `GET /api/items`, `GET /api/items/:id` (Committee Workbench), `GET /api/revisions`, `GET /api/revisions/:id`, `GET /api/changelogs` (History & Audit), and `GET /api/admin/users` (Admin User Management, requires `manage_users`).
   * Admin Canon Sync (`server/canon/`) and read-only schema inspection (`GET /api/admin/db/schema`) enforce Admin session / scoped bearer authorization.
   * Every `POST` / `PATCH` / `DELETE` endpoint verifies session, `Origin`, and live `role_definitions` permissions in PostgreSQL.

---

## 7. Phased Execution Checklist

### Phase 1 — Repository & Vercel Gatekeeper Setup
- [x] Verify `package.json` project identity (`codex-vortex-adventures`) and `.gitignore` (`public/` excluded).
- [x] Confirm `bun.lock` compatibility with Vercel's auto-build pipeline and keep future-use dependencies (`express`, `@types/express`, `dotenv`, `@google/genai`).
- [x] Add `vercel.json` with strict gatekeeper `buildCommand` (`npm run lint && npm run build`), SPA fallback rewrites, and asset cache headers.
- [x] Commit Phase 1 changes from AI Studio to `development` and confirm the Vercel Preview build passes on `https://va-codex-git-development-thorfgins-projects.vercel.app/`.
- [x] *(GitHub Web UI — if `public/` was committed earlier)* Ensure any tracked `public/` directory is removed in GitHub on `development` so `.gitignore` keeps it excluded going forward.
- [x] *(GitHub Web UI)* Enable branch protection on `main`: require Pull Request from `development`, require **Vercel** status check to pass, and block direct/force pushes.

### Phase 2 — Preview Verification & Subpage Readiness
- [x] Verify first PR promotion (`development` → `main`, PR #9) triggers a clean Vercel Production deployment.
- [x] Verify all images (`va-crest-logo.png`, dashboard cards, browser tab favicon) load cleanly on your live Vercel deployment.
- [x] Verify SPA fallback routing (visiting or refreshing a non-root path like `/test-route` loads the app instead of a Vercel 404) and confirm PDF export (`jspdf`) and all Rules calculators work in the production bundle.
- [ ] *(Deferred until `www.the-vortex.nl` host is ready)* Configure subpage routing/embedding on `www.the-vortex.nl` and adjust Vite `base` / headers if hosted under a subpath.

### Phase 3 — Multi-User Persistence & Auth (Neon Postgres + Pluggable Google OAuth)
- [x] Define PostgreSQL schema with Drizzle ORM (`src/db/schema.ts`, `drizzle.config.ts`) and idempotent zero-CLI table creation + canon/Admin seeding (`server/db/init.ts`).
- [x] Implement Express + Vercel Serverless API (`server/app.ts`, `api/index.ts`, `server.ts`, updated `vercel.json`) replacing browser `localStorage` data state.
- [x] Implement pluggable Auth provider layer (`server/auth/*`) with Google OAuth 2.0, `Pending` default for new signups, `j.vanrest@gmail.com` Admin bootstrap, and read-only `Player` visibility for casual visitors.
- [x] Add public Privacy Policy (`/privacy`) and Terms of Service (`/terms`) pages with footer links for Google OAuth consent screen verification.
- [x] Enforce server-side RBAC, `Origin` CSRF validation, and PII/draft filtering on all endpoints.
- [x] *(Vercel + Neon Dashboard)* Connect separate **Preview** (`development`) and **Production** (`main`) Neon `DATABASE_URL` / `VA_CODEX_DATABASE_URL` values in Vercel Environment Variables.
- [x] *(Google Cloud + Vercel Dashboard)* Create Google OAuth Web Client credentials with Vercel callback URLs, set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ADMIN_BOOTSTRAP_EMAIL`, and `AUTH_SESSION_SECRET` in Vercel, and test live Google Sign-In on `development` Preview.

### Phase 4 — Normalized Domain Database & Category-by-Category Migration (Preview-First)
- [x] **Additive Canon Sync & Snapshot Export/Import:** Add non-destructive additive seeding (`ON CONFLICT DO NOTHING`) plus an **Admin Canon Snapshot Export / Import (JSON)** flow so the verified Preview dataset can be promoted cleanly into Production without overwriting live users or deleting existing records. All snapshot imports land as **`Draft`**.
- [x] **Best-Practice Normalized Relational Schema (No God-Table):** Replaced `ruleset_items` / partial `*_details` / `source_documents` with standalone, self-contained domain tables (`rules`, `combat_calls`, `game_signals`, `herbs`, `alchemy_recipes` + normalized `alchemy_recipe_herbs` join table, `crafting_materials`, `crafting_recipes` + normalized `crafting_recipe_materials` join table) featuring real foreign keys (`category_slug`, `version_id`, `import_batch_id`, `created_by_id`, `recipe_id`, `herb_id`, `material_id`), `CHECK` constraints, `TIMESTAMPTZ`/`DATE` columns, normalized `user_roles`, `tags` + `entity_tags`, and a decoupled polymorphic governance layer (`review_votes`, `committee_comments`, `item_revisions`). Added herb-style Rarity mapping (`Common`/`Scarce`/`Rare` based on skill level A/B/C) and streamlined proposal/edit modal layouts for Crafting Materials.
- [x] **Server-Paginated Admin, Workbench & History Tables + Persistent View Preferences:** Added header sorting, right-click column context menus, collapsible grouping, `Max rows` page-size controls, bottom pagination bars, and `localStorage` view persistence across Knowledge Base, Committee Workbench (`/api/items`, `/api/items/:id`), History & Audit (`/api/revisions`, `/api/revisions/:id`, `/api/changelogs`), and Admin User Management (`/api/admin/users`).
- [x] **Remaining Standalone Domain Tables (One Category at a Time):** `skills` (+ `skill_prerequisites`), `spell_definitions`, `imbues` (with server-side RBAC filtering for `is_custom` entries), `lands` (+ `land_produces`), and `peoples` — each implemented as its own complete table wired to the Workbench governance layer, Canon Snapshot export/import, and live UI.
- [x] **RBAC, Session & Admin Usability Hardening:** Enforce hierarchical role-assignment boundaries and last-Admin protection, unify custom-role permission checks across views, require dedicated `AUTH_SESSION_SECRET`, allow multi-device sessions with active-use timestamps, add an Admin & RBAC audit log, and improve Admin User/Role management workflows (PLIN editing, role description save UX, pending/delete lifecycle controls, and `401` session state sync).
- [ ] **Slim Down Initial `/api/bootstrap` Payload & Revision Index:** Replace the uncapped initial load of all `items`, `item_revisions`, `committee_comments`, and `users` in `GET /api/bootstrap` with lightweight scoped startup data + on-demand category/dashboard/export queries so 10k+ rule proposals and 500+ users stay fast on initial page load; also add a secondary index on `item_revisions (entity_id, change_type)` for large audit histories.
- [ ] **Published Catalog `ETag` Caching (Post-Bootstrap Split):** Add `ETag` / `304 Not Modified` conditional caching strictly on the read-only published ruleset catalog endpoint once user, draft, vote, and comment state are served separately from `/api/bootstrap`.
- [ ] **Session Controls & Live Role-Change Sync:** Add a "Sign out all devices" action for users and Admins, and refresh client permissions automatically on `403` responses if an account's roles are downgraded mid-session.
- [ ] **Indexed Sign-In Lookups & Multi-Provider Identity Linking:** Use direct indexed lookups by provider ID or email during sign-in, and add an explicit identity-linking model so Google Sign-In and future **Eru UMS** accounts connect cleanly even if emails differ.
- [ ] **Admin Audit Log Filtering & Canon Action Logging:** Add search and pagination to the Admin Audit Log view and record Canon Sync and Snapshot Export/Import events in `admin_audit_logs`.
- [ ] **Multi-Select Status Mover & Production Promotion:** Add bulk `Draft` → `Under Review` / `Published` transitions in the Workbench, verify the full Preview dataset, merge `development` → `main` on GitHub, and promote via Canon Snapshot import.
- [ ] *(Later)* Stepwise PDF ingestion into the finalized tables.

### Phase 5 — Ongoing Operations
- [ ] Enable Vercel Analytics / Speed Insights and error logging (e.g., Sentry) on Production.
- [ ] **Strict Production Session Config & Rate Limiting:** Enforce dedicated `AUTH_SESSION_SECRET` validation in production deployments and configure rate limiting (Vercel WAF or API throttling) on auth and public endpoints.
- [ ] Maintain release workflow: AI Studio commit → `development` → Vercel gatekeeper build & Preview QA → PR to `main` → Vercel Production release.
- [ ] *(Future)* Plug **Eru UMS** into `server/auth/registry.ts` and clean up any remaining unused starter packages (`@google/genai`, `xlsx`).
