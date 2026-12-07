# Final Test Report

**Report date:** 2026-12-07  
**Scope:** Current local build and test run, prior Phase C screenshot/browser evidence, and the recorded Phase D–F audit results. No deployment, dashboard change, or live Supabase test was performed for this report.

## Totals

| Executed automated check | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Backend Vitest | 116 | 0 | 0 |
| Frontend Vitest | 34 | 0 | 0 |
| Responsive Playwright on local production preview | 41 | 0 | 1 |
| Backend + frontend production build | 1 | 0 | 0 |
| **Total executed checks** | **192** | **0** | **1** |

The total counts the 150 unit tests, 41 Playwright tests, and one successful combined build. Playwright's skipped test is the full authenticated journey. The authenticated-route responsive test returned early because no E2E credentials were configured; authenticated route assertions therefore were not executed.

## Build and static validation

- `npm.cmd run build` — **PASS**. Backend TypeScript build and frontend TypeScript/Vite production build completed.
- Vite emitted a large-chunk warning: the main JavaScript chunk is **893.86 kB** (uncompressed), with a separate analytics chunk of **485.53 kB**. Build success does not resolve the Phase E performance target.
- The build includes TypeScript compilation. A separate `npm run typecheck` command was not run in this report.
- `npm run smoke:prod` — **NOT RUN** against a local backend during this report. The API runtime smoke suite is not represented by the frontend preview test.

## Unit tests

- `npm.cmd run test` — **PASS**: 22 backend test files / 116 tests and 15 frontend test files / 34 tests.
- The backend suite includes mocked coverage for auth/authorization, PDF extraction and validation, processing through completed state, embeddings, RAG, comparisons, recommendations, and security middleware.
- The frontend suite includes UI and service tests for landing, login validation, protected routes, documents, chat citations, finder/comparison, gallery behavior, and related UI.
- Test logs include synthetic credential-shaped error fixtures. Their values are intentionally not reproduced here.

## Runtime and end-to-end

- The local production frontend preview returned HTTP 200. Responsive Playwright checks were run against that preview at viewport widths 320, 375, 425, 768, 1024, 1280, 1440, and 1920 px.
- Playwright result: **41 passed, 1 skipped**. The public route/layout checks passed with no console or page errors; `/status` uses a local mocked health response.
- The full authenticated user-journey test was skipped because `E2E_EMAIL` and `E2E_PASSWORD` were not provided. The authenticated workspace-route check returned early for the same reason.
- The earlier Phase D live runtime audit was **BLOCKED / NOT VERIFIED**: the configured Supabase endpoint was not reachable through the local setup (the expected local service ports were closed). No claim is made that the real Supabase auth, database, storage, or Gemini integration passed.
- Consequently, these live flows remain **NOT VERIFIED**: registration/confirmation/login/logout/reset-password, protected redirects against real identity, profile save, real uploads (valid/fake/duplicate/oversized), live processing completion, preview/download/edit/reprocess/delete, citation navigation to a PDF page, unsupported-price and unindexed-model refusals, Creta/Alcazar and variant comparisons, i20/Aura Finder with unknown budget, save/export comparison, garage persistence, analytics versus database, Test Lab execution, admin behavior for a non-admin, and per-page live console/network review.
- Data-dependent flows are also **BLOCKED** until a suitable demo account has brochures uploaded and processed.

## Responsive screenshots

Existing screenshots are present under [`docs/screenshots/`](screenshots/). The Phase C screenshots include landing, login, and status pages at multiple sizes. Status screenshots were captured with a local test health fixture, so they are not evidence of live API health. Authenticated screenshots are unavailable because no E2E account credentials were provided.

## Lighthouse

**NOT RUN.** No Lighthouse results are available for `/`, `/login`, or an authenticated app page. Performance, Accessibility, Best Practices, and SEO scores are therefore **not measured**, not zero and not assumed to meet targets. The Lighthouse CLI/browser audit was unavailable during the prior Phase E attempt.

## Security results

| Check | Result | Evidence / limitation |
| --- | --- | --- |
| `npm run secret:scan` | **PASS** | Tracked-file scan completed without a confirmed secret finding. |
| Git history environment-file scan | **PASS with fixture note** | Only `.env.example` paths were found; no historical non-example env file was found. All 20 key-pattern matches in the identified backend test fixture were placeholder-marked; values are withheld. |
| Frontend/Vite secret scope | **PASS** | No secret-bearing Vite variable names or JWT-shaped Vite values were found. Frontend variables are API URL, Supabase URL, and public anon key. |
| Service-role key scope | **PASS by source review** | Service-role client use is in backend configuration; no frontend source reference was found. |
| `npm audit` | **FINDINGS** | 4 vulnerabilities reported: 2 critical, 1 high, 1 moderate. Vitest/tinypool-related findings are dev-only; Zod v3 is present in production and development. |
| `npm audit --omit=dev` | **FINDING** | 1 high-severity Zod advisory remained in the production dependency tree. Zod v3 was retained; `npm audit fix --force` was not run. |
| Unexpected-error log redaction | **PASS — fixed** | Generic errors now log only a request ID, coarse error type, and constant message; handled application errors log safe metadata and a constant message. The regression test captures both logger calls and checks that synthetic credentials and stack paths are absent. |
| Live two-account RLS/API check | **NOT RUN** | Requires two supplied throwaway accounts and configured live Supabase variables. |

### Security finding and remediation

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | 🟡 MEDIUM | `backend/src/middleware/error-handler.ts` | 40-57 | **Fixed:** the handler previously logged raw error objects. It now emits only safe structured metadata and constant log messages; the regression test verifies raw message, credential, and stack markers are not logged. | 8/10 |

Focused verification passed: all 11 security tests, backend typecheck, and backend lint. The raw-error logging finding is closed for the shared error handler. Zod's production advisory remains outstanding.

## Not verified or blocked

- Live Supabase Auth, SMTP delivery, RLS/storage isolation, and database-backed runtime behavior.
- Any end-to-end action requiring user-owned brochure data; reviewers need a demo account with brochures uploaded and processed.
- Full authenticated browser journey and authenticated responsive routes (credentials absent).
- `smoke:prod` against a locally started backend in production configuration.
- Lighthouse scores and the Phase E performance targets.
- Production Zod advisory remediation.
- Deployment behavior on Render/Vercel and all dashboard configuration.
- Photo licensing/source attribution; these remain owner actions in [`docs/credits.md`](credits.md).

## Run artifacts and context

- Current unit/build command results are from this report's local run.
- Responsive results are from the built frontend served by the local Vite preview; no live provider integration was exercised.
- No commit, push, deployment, or dashboard change was made for this report.
