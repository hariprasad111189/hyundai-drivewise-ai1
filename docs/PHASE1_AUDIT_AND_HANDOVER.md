# Hyundai DriveWise AI — Phase 1 Audit Report and Handover

**Date:** 7 Dec 2026  
**Scope:** Phase 1 of the master audit prompt (inspect, run, report). **No project files were changed.** All work was done on a throw-away copy of your ZIP.  
**Status:** Phase 1 is about 70% complete (see section 9 for what is not yet read).

---

## 1. How the audit was done (and its limits)

| Item | Detail |
|---|---|
| Extracted | `hyundai-drivewise-ai.zip` (716 files, 280 tracked in git, 20 new untracked, 27 modified) |
| Clean install | `rm -rf node_modules && npm ci` on Linux, Node 22.23.5. The ZIP's Windows `node_modules` cannot run on Linux (its `.bin` shims are not executable), so results from the ZIP's own install would be meaningless |
| Commands actually run | `npm ci`, `typecheck`, `lint`, backend tests, frontend tests, `build`, `npm audit` |
| Static audits | git history and tracked-file secret scan, input and CSS audit, placeholder / TODO / dead-handler scan, hardcoded-spec scan, route and nav comparison, image analysis |
| **Not possible here** | Running the app against your real Supabase, live E2E, email, deployment. There are no credentials (and I will not use or ask for your keys) and no browser (Playwright download hosts are blocked). These items stay **NOT VERIFIED** until you run them locally |

---

## 2. Architecture (as found)

- **Monorepo (npm workspaces):** `frontend/`, `backend/`, `database/`, `docs/`, `scripts/`. About 29,850 lines of TypeScript.
- **Frontend:** React 19 + Vite 7 + TypeScript 5.9 + Tailwind v4 + shadcn + TanStack Query + react-hook-form + zod 3 + recharts + `motion`. Routes are lazy-loaded. Dark theme is the default with a toggle.
- **Backend:** Express + TypeScript, Zod validation, pino logging, helmet, CORS allow-list, rate limiting, `trust proxy`, request timeout. About 13 routers, all mounted in `routes/index.ts`. A background document worker runs in-process.
- **Data:** Supabase Postgres + pgvector, migrations `001`–`010`, RLS, private `brochures` bucket, Supabase Auth.
- **AI:** Gemini embeddings (768-d) and Gemini chat. Hybrid retrieval, citation validator, confidence policy, deterministic scoring engine, Hallucination Test Lab.
- **Deploy config present:** `render.yaml`, `frontend/vercel.json`, deployment guide, security guide.
- **Flow:** browser → Supabase Auth (JWT) → Express (`requireAuth`, owner-scoped queries via the service-role client) → Postgres / Storage / Gemini.

---

## 3. Verification results (real output)

| Check | Result |
|---|---|
| Typecheck (backend + frontend) | **PASS**, 0 errors |
| Lint | **PASS**, 0 errors, 5 warnings (react-refresh "only-export-components") |
| Backend tests | **PASS**: 22 files, **116 / 116** |
| Frontend tests | **PASS**: 14 files, **30 / 30** (with warnings, see Q1) |
| Production build | **PASS**. Main chunk **887 kB** (268 kB gzip), Analytics 485 kB, Markdown 171 kB |
| `npm audit --omit=dev` | **1 high** (zod), see Sec2 |
| `npm audit` (all) | 4 total (1 moderate, 1 high, 2 critical; the critical ones are dev-only vitest / tinypool) |
| Runtime, E2E, live DB / RLS, email, deployment | **NOT VERIFIED** (see section 1) |

---

## 4. Feature inventory

All 13 planned modules exist in code and have tests. **Working in code and tests, but not yet runtime-verified by me:** auth, profile, documents (upload, preview, edit, reprocess, delete, history), PDF extraction and chunking worker, embeddings, RAG chat with citations, vehicle explorer and extraction cache, creta/alcazar and variant comparison, recommendations and Finder, comparison studio (save, print-to-PDF), garage, analytics, Test Lab, minimal admin, 404 and error boundary.

**Genuine AI that must be preserved:** RAG chat, extraction, recommendation explanations, Test Lab. Nothing in the code is fake AI.

**Fake-content scan result: clean.** No TODO / FIXME / dummy data, no empty click handlers, no `console.log`, no `any` / `@ts-ignore`, no hardcoded vehicle specs, no testimonials or "trusted by" claims. Landing decorative widgets are labelled "Example".

---

## 5. Findings

Severity: **C** critical, **H** high, **M** medium, **L** low.

