# Master Documentation: Codex • Vortex Adventures Ruleset Hub

**Project:** Codex • Vortex Adventures Ruleset Hub  
**Repository Mode:** Public GitHub repository with automated Vercel Preview & Production deployments  
**Purpose:** Single reference explaining how the site works, its architecture and release pipeline, and the remaining work still to be completed.

> **Public Documentation Note:** This document intentionally covers architecture, features, and workflow only. Credentials, personal email addresses, secret values, and internal operational settings are managed privately in hosting environment settings and are never recorded here.

---

## 1. How the Site Works

Codex is a full-stack web application for browsing, calculating, proposing, reviewing, and publishing the **Vortex Adventures** LARP ruleset.

### 1.1 Main Pages & Navigation
The top navigation adapts to the signed-in user's role permissions:

* **Overview (`Dashboard`)** — Landing dashboard with edition highlights, ruleset statistics, and quick links into core categories and tools.
* **Rules & Tools (`Rules Knowledge Base`)** — Publicly readable ruleset and interactive planning tools organized into sections:
  * **General:** Core rules and definitions.
  * **Calls & Signals:** Combat calls and in-game signals.
  * **Skills:** Skill Points reference, definitions, Basic Skills, and Extra Skills (including prerequisites).
  * **Spells & Techniques:** Spell Casting rules, definitions, Basic/Extra Spells, and Basic/Extra Techniques.
  * **Armor Calculator:** Interactive armor points calculator and limits reference.
  * **Character Builder:** Interactive character planning tool powered by the live ruleset data.
  * **Alchemy & Herbs:** Herbs database and alchemy recipes linked to required herbs.
  * **Crafting:** Crafting materials (rarity, skill, inspiration cost, imbue cap) and crafting recipes linked to materials.
  * **Imbues:** Reworked into **How to...** (`content_pages`/`content_blocks`), **Definitions** (`definition_pages`/`definitions` for Imbue Category Groupings), **Basic Imbues**, and **Custom Imbues** (restricted to authorized reviewers), with optional links to a **Call** (`combat_calls`) and/or **Imbue Category Group** (`definitions`).
  * **Lands & Armies:** Lands (with produced resources) and Peoples references.
* **Committee (`Committee Workbench`)** — Collaborative workspace for drafting ruleset proposals, editing entries, reviewing word-by-word diffs, discussing changes, casting committee votes, and staging approved changes for release *(see Section 5 for the planned workbench & Editions cleanup)*.
* **History (`History & Audit`)** — Permanent record of published **Edition Changelogs** and per-item **Revisions** (create, edit, status change, publish, revert, delete).
* **Admin (`Admin Panel`)** — Management area with three sub-tabs:
  * **User Management & Roles:** Approve or manage accounts, assign roles, edit user details (such as PLIN), and customize role definitions/permissions.
  * **Audit Log:** Review administrative actions for accounts and roles.
  * **Canon Sync & Snapshots:** Export and import ruleset canon snapshots as JSON to promote verified content between Preview and Production without affecting live user accounts.
* **Global Controls:**
  * **Publish PDF:** Generates a formatted PDF export of the ruleset directly in the browser (`jspdf`) for authorized users.
  * **Light / Dark Theme Toggle:** Persists theme preference in the browser.
  * **Sign In / Account Menu:** Google Sign-In with profile summary, assigned roles, and sign-out.
* **Public Info Pages:** Dedicated **Privacy Policy** (`/privacy`) and **Terms of Service** (`/terms`) pages accessible from the footer, plus a **Maintenance** fallback view when needed.

### 1.2 User Roles & Capabilities
The app supports built-in system roles plus customizable role definitions managed in the Admin panel:

