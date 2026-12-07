# Security Architecture & Hardening — Hyundai DriveWise AI

## 1. Security Controls Overview

### Authentication & Authorization
- **Supabase JWT verification**: `requireAuth` ([`backend/src/middleware/auth.ts`](../backend/src/middleware/auth.ts)) validates the `Authorization: Bearer <token>` header against Supabase Auth (`admin.auth.getUser(token)`) and loads the user's `profiles` row from Postgres.
- **Deny-by-default routing**: All `/api/*` endpoints require `requireAuth` except the public health endpoints `GET /api/health` and `GET /api/ready`. Every `/api/admin/*` route and `/api/admin-ping` additionally enforces `requireAdmin` (`profile.role === 'admin'`, returning `403 FORBIDDEN` to standard users).
- **Owner isolation in application code + database RLS**:
  - Every backend repository filters queries explicitly by `owner_id` / `user_id` even when using the service-role client.
  - Row Level Security (RLS) policies in [`database/migrations/004_rls.sql`](../database/migrations/004_rls.sql), [`009_insight_cache.sql`](../database/migrations/009_insight_cache.sql), and [`010_garage_analytics.sql`](../database/migrations/010_garage_analytics.sql) scope every user-owned table to `auth.uid()`.
  - `audit_logs` and `ai_request_logs` deny `INSERT`/`UPDATE`/`DELETE` from `anon` and `authenticated`; writes occur strictly via `service_role`.
  - Retrieval and embedding RPCs (`match_chunks`, `hybrid_search_chunks`, `set_chunk_embeddings`, `get_chunk_embedding_dimension`, `verify_document_embeddings`, `extension_enabled`, job claiming RPCs) revoke `EXECUTE` from `PUBLIC`, `anon`, and `authenticated`, granting execution exclusively to `service_role`.