| ID | Sev | Area | Finding | Proposed fix |
|---|---|---|---|---|
| **S1** | **C** | Security | Your ZIP contained **real** `backend/.env` and `frontend/.env`: Supabase URL and keys (including the **service-role** key) and the **Gemini key**. They are correctly git-ignored and **never in git history**, but the keys have now been shared outside your machine | **Rotate** the Supabase service-role / secret key and the Gemini key, and update local env files and Render. Do this before any deployment. Never zip `.env` files again |
| **U1** | **H** | UI, **invisible typed text** | **Root cause found.** Tailwind v4 preflight makes inputs `color: inherit; background: transparent`. The app's default theme is dark, so body text is light. About 30 inputs / selects / textareas across 12 files use `border-slate-300` with **no text or background class** and sit inside hardcoded `bg-white` cards, so light text lands on white. Affected: Documents (search, filters, upload and edit dialogs), Finder, Compare, Vehicle detail, Search Test, Garage save dialog, Recommendation results. Login, Chat, Profile and others already use theme tokens and are fine | Create shared `Input`, `Select`, `Textarea` components that use tokens only, replace every raw element, and add a global base rule for text, placeholder, caret, selection, disabled and autofill colours in both themes. Add a test that fails if a raw `<input>` lacks token classes |
| **U2** | **H** | UI, theme | The same pages hardcode light-only colours: `bg-white` (about 70 uses), `text-slate-*` (about 280), `border-slate-*` (about 130). Result: half-light / half-dark screens in the default theme | Migrate those files to design tokens (`bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`) |
| **U3** | M | UI, images | Module 11B is **partly applied**: image pipeline, motion primitives, hero carousel and landing exist, but `public/images` is empty, the manifest has **0 images**, and `LICENSED_VEHICLE_MEDIA` is all `null`. Your 11 photos are not integrated yet. `docs/screenshots` has only 3 public pages | See section 7 |
| **U4** | M | UI | Cockpit restyle was applied to landing, auth and shell only. App pages (Documents, Compare, Finder, Vehicle detail, Search Test) are still the old style | Part of the U2 migration |
| **D1** | M | Deployment | `render.yaml` hardcodes `gemini-2.5-flash` and `gemini-embedding-001`. Model availability must be re-verified against current Gemini docs before deploy | Check docs, keep names env-driven, update the example |
| **D2** | M | Email | The prompt requires proper email integration. Current plan has email confirmation OFF to avoid the built-in sender's low rate limit | Prepare Supabase and SMTP checklist and templates (no external action without your approval) |
| **P1** | M | Performance | Main bundle 887 kB (268 kB gzip) is heavy for a landing visitor. Analytics (recharts) is already split, but Markdown / motion / shared vendor code are in the entry chunk | Add `manualChunks` for vendor, verify motion uses `LazyMotion`, measure with Lighthouse |
| **Sec2** | M | Dependencies | `zod` GHSA-mrhx-c7xc-m3w5 (memory exhaustion on oversized constrained collections). Production dependency. Installed 3.25.76; the fixed version is 4.6.7, a **major** upgrade | Needs your decision (see section 8). Current mitigation: 1 MB JSON limit, auth required on all non-health routes |
| **Sec3** | L | Dependencies | `vitest` / `@vitest/mocker` / `tinypool` advisories, including critical, **dev-only**; fix is vitest 5 (breaking) | Defer. Do not run `npm audit fix --force`. Document in `docs/security.md` |
| **Q1** | L | Tests | `VehiclesAndCompare.test` mock returns `undefined` for the variants query; several `act()` warnings (CountUp, BrochureDemoSection) | Fix mocks / wrap in `act`; behaviour is unaffected |
| **Q2** | L | Lint | 5 react-refresh warnings (hooks exported beside components) | Split hook files |
| **Q3** | L | Repo | Windows CRLF line endings cause noisy diffs (`package-lock.json` shows 25k changed lines, only about 700 real) | Add `.gitattributes` (`* text=auto eol=lf`), normalise once |
| **Q4** | L | Structure | `features/*` mostly holds `.gitkeep` while page code lives in `pages/` | Leave as is (rewrite is risky); document it |
| **R1** | M | Docs | `README.md` is 67 lines. The prompt requires 21 sections (screenshots, structure, deploy, email, limitations, credits, and more) | Rewrite at the end, from verified facts only |
| **G1** | M | Git | 27 files of Module 11B work are **uncommitted** | Commit in three chunks (tokens / landing / pages) before Phase 2 |

---

## 6. Image review (11 files, all JPG)

