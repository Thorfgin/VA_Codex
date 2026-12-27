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
* **Persistence & Auth Implementation (Phase 3):**
  * **Database:** Neon PostgreSQL via Drizzle ORM (`src/db/schema.ts`), with idempotent schema creation & initial canon seeding (`server/db/init.ts`).
  * **Authentication:** Pluggable server-side OAuth/OIDC registry (`server/auth/registry.ts`) with **Google Sign-In** active today and a clean adapter interface (`AuthProviderAdapter`) ready for **Eru UMS** later.
  * **Public Visitor vs. Authenticated Boundary:** Logged-out visitors receive read-only `Player` visibility (Published canon rules & calculators) with zero draft or user-email exposure; signed-in `Pending` accounts wait for Admin/Moderator approval; `j.vanrest@gmail.com` is bootstrapped as initial `Admin`.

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
   * Tables: `role_definitions`, `users`, `user_sessions`, `ruleset_versions`, `ruleset_items`, `item_revisions`, `committee_comments`, `ruleset_changelogs`.
   * Zero-CLI auto-bootstrap (`server/db/init.ts`) creates missing tables and seeds initial canon rules & roles on first request to an empty database.
3. **Server-Enforced RBAC (`server/app.ts`):**
   * `GET /api/bootstrap` filters out `Draft`, `Under Review`, custom Committee imbues, internal revisions/comments, and user emails unless the signed-in caller's live roles authorize them.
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

### Phase 4 — Clean Schema & Category-by-Category Data Migration (Preview-First)
- [x] **Additive Canon Sync & Snapshot Export/Import:** Add non-destructive additive seeding (`ON CONFLICT DO NOTHING`) plus an **Admin Canon Snapshot Export / Import (JSON)** flow so the full verified dataset built on **Preview (`development`)** can be promoted cleanly into **Production (`main`)** without overwriting live users or deleting existing records.
- [x] **Tracking Foundation & Draft-First Imports:** Add `rule_categories` and `import_batches` tables plus `item_kind` and `import_batch_id` on `ruleset_items` (and unique `(code, version)` index when duplicate-free). Removed external `source_documents` tracking since source documents are generated from Codex. All snapshot imports land as **`Draft`** for Committee review.
- [ ] **Category-by-Category Table Migration (Same Committee Workbench):** Migrate each bundled page catalog one at a time into typed detail tables linked 1-to-1 to `ruleset_items` (so every skill, combat call, spell definition, herb, alchemy recipe, crafting material/recipe, imbue, land, and people shares the same voting, commenting, and revision workflow):
  - [x] **Calls & Signals** (`combat_call_details`, `game_signal_details` — 24 Combat Calls + 5 Game Signals stored in PostgreSQL and read back into both the Item list and Calls & Signals view).
  - [ ] Remaining: `skill_details`, `spell_definition_details`, `herb_details`, `alchemy_recipe_details`, `crafting_material_details`, `crafting_recipe_details`, `imbue_details`, `land_details`, `people_details`.
- [ ] **Multi-Select Status Mover & Production Promotion:** Add bulk `Draft` → `Under Review` / `Published` transitions in the Workbench, verify the full Preview dataset, merge `development` → `main` on GitHub, and promote via Canon Snapshot import.
- [ ] *(Later)* Stepwise PDF ingestion into the finalized tables.

### Phase 5 — Ongoing Operations
- [ ] Enable Vercel Analytics / Speed Insights and error logging (e.g., Sentry) on Production.
- [ ] Maintain release workflow: AI Studio commit → `development` → Vercel gatekeeper build & Preview QA → PR to `main` → Vercel Production release.
- [ ] *(Future)* Plug **Eru UMS** into `server/auth/registry.ts` and clean up any remaining unused starter packages (`@google/genai`, `xlsx`).
