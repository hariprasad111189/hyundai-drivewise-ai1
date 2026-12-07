# Testing & Verification Guide — Hyundai DriveWise AI

## 1. Static Checks & Builds
Run from the repository root (`c:\dev\hyundai-drivewise-ai`):
- **Typecheck**: `npm run typecheck` (runs `tsc` across `backend` and `frontend`)
- **Lint**: `npm run lint` (runs ESLint across `backend` and `frontend`)
- **Build**: `npm run build` (compiles `backend/dist` and bundles `frontend/dist`)

---

## 2. Automated Unit, Integration, & Security Tests
- **All mocked/offline tests**: `npm run test`
  - **Backend (`npm run test -w backend`)**:
    - Includes [`backend/tests/security/security.test.ts`](../backend/tests/security/security.test.ts): programmatic route authorization matrix over every Express route, admin `403` enforcement, JWT rejection checks, upload attack vectors, `MAX_PDF_PAGES` enforcement, strict Zod schema / UUID `400` checks, auth/chat/upload/test-lab `429` rate limits, multi-origin CORS + Helmet headers, prompt-injection delimitation + validator citation stripping, production error redaction, Pino log redaction, and `DELETE /api/auth/me` verification.
    - Module unit & integration suites covering env validation, auth, PDF processing, embeddings, RAG pipeline, vehicles/comparison, recommendations, garage, analytics, test lab, and admin.
  - **Frontend (`npm run test -w frontend`)**:
    - Includes [`frontend/src/services/api.test.ts`](../frontend/src/services/api.test.ts) covering free-tier cold-start >5s toast notice, 90s first-request timeout, and single automatic retry, plus page/component suites.

---

## 3. Repository Secret Scan
```bash
npm run secret:scan
```
Scans all tracked files (`git ls-files`) for committed `.env` files (anything other than `*.env.example`), Google API keys, Supabase secret keys, long JWT literals, private key blocks, and hardcoded secret assignments. Also run manually:
```bash
git log --all -- "*.env" "*.env.*"
```

---

## 4. Production Smoke Verification
Start the compiled backend locally (or point `API_BASE_URL` at Render) and run:
```bash
API_BASE_URL=http://localhost:4000 FRONTEND_ORIGIN=http://localhost:5173 npm run smoke:prod
```
Checks `/api/health`, `/api/ready`, unauthenticated `401` on `/api/auth/me`, unknown route `404` without stack trace leaks, `x-powered-by` omission, `nosniff` + CSP headers, and CORS preflight allow vs `https://evil.example` rejection (`403`).

---

## 5. Live Security & E2E Suites (Credential-Gated)

### Live Supabase RLS, Storage, & API Isolation (`security:live`)
Requires two test accounts in Supabase Auth (`SEC_USER_A_*` non-admin and `SEC_USER_B_*`), plus Supabase credentials in `backend/.env` or environment variables:
```bash
SEC_USER_A_EMAIL=... SEC_USER_A_PASSWORD=... \
SEC_USER_B_EMAIL=... SEC_USER_B_PASSWORD=... \
API_BASE_URL=http://localhost:4000 \
npm run security:live -w backend
```
If credentials are unset, the script prints skip instructions and exits cleanly (`0`).

### Playwright Responsive & Live Journey E2E
- **Responsive layout checks**: `npm run test:responsive -w frontend`
- **Full authenticated journey ([`frontend/e2e/journey.spec.ts`](../frontend/e2e/journey.spec.ts))**: Skips automatically unless `E2E_RUN_FULL=1`, `E2E_EMAIL`, and `E2E_PASSWORD` are set:
  ```bash
  E2E_RUN_FULL=1 E2E_BASE_URL=http://localhost:5173 E2E_EMAIL=... E2E_PASSWORD=... npm run test:responsive -w frontend
  ```