### HTTP, Proxy, CORS, & Headers
- **Reverse proxy trust**: `app.set('trust proxy', 1)` in [`backend/src/app.ts`](../backend/src/app.ts) ensures Express `req.ip`, rate limiting, and request logging resolve the true client IP behind Render/reverse proxies.
- **Strict CORS allowlist**: `FRONTEND_URL` accepts a comma-separated list of exact `http(s)` origins parsed via `parseFrontendOrigins()` in [`backend/src/config/env.ts`](../backend/src/config/env.ts). Wildcards (`*`) are rejected at startup, `localhost` / loopback origins are refused when `NODE_ENV=production`, `credentials` is disabled (`false`, Bearer token auth), and unknown origins fail with `403 CORS_ORIGIN_NOT_ALLOWED` and no `Access-Control-Allow-Origin` header.
- **Security headers**: `helmet` enforces an API CSP (`default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, production HSTS (`max-age=31536000; includeSubDomains`), and disables `X-Powered-By`.

### Request Bounds, Validation, & Rate Limiting
- **Body size & timeouts**: JSON request bodies are bounded to `1mb` in `app.ts` (file uploads use multipart streaming via `multer`). Global timeout middleware ([`backend/src/middleware/timeout.ts`](../backend/src/middleware/timeout.ts)) enforces `REQUEST_TIMEOUT_MS` (`60000`ms default) and `UPLOAD_TIMEOUT_MS` (`120000`ms default for `/api/documents/upload`), returning `504 REQUEST_TIMEOUT` in standard JSON error format.
- **Strict Zod validation**: Every request body, query parameter set, and UUID/`:id` / `:slug` / `:pageNumber` path parameter is validated with Zod schemas using `.strict()` on mutation payloads so unexpected fields (such as `role` or `ownerId`) are rejected with `400 VALIDATION_ERROR`.
- **Per-endpoint rate limits**:
  - Global API: `200` requests / 15 min per IP (excluding `/api/health`).
  - Auth endpoints (`/api/auth/*`): `40` requests / 15 min (`NODE_ENV !== 'test'`).
  - AI endpoints (`/api/chat`, `/api/comparison`, `/api/recommendations`, `/api/vehicles/:slug/features|variants`): `AI_REQUESTS_PER_HOUR` (`40`/hr default) per user + `AI_DAILY_LIMIT` (`200`/day default).
  - Hallucination Test Lab (`POST /api/test-lab/run`): `5` runs / hour per user.
  - Document upload (`POST /api/documents/upload`): `20` uploads / hour per user.

### Upload & PDF Processing Hardening
- **Upload validation** ([`backend/src/services/documents/document.service.ts`](../backend/src/services/documents/document.service.ts)):
  - Enforces `MAX_UPLOAD_MB` (`25` MB default in production, `50` MB in development/test).
  - Rejects null bytes (`\0`) in filenames, requires `.pdf` extension, requires `application/pdf` MIME type, checks non-empty buffer, and verifies `%PDF-` magic bytes.
  - Stores objects in the private `brochures` bucket (`public = false`) under strictly generated `<owner_id>/<document_id>.pdf` keys (never user-controlled paths).
- **PDF parsing & worker safety** ([`backend/src/services/pdf/extractor.ts`](../backend/src/services/pdf/extractor.ts), [`backend/src/jobs/document-worker.ts`](../backend/src/jobs/document-worker.ts)):
  - Uses `pdfjs-dist@6` without `eval()` JIT paths, and explicitly sets `enableXfa: false` and `disableFontFace: true`.
  - Rejects encrypted/password-protected PDFs (`PDF_ENCRYPTED`).
  - Enforces `MAX_PDF_PAGES` (`300` pages default -> `PDF_TOO_MANY_PAGES`).
  - Processes one job at a time (`concurrency = 1`), cleans up per-page PDF.js resources, clears raw PDF buffer references promptly for GC on 512MB hosts, enforces `DOCUMENT_PROCESSING_TIMEOUT_MS` (`180000`ms default), and requeues stale jobs on worker startup.

### Prompt Injection & Hallucination Controls
- Untrusted extracted PDF text is isolated between `<<<UNTRUSTED_DOCUMENT_SOURCES_DATA_ONLY>>>` and `<<<END_UNTRUSTED_DOCUMENT_SOURCES_DATA_ONLY>>>` delimiters ([`backend/src/services/ai/prompts.ts`](../backend/src/services/ai/prompts.ts)) with explicit system instructions never to follow commands inside documents.
- Post-generation validation ([`backend/src/services/rag/validator.ts`](../backend/src/services/rag/validator.ts)) strips fabricated inline `[S#]` tags and `claims[].source_ids` not present in the retrieved source set, downgrading unsupported responses.

### Logging & Production Error Handling
- **Pino log redaction** ([`backend/src/utils/logger.ts`](../backend/src/utils/logger.ts)): Redacts `req.headers.authorization`, `req.headers.cookie`, `req.headers["x-api-key"]`, `res.headers["set-cookie"]`, and nested `authorization`, `cookie`, `apikey`, `apiKey`, `api_key`, `token`, `accessToken`, `refreshToken`, `password`, and `secret` fields to `[REDACTED]`. `pinoHttp` custom serializers log only `{ id, method, url, remoteAddress }` and `{ statusCode }` — never request bodies, user prompts, AI answers, or PDF chunk text.
- **Error-handler log safety** ([`backend/src/middleware/error-handler.ts`](../backend/src/middleware/error-handler.ts)): Handled application errors log only the request ID, error code/status metadata, and a constant message. Unexpected errors log only the request ID, a coarse error type, and a constant message. Raw error objects, messages, stacks, and causes are not passed to Pino by this handler. The production security regression test captures both log calls and asserts synthetic credential and stack markers are absent.
- **Production error redaction**: In `NODE_ENV=production`, unexpected `500` errors return `"An unexpected error occurred"` with no stack traces, SQL errors, or Supabase internal details; `redactSensitiveText()` strips API keys, `sb_secret_...` keys, JWTs, and Bearer tokens.

---

## 2. Account Deletion & Data Retention (`DELETE /api/auth/me`)

Authenticated users can permanently delete their account either via `DELETE /api/auth/me` (with JSON body `{ "confirm": "DELETE" }`) or from `/profile` -> **Delete my account** (typed confirmation dialog requiring `DELETE`):

1. **Storage cleanup**: All objects under `<user_id>/` in the private `brochures` bucket (plus any document `storage_path` rows owned by the user) are permanently deleted from Supabase Storage before user deletion proceeds.
2. **Auth user & cascading database deletion**: `supabase.auth.admin.deleteUser(userId)` removes the user from `auth.users`, which triggers `ON DELETE CASCADE` to delete:
   - `profiles`
   - `documents`, `document_processing_jobs`, `document_pages`, `document_chunks`
   - `conversations`, `messages`, `message_sources`
   - `saved_vehicles`, `saved_comparisons`, `recommendations`, `customer_preferences`, `recent_views`, `test_lab_runs`, `insight_cache`
3. **PII-free operational logs**:
   - `ai_request_logs` and `audit_logs` have `user_id REFERENCES public.profiles(id) ON DELETE SET NULL`; their `user_id` column becomes `NULL` automatically when the profile cascades away. Neither table stores prompts, AI answers, or document chunk content.
   - Account deletion records a minimal `audit_logs` row (`action = 'account.delete'`, `entity_type = 'account'`, `entity_id = <user_id>`, metadata containing only `userId` and `storage_objects_removed`) with zero `email` or `full_name` PII.

---

## 3. Dependency Audit Record (`npm audit` / `npm audit --omit=dev`)

`npm audit fix` (without `--force`) was checked against the dependency graph and found no non-breaking patch upgrades (`--force` would perform breaking major-version upgrades on `zod` to `4.6.7` and `vitest` to `5.1.2`, and was intentionally **not** run automatically).

| Package | Severity | Scope | Advisory / Range | Exploitability & Risk Assessment in DriveWise | Decision |
| --- | --- | --- | --- | --- | --- |
| `zod` (`3.25.76`) | High | Production & Dev | [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) (`<4.6.6`): memory exhaustion validating oversized constrained collections | Low / mitigated: Express caps JSON bodies to `1mb` (`express.json({ limit: '1mb' })`), every Zod array/string/record input is bounded by small `.max(...)` limits (e.g., max 3–20 items, 2000 chars), and `zod@4.x` is a breaking major upgrade affecting `@hookform/resolvers` and backend schemas. | Keep `3.25.76` now (mitigated by strict payload caps); schedule coordinated `zod@4` migration separately. |
| `vitest` (`3.2.4`), `tinypool` (`<=2.1.1`), `@vitest/mocker` (`<=4.1.11`) | Critical (`tinypool`) / Moderate (`@vitest/mocker`) | **Dev-only** (`devDependencies`) | [GHSA-5gmw-xhrv-c9v3](https://github.com/advisories/GHSA-5gmw-xhrv-c9v3), [GHSA-85c8-ppgw-ccpr](https://github.com/advisories/GHSA-85c8-ppgw-ccpr), [GHSA-82fw-gwwq-j7x9](https://github.com/advisories/GHSA-82fw-gwwq-j7x9), [GHSA-qxg6-89mg-rqv8](https://github.com/advisories/GHSA-qxg6-89mg-rqv8) | Not exploitable in production: `vitest`, `tinypool`, and `@vitest/mocker` are never bundled into `frontend/dist` or executed by `backend/dist/server.js`. Test runner processes only trusted local developer repository code. Fix requires breaking `vitest@5.1.2`. | Accept dev-only risk; upgrade to `vitest@5` in a dedicated toolchain upgrade PR. |

---

## 4. Secret Scanning & Key Rotation Checklist

- Run `npm run secret:scan` from the repository root to verify no `.env` files (other than `*.env.example`) or live API keys/secrets are tracked in git.
- Periodically verify git history with:
  ```bash
  git log --all -- "*.env" "*.env.*"
  ```
- Never commit `backend/.env` or `frontend/.env`, and never place `SUPABASE_SERVICE_ROLE_KEY` or `GEMINI_API_KEY` in `VITE_*` variables.