| Role | High-Level Capabilities |
| :--- | :--- |
| **Visitor (Signed Out)** | Read-only access to published rules, reference tables, and interactive calculators. |
| **Pending** | Newly signed-in account awaiting activation/approval by a Moderator or Admin. |
| **Player** | Standard member access to published rules, calculators, and review commentary. |
| **Referee** | Can view drafts, submit rule proposals and suggestions, and participate in review comments. |
| **Committee** | Can draft, edit, view, comment on, vote on, and approve ruleset proposals. |
| **Moderator** | Can approve registrations, view drafts, moderate comments, revert revisions, and clean up entries. |
| **Admin** | Full access to ruleset editions, publishing, user accounts, roles, audit logs, and canon snapshots. |

### 1.3 Table Controls & Browser Preferences
Data-heavy tables across the Knowledge Base, Committee Workbench, History & Audit, and Admin User Management support:
* Server-side filtering, sorting, and pagination for large datasets (Workbench, History, Admin Users).
* Column header sorting, right-click column context menus, collapsible grouping, and configurable page sizes (`Max rows`).
* Client-side `localStorage` is used strictly for UI convenience—theme mode (`codex_theme`) and per-table view preferences (`codex_table_view_*`)—never for authoritative ruleset or account data.

---

## 2. Technical & Data Architecture

### 2.1 Application Stack
* **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, `lucide-react`, `jspdf`.
* **Backend API:** Express running as a Node server in development (`server.ts`) and as a Serverless function on Vercel (`api/index.ts` → `server/app.ts`).
* **Database:** Neon PostgreSQL managed with Drizzle ORM (`src/db/schema.ts`), with idempotent startup schema creation and non-destructive additive seeding (`server/db/init.ts`).
* **Authentication:** Pluggable OAuth/OIDC provider registry (`server/auth/registry.ts`). Google Sign-In is active today, and the adapter interface allows **Eru UMS** to be connected in the future.
* **Assets:** Static images reside under `src/assets/images/` and are bundled/copied into `dist/src/assets` during build via `vite.config.ts`.

### 2.2 Database Structure
Data is stored in normalized relational tables rather than a single monolithic table:
* **Reference & Editions:** `rule_categories`, `ruleset_versions`, `ruleset_changelogs`.
* **Accounts & Roles:** `role_definitions`, `users`, `user_roles`, `user_sessions`.
* **Import Tracking:** `import_batches`.
* **Domain Tables:** `rules`, `content_pages`, `content_blocks`, `definition_pages`, `definitions`, `skills`, `skill_prerequisites`, `combat_calls`, `game_signals`, `spell_techniques`, `spell_technique_types`, `herbs`, `alchemy_recipes`, `alchemy_recipe_herbs`, `crafting_materials`, `crafting_recipes`, `crafting_recipe_materials`, `imbues`, `lands`, `land_produces`, `peoples`.
* **Governance & History:** `tags`, `entity_tags`, `review_votes`, `committee_comments`, `item_revisions`, and admin audit logs.

### 2.3 API Overview
The backend serves the SPA with structured `/api/*` endpoints covering:
* **Startup & Public Catalog:** Initial application bootstrap data and published ruleset items filtered according to the caller's access level.
* **Committee Workbench:** Paginated item listing, single-item detail loading, proposal creation/editing, comments, voting, and status transitions.
* **History & Audit:** Paginated item revisions, revision inspection/reverts, and ruleset changelogs.
* **Admin Operations:** Paginated user management, role definitions, audit log retrieval, and Canon Snapshot JSON export/import.
* **Authentication:** Pluggable provider sign-in, callback handling, session inspection, and sign-out.

### 2.4 Hosting & Deployment Pipeline

