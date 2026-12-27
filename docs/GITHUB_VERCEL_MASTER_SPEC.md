# Master Specification: GitHub & Vercel Pipeline Integration

**Project:** Codex • Vortex Adventures Ruleset Hub  
**Scope:** Integrating the codebase into a GitHub + Vercel CI/CD pipeline (no local CLI workflow) and preparing it for production multi-user deployment.

---

## 1. Current Codebase Baseline & Readiness

* **Application Type:** Client-side Single-Page Application (React 19, TypeScript, Vite 8, Tailwind CSS v4).
* **Entry & Build:**
  * Entry point: `index.html` → `src/main.tsx` → `src/App.tsx`
  * Type-check command: `npm run lint` (`tsc --noEmit`)
  * Build command: `npm run build` (`vite build` → outputs static bundle to `dist/`)
  * Asset handling: All live images (including `src/assets/images/va-crest-logo.png`) reside under `src/assets/images/`. `vite.config.ts` includes a `copy-unbundled-src-assets` plugin that copies `src/assets` into `dist/src/assets` on build.
* **What Currently Exists vs. Production Gaps:**
  * **Static SPA Build:** Connected to Vercel via GitHub bot integration and already building `development` at `https://va-codex-git-development-thorfgins-projects.vercel.app/`.
  * **Backend / Server:** No server entry point (`server.ts`) or `/api/*` routes exist yet (`express`, `@types/express`, `dotenv`, and `@google/genai` are retained in `package.json` for planned future expansion/cleanup).
  * **Persistence & Auth (Critical Gap):** All proposals, edits, comments, role views, and theme state currently live in `window.localStorage` (`src/App.tsx`) alongside static TypeScript seed data (`src/data/*`). There is no multi-user sync or real authentication yet.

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
                                             │
                                             ▼ (QA accepted → PR to `main`)
                                   GitHub Pull Request
                                   (`development` ──► `main`)
                                             │
                                             ▼ (merged)
                                Vercel Production Deployment
```

* **AI Studio → GitHub (`development`):** All code changes are committed directly from AI Studio to the `development` branch (no local development environment or CLI commands).
* **Vercel as Gatekeeper:** Vercel handles install, TypeScript validation (`tsc --noEmit`), and Vite production build (`vite build`) on every commit to `development` and every PR to `main`. GitHub Actions is intentionally omitted because Vercel enforces the gatekeeper check directly.
* **Acceptance & Promotion:** Changes are verified on the `development` Preview URL (`https://va-codex-git-development-thorfgins-projects.vercel.app/`), then promoted to `main` via a GitHub Pull Request for automatic Production deployment.
* **Persistence Layer (Phase 3):** External database + real Auth (Vercel Serverless `/api/*` + Postgres/Supabase/Neon, or Firebase Auth + Firestore) so Committee proposals, reviews, and character records persist across users and devices.

---

## 3. Repository & GitHub Setup

### 3.1 `.gitignore` & Tracked Files
`.gitignore` excludes `node_modules/`, `dist/`, `.env*`, `.aistudio`, and `public/`.

* Because commits come straight from AI Studio without local Git CLI access:
  * If `public/` was pushed to GitHub before `public/` was added to `.gitignore`, remove the `public/` folder once via the GitHub web UI on `development` (Git `.gitignore` only prevents *untracked* files from being added, not previously committed folders).
* Lockfile: `bun.lock` is present in the repo root and automatically detected by Vercel builds—no separate `package-lock.json` is needed.

### 3.2 Package Hygiene (`package.json`)
* Package `"name"` is set to `"codex-vortex-adventures"`.
* Future-use packages (`express`, `@types/express`, `dotenv`, `@google/genai`) are intentionally kept for now and will be cleaned up or wired up during backend/Phase 3 work.

### 3.3 Branch Strategy & Protection Rules (GitHub Web UI Settings)
* **`development`:** Active integration branch receiving AI Studio commits and triggering Vercel Preview builds.
* **`main`:** Protected production branch.
  * Require a Pull Request (`development` → `main`) before merging.
  * Require the **Vercel** deployment status check to pass before merging so failed builds cannot reach `main`.
  * Disable force pushes and direct pushes to `main`.

---

## 4. Vercel Configuration Specification