| # | File prefix | Content | Size | Notes |
|---|---|---|---|---|
| 1 | `5Ydf` | Aura, rear, grey | 750×500 | low-res; white background |
| 2 | `p6pok` | Aura, side, red | 500×500 | **very low-res**; white background |
| 3 | `2QV1` | Aura, front 3/4, teal | 1248×832 | good; white background |
| 4 | `gMcky` | i20, rear, red | 1120×600 | good; white background |
| 5 | `wUBz` | i20, side, red | 898×599 | OK; white background |
| 6 | `ocZR` | i20, front 3/4, blue studio | 930×620 | good; **number plate visible** |
| 7 | `-Mfd3` | Creta, rear, red, city | 1331×860 | good for hero; **number plate visible** |
| 8 | `FsQh` | Creta, front 3/4, black | 1296×972 | good; white background |
| 9 | `mBYW` | Interior (tan / black, curved screen) | 728×485 | **low-res**; model unclear |
| 10 | `9PDT` | Alcazar, side, green, grass | 930×620 | good for hero |
| 11 | `54im` | Alcazar, front 3/4, dark green | 1296×972 | good; white background |

**Concerns to resolve before integration**
1. **Licensing / source.** These look like manufacturer or car-portal listing photos. Please tell me the source of each (and licence or permission) so it can go in `docs/credits.md`. I will not add images of unknown provenance to a public repo without that record. This is also why the original plan used original SVG art.
2. **Number plates** are readable in #6 (MH…) and #7 (TN…). Plan: blur or crop them before publishing.
3. **White-background cut-outs** (#1–5, #8, #11) will look like white boxes on the dark theme. Plan: place them on a light "showroom" panel, or remove the background (needs a tool or your approval).
4. **Low resolution** (#1, #2, #9) is fine for small thumbnails only, not heroes or full-width use.
5. **Interior #9:** is it the Creta or the Alcazar? (The prompt says to ask when unsure.)

**Proposed use (pending your answers):** model cards: #11 Alcazar, #8 Creta, #6 i20, #3 Aura. Hero carousel: #10, #7, #6, #11 on dark-gradient panels. Vehicle detail galleries: remaining shots per model. Interior #9: detail page only, small.

---

## 7. Repair plan (priority order, mapped to the master prompt phases)

| Step | Work | Needs your approval? |
|---|---|---|
| 0 | Rotate keys (S1). Commit current UI work (G1). Add `.gitattributes` (Q3) | You do the rotation |
| 1 | **Fix invisible text and theme consistency (U1, U2, U4):** shared form components, token migration of the 12 files, automated "no raw input" test, contrast and axe tests in both themes | Approved by your prompt |
| 2 | Integrate images (U3, section 6) with optimisation, alt text, fallbacks, credits | **Yes: licences, plates, background handling** |
| 3 | Performance (P1), test hygiene (Q1, Q2), docs of unused / dead code | No |
| 4 | Security report (S1, Sec2, Sec3) with evidence | **Yes: zod 4 upgrade decision** |
| 5 | Local runtime verification checklist run by you (auth, upload, RAG, compare, finder, garage, admin, Test Lab) with my fix prompts for anything that fails | You run it |
| 6 | Deployment and email preparation (D1, D2): env files, Render / Vercel checklist, Supabase and SMTP checklist, git-history re-scan | **Stop before executing external actions** |
| 7 | README rewrite (R1), screenshots at 375 / 768 / 1280 / 1440, final test report | No |

---

## 8. Decisions I need from you

1. **Keys:** confirm you will rotate the Supabase service-role / secret key and the Gemini key.
2. **Images:** source and licence for each photo; OK to blur number plates; OK to put cut-outs on light showroom panels; is #9 Creta or Alcazar?
3. **zod:** (a) migrate to zod 4 (about half a day, touches most validators, needs full retest), or (b) keep zod 3 with the documented 1 MB limit mitigation and revisit later. **My recommendation: (b) now, (a) only if time remains.**
4. **Theme default:** keep dark as the default (my recommendation, matches the cockpit design) or switch to light?

---

## 9. What Phase 1 has NOT yet covered (to finish the inspection)

- Line-by-line read of `backend/src/services/**`, repositories, and most controllers (only structure, tests, and targeted scans so far).
- All SQL migrations and RLS policies (listed, not read). Needs a read plus your `security:live` run.
- Remaining pages in full (Dashboard, Chat, Analytics, Garage, Admin, Profile, Test Lab) beyond targeted scans.
- `README.md` and `docs/*` accuracy review.
- Real browser checks at the 8 widths requested.

---

## 10. Handover

**Where we are:** Phase 1 audit delivered. Awaiting your approval and answers to section 8 before any change.

**Rules to keep in force:** inspect before editing; no destructive DB changes; no secrets in chat; do not push, deploy, publish, change production Supabase, or configure SMTP without explicit approval; never mark a feature verified without evidence.

**Exact message to paste into a new Claude conversation (attach the ZIP and this file):**

```
Continue my Hyundai DriveWise AI project from the attached PHASE1_AUDIT_AND_HANDOVER.md.
Phase 1 audit is done (typecheck, lint, 116 backend + 30 frontend tests, and build all pass on a clean Linux install).
Main findings: (1) invisible typed text caused by ~30 inputs with no text/background colour inside hardcoded bg-white cards while dark is the default theme; (2) 11B image integration incomplete; (3) real .env files were in my ZIP so I have rotated keys; (4) README is far short of the required 21 sections.
My answers to section 8: <fill in: keys rotated yes/no; image sources/licences; blur plates yes/no; cut-outs on light panels yes/no; image #9 is Creta/Alcazar; zod option a or b; dark default yes/no>.
Start with Repair Step 0 and Step 1 (shared Input/Select/Textarea, token migration, no-raw-input test, contrast tests). Do the work in small verified commits, report files changed and tests run, and stop at each deployment boundary.
```

**Exact Cursor prompt for Step 1 (can be used directly if Claude credits run out):**

```
Inspect the repo first. TASK: fix invisible typed text and light/dark inconsistency. Presentation only; do not change behaviour, API calls or tests' intent.
ROOT CAUSE: Tailwind v4 preflight sets inputs to color:inherit and background:transparent. Dark is the default theme, but ~30 inputs/selects/textareas use "border-slate-300" with no text/bg classes inside hardcoded bg-white containers (Documents page + Upload/Edit dialogs, Finder, Compare, Vehicle detail, Search Test, Garage SaveToGarageButton, RecommendationResultsView, Admin, History, TestLab).
1) Create src/components/ui/{input,select,textarea}.tsx using ONLY theme tokens: bg-background, text-foreground, placeholder:text-muted-foreground, border-input, caret-primary, selection colours, focus ring (focus-visible:ring-2 ring-ring), disabled state (opacity + cursor), min-h-10, text-sm. Add a size="sm" variant for compact filters.
2) Add base CSS in index.css (both :root and .dark): input/textarea/select color, placeholder color, caret-color, ::selection, :disabled, and :-webkit-autofill (box-shadow inset + -webkit-text-fill-color so autofilled text is readable). Native <select> options must also be readable (option background/color).
3) Replace EVERY raw <input>/<textarea>/<select> (except type=file/hidden/checkbox/radio, which get accent-primary) with the shared components.
4) Migrate hardcoded bg-white, text-slate-*, bg-slate-*, border-slate-* in those files to tokens (bg-card, bg-muted, text-foreground, text-muted-foreground, border-border). Keep status colours (emerald/amber/rose) but add dark: variants.
5) Tests: (a) a vitest that scans src/**/*.tsx and FAILS if a raw <input|textarea|select> (excluding file/hidden/checkbox/radio) is used outside components/ui; (b) a component test per shared field rendering in light and dark that asserts classes include text-foreground and bg-background; (c) axe checks on Login, Register, Documents (with upload dialog open) and Finder in both themes.
6) Extend the Playwright responsive script: type "VISIBLE-TEXT-TEST" into each page's first input at 375 and 1280 in dark and light, compute getComputedStyle color vs background-color, and fail if contrast ratio < 4.5.
Run typecheck, lint, test, build. Commit: "fix(ui): visible form text, shared inputs, token migration". Report files changed, tests run/passed, and any inputs you could not migrate.
```

**Progress tracker**

| Phase | Status |
|---|---|
| 1 Inspection and audit | **IN PROGRESS** (~70%; sections 1–8 done, section 9 pending) |
| 2 Functionality audit (runtime) | NOT STARTED (needs your local run) |
| 3 Bug fixes | NOT STARTED (U1 root cause identified) |
| 4 UI/UX redesign | PARTIAL (landing, auth, shell done; app pages pending) |
| 5 Image integration | BLOCKED on section 8 answers |
| 6 Fake-AI removal | **DONE: nothing to remove** (scan clean) |
| 7 Performance | NOT STARTED (bundle measured) |
| 8 Security audit | PARTIAL (deps and secrets checked; RLS live test pending) |
| 9 Full QA | PARTIAL (static, unit, build pass; E2E and responsive pending) |
| 10 Deployment prep | PARTIAL (configs exist; model names, email, SMTP pending) |
| 11 README and docs | NOT STARTED (README far too short) |