```text
AI Studio Commit ──► GitHub `development` branch
                              │
                              ▼ (auto-triggered)
                    Vercel Gatekeeper Build
                   (`npm run lint && npm run build`)
                              │
               ┌──────────────┴──────────────┐
               ▼ (fails)                     ▼ (passes)
       Blocked Deployment        Vercel Preview (`development`)
                                 ├──► Static SPA (`dist/`)
                                 ├──► Serverless `/api/*` & `/auth/callback`
                                 └──► Neon Preview Database
                                             │
                                             ▼ (QA passed → PR to `main`)
                                   GitHub Pull Request
                                   (`development` ──► `main`)
                                             │
                                             ▼ (merged)
                                Vercel Production Deployment
                                 └──► Neon Production Database
```

* **Branch Strategy:**
  * `development` receives commits directly from AI Studio and automatically produces a Vercel Preview deployment.
  * `main` is protected—changes move from `development` via Pull Request only after the Vercel build check (`npm run lint && npm run build`) passes.
* **Routing (`vercel.json`):** Rewrites `/api/*` and `/auth/callback*` to the Serverless Express entry point, falls back all other non-asset paths to `index.html` for SPA routing, and caches hashed Vite assets immutably.
* **Environment Configuration:** Separate **Preview** and **Production** settings are configured in the Vercel dashboard covering database connection strings, OAuth client credentials, session signing configuration, and the initial admin account.
* **Future Subpage Hosting (`www.the-vortex.nl`):** No standalone custom domain is attached directly to Vercel; future public access is planned as a subpage under `www.the-vortex.nl`.

---

## 3. Remaining Work & Phases

Completed setup and migration work (Repository & Vercel Gatekeeper setup, initial Preview/Production verification, Neon PostgreSQL + Google OAuth foundation, normalized standalone domain tables, server-paginated tables, Canon Snapshot export/import, and core RBAC/Admin usability updates) has been archived. Only open work remains below.

### Phase A — Complete Missing Rules & Tools Database Tables (Do First)
Several pages and reference blocks under **Rules & Tools** still rely on static frontend data, empty baselines, or placeholder views rather than live PostgreSQL tables:

- [ ] **General → Definitions & Skills → Definitions (Baseline Entries):** All definitions pages (`general-definitions`, `skills-definitions`, `spells-definitions`, `spells-types`) now share the reusable `definition_pages` + `definitions` tables (matching the `content_pages` + `content_blocks` pattern). Populate initial canon entries for General and Skill Definitions once drafted.
- [ ] **Imbues — Populate Loresheet Content & Category Groupings:** The Imbues subcategories (**How to...**, **Definitions**, **Basic Imbues**, **Custom Imbues**) and optional database links (`call_id`, `category_group_def_id`) are now in place. Next, enter the ~7-page loresheet guide into **How to...**, add the Imbue Category Groupings (`Impairment*`, `Mind affecting*`, `Harden*`, `Freedom of movement*`, etc.) under **Definitions**, and link relevant imbues to their Call and/or Category Group.
- [ ] **Lands & Armies — Army Mechanics:** Move the static `ARMY_MECHANICS` phase rules (downtime orders, supply & tax, Moots treaties) into PostgreSQL (either a dedicated table or seeded `rules` rows) so updates follow the standard proposal/review flow.
- [ ] **Armor Calculator — Armor Points & Casting Limit Matrix:** Move the static armor point values per hit location, skill labels, and AP-to-spell-limit casting matrix into the database so balance changes do not require code deployments.
- [ ] **Alchemy & Herbs — Core Herbs Flag:** Replace the hardcoded `CORE_HERBS` filter list in the UI with a boolean flag (e.g., `is_core`) on the `herbs` table.
- [ ] *(Later)* **Character Builder:** Currently an empty placeholder page; design and add character build tables when the builder feature is implemented.

### Phase B — Platform Scaling, UX & Release Readiness
- [ ] **Slim Down Initial Startup Load & Revision Indexing:** Replace the broad initial data fetch on page load with a lightweight startup payload plus on-demand category, dashboard, and export queries so large datasets remain fast. Add a secondary index on `item_revisions (entity_id, change_type)` to keep revision history lookups snappy.
- [ ] **Published Catalog `ETag` Caching:** Once user, draft, vote, and comment data are served separately from the published catalog, add `ETag` / `304 Not Modified` conditional caching on the read-only published ruleset endpoint.
- [ ] **Session Controls & Live Role-Change Sync:** Add a "Sign out all devices" action for users and Admins, and refresh the client's view automatically when an account's roles change mid-session.
- [ ] **Indexed Sign-In Lookups & Multi-Provider Identity Linking:** Add direct indexed account lookups during sign-in and an explicit identity-linking model so Google Sign-In and future **Eru UMS** accounts connect cleanly even when email addresses differ.
- [ ] **Admin Audit Log Filtering & Canon Action Logging:** Add search and pagination to the Admin Audit Log view, and record Canon Sync and Snapshot Export/Import actions in the audit log.
- [ ] **Committee Workbench Cleanup, Edition CRUD & Admin Publish Flow:** Implement the workflow and steps detailed in **Section 4**.
- [ ] **Multi-Select Status Mover & Production Promotion:** Add bulk status transitions in the Workbench, verify the full Preview dataset, merge `development` → `main` on GitHub, and promote verified canon via Canon Snapshot import.
- [ ] *(Later)* **Stepwise PDF Ingestion:** Add guided ingestion of legacy PDF rulesets into the normalized domain tables.

### Phase C — Subpage Integration & Ongoing Operations
- [ ] *(Deferred until `www.the-vortex.nl` host is ready)* **Subpage Routing / Embedding:** Configure `www.the-vortex.nl` routing and adjust Vite `base` / headers if hosted under a subpath (e.g., `/codex/`).
- [ ] **Observability & Error Logging:** Enable Vercel Analytics / Speed Insights and application error monitoring (e.g., Sentry) on Production.
- [ ] **Production Configuration & Traffic Protection:** Finalize production environment validation and configure traffic throttling / rate limiting (via Vercel WAF or API middleware) for public and authentication endpoints.
- [ ] **Ongoing Release Cadence:** Maintain the standard workflow: AI Studio commit → `development` → Vercel build & Preview QA → PR to `main` → Production release.
- [ ] *(Future)* **Eru UMS Integration & Dependency Cleanup:** Plug **Eru UMS** into `server/auth/registry.ts` and remove any remaining unused starter packages (`@google/genai`, `xlsx`).

---

## 4. Planned Workflow: Committee Workbench, Editions & History

### 4.1 Clear Separation of Purpose
* **Rules & Tools (`Knowledge Base`):** The live, player-facing ruleset (`Published` canon) plus reference calculators.
* **Committee (`Committee Workbench`):** Strictly the **active workspace & release staging desk**. Published items leave the Workbench so reviewers only see work that still needs action:
  1. **Review Queue (default view):** `Draft` and `Under Review` proposals only (`Published` and `Archived` hidden from the active workbench).
  2. **Approved / Staged:** `Approved` proposals waiting to be included in an upcoming Edition release.
  3. **Editions Manager (new sub-view):** Browse all Editions, manage your own `Draft` Editions, inspect staged `Approved` proposals, and let Admins publish an Edition.
  4. **Categories & Lookups (new sub-view — deferred from Phase A):** Manage **Skill Domain Categories** (and future reusable lookup lists) so Committee members can propose, edit, rename, or retire dropdown values used in `Basic Skills` and `Extra Skills` without code changes.
* **History (`History & Audit`):** The **permanent historical record**:
  1. **Item Revisions:** Every create, edit, status change, approval, publish, revert, and deletion across all entities.
  2. **Edition Changelogs:** Release notes generated automatically when an Admin publishes an Edition, archiving every `Active` and `Archived` Edition.

### 4.2 Target End-to-End Workflow
```text
1. Draft Proposal         Referee / Committee creates a proposal (Draft)
                          └─► Attached to an existing Draft Edition (or unassigned backlog)
                                │
2. Review & Vote          Committee moves Draft ─► Under Review
                          └─► Discussion, comments, word-diff review, voting
                                │
                          ┌─────┴─────┐
                          ▼           ▼
3a. Return / Reject    Back to Draft  3b. Approve (vote passes)
                       (or Rejected)      Proposal ─► Approved (locked from voting)
                                          └─► Leaves active Review Queue
                                          └─► Appears in its Draft Edition as "Ready to Publish"
                                                        │
4. Edition Staging        Committee creates/edits/deletes their own Draft Editions
   (Editions tab)         (all Committee members can view every Edition; owner-only editing)
                          └─► Assign/reassign Approved proposals & prepare release summary/notes
                                                        │
5. Admin Publish          Only Admin (or publish-authorized role) clicks "Publish Edition"
   (single transaction)   ├─► Checks for leftover Draft / Under Review items in that Edition
                          │   (Admin chooses: block publish OR move leftovers to another Edition)
                          ├─► Current `Active` Edition ─► `Archived`
                          ├─► Target `Draft` Edition  ─► `Active` (release date stamped)
                          ├─► Staged `Approved` proposals ─► `Published`
                          │   (edit/delete proposals apply/archive superseded canon items)
                          ├─► Creates `Published` revision entries for every promoted item
                          ├─► Generates Edition Changelog entry automatically
                          └─► Records release action in the Admin Audit Log
                                                        │
6. Post-Publish State     • Promoted items vanish from the Committee Workbench
                          • Promoted items appear live in `Rules & Tools`
                          • Release notes & per-item logs appear permanently in `History`
```

### 4.3 Open Workflow Items to Resolve During Implementation
1. **Edition ownership metadata:** Add creator and publish tracking fields to `ruleset_versions` so owner-only editing/deletion and publish auditing work reliably.
2. **Edition CRUD & publish API:** Add dedicated endpoints to list, create, update, delete, and publish Editions.
3. **Hide published/archived rows from the Workbench:** Change default Workbench queries and UI filters to exclude `Published` and `Archived` items.
4. **Stop free-text version auto-creation:** Require proposals to reference an existing `Draft` Edition (or stay unassigned in a backlog) rather than silently generating version records from arbitrary text.
5. **Single atomic publish flow:** Move release publishing from individual item transitions to an atomic Edition publish flow that automatically generates changelogs.
6. **Edit & removal resolution:** When an edit or deletion proposal (`...-DEL`) is published, automatically replace or archive the superseded canon item so duplicates do not appear in `Rules & Tools`.
7. **Leftover & delete safeguards:** Handle deleting a `Draft` Edition that still contains proposals gracefully (with reassignment prompt), and prompt Admins to block or move leftover `Draft`/`Under Review` items when publishing.
8. **Rejected outcome & post-publish revert policy:** Decide whether rejected votes return to `Draft` or use a dedicated `Rejected` status, and ensure reverting a `Published` item creates a new `Draft` correction proposal rather than rewriting a released Edition.
9. **Snapshot & audit coverage:** Preserve Edition ownership metadata in Canon Snapshots and record Edition lifecycle actions in the Admin Audit Log.
10. **Skill Domain Categories management (Committee tab — future spec):** Replace the hardcoded `SKILL_DOMAIN_CATEGORIES` array in `src/data/skills.ts` with a database-backed lookup table so the Committee can govern the `Basic Skills` / `Extra Skills` category dropdown values:
    * **Table (`skill_domain_categories`):** `id` (PK slug, e.g. `combat`), `label_nl`, `label_en`, `sort_order`, `is_active` (default `true`), `version_id` (FK → `ruleset_versions`), `status` (`Draft | Under Review | Approved | Published | Archived`), `created_by_id`, `updated_by_name`, timestamps.
    * **Link to `skills`:** Add nullable `domain_category_id` (FK → `skill_domain_categories.id`, `ON DELETE SET NULL`), backfill existing skills by matching `skill_category_nl` / `skill_category_en`, and keep display labels synced on rename so existing skills update cleanly.
    * **Initial seed values (from current presets):** `combat` (*Gevechtsvaardigheden / Combat* — 2 skills), `magic` (*Magische Vaardigheden / Magic* — 4 skills), `healing` (*Heelkunde / Healing* — 1 skill), `crafting` (*Ambacht & Alchemie / Crafting & Alchemy* — 36 skills), plus currently unused presets to review/keep or retire: `tactics` (*Tactiek & Leiderschap / Tactics & Leadership*), `stealth` (*Schaduw & Steelsheid / Stealth & Subterfuge*), `general` (*Kennis & Algemeen / Knowledge & General*).
    * **API & Snapshots:** Expose `GET /api/skill-domain-categories` (public for published/active rows), `POST / PATCH / DELETE` (Committee propose/edit; block deleting categories still referenced by skills, preferring retire/archive or reassignment), include `skillDomainCategories` in `GET /api/bootstrap` and Canon Snapshot JSON export/import, and log mutations in revisions/audit logs.
    * **Committee UI:** Add a **Categories / Lookups** sub-tab in `CommitteeWorkbench` allowing Committee members to propose new categories, propose renames (NL/EN), reorder, or archive unused categories, and wire `SkillsSection` dropdowns and filters to read from the live table instead of `SKILL_DOMAIN_CATEGORIES`.

### 4.4 Step-by-Step Implementation Plan
1. **Schema & Ownership Migration:** Add nullable `created_by_id`, `updated_at`, `published_by_id`, and `published_at` columns to `ruleset_versions`, backfill existing seeded Editions cleanly, update TypeScript types, and include ownership fields in Canon Snapshot export/import.
2. **Edition CRUD API:** Add `GET /api/versions` (list all Editions with counts by status), `POST /api/versions` (create `Draft` Edition), `PATCH /api/versions/:id` (edit own `Draft` Edition or Admin), and `DELETE /api/versions/:id` (delete own empty `Draft` Edition or Admin, returning a clear conflict response if proposals remain attached). Log all mutations in the Admin Audit Log.
3. **Edition Assignment & Version Validation:** Validate new proposals against existing `Draft` Editions (or backlog) instead of auto-creating versions from free text. Add an endpoint to assign or move non-published proposals between `Draft` Editions.
4. **Atomic Admin Publish Flow:** Add `POST /api/versions/:id/publish` executed in a single database transaction: handle leftover `Draft`/`Under Review` items (`block` or `move`), archive the previous `Active` Edition, activate the target Edition, promote `Approved` proposals (resolving edits/removals), write `Published` revisions, auto-generate the Edition Changelog, and log the release. Align individual item status transitions so regular publishing flows through **Publish Edition**.
5. **Declutter Committee Workbench & Add Editions Sub-View:** Exclude `Published` and `Archived` rows from the Workbench, split into **Review Queue**, **Approved / Staged**, **Editions**, and **Categories & Lookups** sub-views, and show Create/Edit/Delete controls only on a user's own `Draft` Editions (plus **Publish Edition** with a pre-flight summary modal for Admins).
6. **Skill Domain Categories Lookup & Committee Management:** Create `skill_domain_categories`, link `skills.domain_category_id` with backfill, seed the 7 existing presets (reviewing the 3 unused ones), add API routes and Canon Snapshot support, and wire both the **Categories & Lookups** Committee sub-view and `SkillsSection` dropdowns/filters.
7. **Refine History & Audit View:** Pair released (`Active`/`Archived`) Edition Changelogs cleanly with clickable links to their published revisions, and ensure post-publish reverts create a new `Draft` correction proposal instead of mutating live canon silently.
8. **Preview QA & Verification:** Verify the full lifecycle and role boundaries on the Preview database (visitor, Referee, Committee owner vs. non-owner, and Admin publishing), confirming promoted items leave the Workbench, appear in `Rules & Tools`, archive the prior Edition, and generate changelog, revision, and audit entries.