### 4.1 Gatekeeper Build, Routing & Caching (`vercel.json`)
`vercel.json` at the repository root enforces typechecking before bundling, configures SPA fallback rewrites, and applies immutable caching to hashed Vite assets:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "vite",
  "buildCommand": "npm run lint && npm run build",
  "outputDirectory": "dist",
  "rewrites": [
    {
      "source": "/((?!api/|assets/|src/assets/).*)",
      "destination": "/index.html"
    }
  ],
  "headers": [
    {
      "source": "/assets/(.*)",
      "headers": [
        {
          "key": "Cache-Control",
          "value": "public, max-age=31536000, immutable"
        }
      ]
    }
  ]
}
```

* Because `vite.config.ts` copies `src/assets` into `dist/src/assets`, excluding `src/assets/` from the SPA rewrite ensures `/src/assets/images/va-crest-logo.png` (used by `<link rel="icon">` in `index.html`) serves as a real PNG rather than falling back to `index.html`.
* Leave **Install Command** on Vercel's default/auto-detected setting so `bun.lock` continues working seamlessly.

### 4.2 Environment Variables
Configure per environment (**Production**, **Preview**, **Development**) inside **Vercel → Project Settings → Environment Variables**—never commit `.env` files:

* Public client-side configuration (safe to expose to the browser) **must** use the `VITE_` prefix (e.g., `VITE_FIREBASE_API_KEY`, `VITE_SUPABASE_URL`, etc.).
* Private credentials (database connection strings, `GEMINI_API_KEY`, webhook secrets) **must never** use `VITE_` and must only be accessed inside Vercel Serverless Functions (`/api/*.ts`).

---

## 5. Hosting & Subpage Integration Note (`www.the-vortex.nl`)

* No standalone custom domain (e.g., `codex.*`) will be attached to Vercel directly.
* Future public access will route through a subpage on `www.the-vortex.nl` once the external host configuration on `www.the-vortex.nl` is ready (reverse proxy, subpath rewrite, or embed).
* When implementing that subpage later, verify whether Vite `base` path or reverse-proxy headers need adjustment if the app is served under a subpath (e.g., `/codex/`) rather than root `/`.

---

## 6. Production Data, Auth & RBAC Specification (Required for Live Team Use)

Because this app manages **versioned rulesets, draft/under-review proposals, comments, moderation, and role permissions** (`Player`, `Referee`, `Committee`, `Moderator`), deploying with `localStorage` alone means every user only sees their own browser state. Before opening the Vercel URL to the rules committee or players, implement:

1. **Authentication:**
   * Replace the dev role/user switcher with real sign-in (e.g., Google/Email OAuth via **Firebase Auth**, **Supabase Auth**, or **Auth.js**).
   * Keep a strictly gated development-only user switcher behind `import.meta.env.DEV` if helpful for testing.
2. **Persistent Database:**
   * Store `RulesetItem` entries, `ItemRevision` history, `CommitteeComment` threads, user role assignments, and custom character/imbue/alchemy proposals in a hosted database:
     * **Vercel-native option:** Neon/Vercel Postgres + Drizzle ORM + Vercel Serverless Functions (`/api/*`).
     * **Serverless BaaS option:** Firebase Firestore + Firestore Security Rules (`firestore.rules`).
   * Seed the initial canon rules, skills, spells/techniques, herbs, crafting materials, and imbues cleanly once via a seed script or read-only baseline + overlay diffs.
3. **Server-Enforced RBAC:**
   * Enforce `view_drafts`, `propose_rules`, `edit_rules`, `approve_rules`, and `moderate_comments` on the server/database rules layer—not only in React UI conditionals.

---

## 7. Phased Execution Checklist

### Phase 1 — Repository & Vercel Gatekeeper Setup
- [x] Verify `package.json` project identity (`codex-vortex-adventures`) and `.gitignore` (`public/` excluded).
- [x] Confirm `bun.lock` compatibility with Vercel's auto-build pipeline and keep future-use dependencies (`express`, `@types/express`, `dotenv`, `@google/genai`).
- [x] Add `vercel.json` with strict gatekeeper `buildCommand` (`npm run lint && npm run build`), SPA fallback rewrites, and asset cache headers.
- [ ] Commit Phase 1 changes from AI Studio to `development` and confirm the Vercel Preview build passes on `https://va-codex-git-development-thorfgins-projects.vercel.app/`.
- [ ] *(GitHub Web UI — if `public/` was committed earlier)* Delete any tracked `public/` directory directly in GitHub on `development` so `.gitignore` keeps it excluded going forward.
- [ ] *(GitHub Web UI)* Enable branch protection on `main`: require Pull Request from `development`, require **Vercel** status check to pass, and block direct/force pushes.

### Phase 2 — Preview Verification & Subpage Readiness
- [ ] Verify all images (`va-crest-logo.png`, dashboard cards, favicon) load with `200 OK` on the Vercel `development` Preview URL.
- [ ] Verify SPA fallback routing (refreshing/visiting non-root paths returns `index.html` cleanly) and confirm PDF/Excel exports (`jspdf`, `xlsx`) and all Rules calculators work in the Vercel production bundle.
- [ ] Verify first PR promotion (`development` → `main`) triggers a clean Vercel Production deployment.
- [ ] *(Later, when `www.the-vortex.nl` host is ready)* Configure subpage routing/embedding on `www.the-vortex.nl` and adjust Vite `base` / headers if hosted under a subpath.

### Phase 3 — Multi-User Persistence & Auth
- [ ] Choose backend stack (Vercel Postgres + `/api/*` or Firebase Auth + Firestore).
- [ ] Provision database and configure environment variables in Vercel (separate Preview vs. Production databases).
- [ ] Replace `localStorage` data state with persisted API/Firestore queries and mutations.
- [ ] Enforce real authentication and server/rules-side RBAC for Committee, Referees, Moderators, and Players.
- [ ] Seed initial canon ruleset data and set up automated database backups.

### Phase 4 — Ongoing Operations
- [ ] Enable Vercel Analytics / Speed Insights and error logging (e.g., Sentry) on Production.
- [ ] Maintain release workflow: AI Studio commit → `development` → Vercel gatekeeper build & Preview QA → PR to `main` → Vercel Production release.
