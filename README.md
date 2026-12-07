# 1. Hyundai DriveWise AI

Independent full-stack automotive assistant built as a technical assessment project.

## 2. Description

DriveWise AI lets a user organize vehicle brochures and ask questions grounded in those uploaded documents. Answers can include source citations; the application is not an official Hyundai product, specification source, or buying recommendation.

## 3. Verified feature set

The repository contains these implemented areas, with offline automated coverage for the relevant UI or backend modules:

| Area | Implemented behavior | Verification boundary |
| --- | --- | --- |
| Accounts | Supabase Auth sign-up, login, email verification, password recovery, profile, protected routes, and admin route guard | Unit/UI tests cover form validation and route authorization. Real Supabase email delivery and account flows are not verified. |
| Brochure library | Upload UI, private per-user storage, PDF validation, processing jobs, extraction, chunking, embeddings, and processing state | Backend tests exercise PDF handling and the worker lifecycle through completion. Live Storage and database behavior are not verified. |
| Vehicle information | Vehicle catalogue and detail pages, including brochure-backed features and variants | Component and service tests cover parts of these flows; live data availability is not verified. |
| Chat and comparison | Retrieval-grounded chat, source/citation presentation, vehicle and variant comparison | Unit tests cover RAG, comparison services, and citation rendering. A live Gemini/Supabase journey is not verified. |
| Finder and garage | Preference-based recommendations and saved-vehicle/comparison views | Offline recommendation and garage tests pass; live user data is not verified. |
| Operations | Analytics, history, Test Lab, admin views, status page, and account controls | Backend/UI tests cover portions of these areas. Production access and database values are not verified. |
| Vehicle photography | Responsive vehicle galleries and landing-page imagery | Screenshots and responsive browser checks exist. Source permissions remain unverified; see [image credits](docs/credits.md). |

These are implementation and offline-test claims, not a claim that every feature has passed a live end-to-end audit.

## 4. Technology stack

| Layer | Technologies |
| --- | --- |
| Workspace | Node.js, npm workspaces, TypeScript |
| Frontend | React, Vite, React Router, TanStack Query, Tailwind CSS, shadcn/ui |
| Backend | Node.js, Express, Zod, Pino, Helmet |
| Data and identity | Supabase Auth, PostgreSQL, pgvector, Row Level Security, private Supabase Storage |
| AI and documents | Google Gemini API, `@google/genai`, PDF.js |
| Quality | Vitest, Playwright, ESLint, TypeScript |

## 5. Architecture overview

```mermaid
flowchart LR
  Browser["React SPA"] -->|"HTTPS / JSON + Supabase access token"| API["Express API on Render"]
  Browser -->|"Auth with public anon key"| Auth["Supabase Auth"]
  API --> DB["Supabase Postgres + pgvector"]
  API --> Storage["Private Supabase Storage"]
  API --> Gemini["Gemini API"]
  API --> Worker["Document processing worker"]
  Worker --> Storage
  Worker --> DB
  Worker --> Gemini
```

The frontend uses only public Supabase configuration. The service-role key and Gemini API key belong only in the backend environment.

## 6. RAG flow

```mermaid
flowchart LR
  Question["User question"] --> Embed["Create query embedding"]
  Embed --> Search["Hybrid/vector retrieval in Supabase"]
  Search --> Sources["Retrieved brochure chunks and page metadata"]
  Sources --> Generate["Gemini generates a grounded answer"]
  Question --> Generate
  Generate --> Validate["Validate claims and citation IDs"]
  Validate --> Response["Answer with source citations"]
  Response --> Save["Persist conversation and source links"]
```

Retrieval is grounded in documents available to the signed-in user. Missing brochure evidence is not a substitute for verified public specifications.

## 7. PDF processing flow

```mermaid
flowchart LR
  Upload["PDF upload"] --> Validate["Check type, signature, size, and page limit"]
  Validate --> Private["Store under the owner's private Storage prefix"]
  Private --> Queue["Create processing job"]
  Queue --> Extract["Extract and clean PDF pages"]
  Extract --> Chunk["Chunk text with page references"]
  Chunk --> Embed["Generate and validate embeddings"]
  Embed --> Index["Store pages, chunks, and vectors"]
  Index --> Complete["Mark document completed"]
```

Invalid, oversized, encrypted, or over-limit PDFs are rejected or marked with a processing error rather than treated as indexed.

## 8. Repository structure

```text
backend/
  src/config/       Environment and Supabase setup
  src/jobs/         Document worker
  src/middleware/   Auth, validation, limits, and errors
  src/repositories/ Data access
  src/routes/       HTTP endpoints
  src/services/     AI, PDF, documents, and domain logic
  tests/            Backend unit and integration tests
database/
  migrations/       Ordered schema, RLS, storage, and seed SQL
  schema.sql        Consolidated schema
docs/
  screenshots/     Captured local UI screenshots
  *.md              Architecture, security, testing, and deployment notes
frontend/
  e2e/              Playwright browser checks
  public/images/    Processed vehicle photography
  src/components/   Shared UI
  src/features/     Feature-level UI and logic
  src/pages/        Routed pages
scripts/            Repository utilities and smoke checks
```

## 9. Prerequisites

- Node.js 20 or newer and npm.
- A Supabase project for real authentication, database, and storage use.
- A Gemini API key for live chat, extraction, or embedding operations.
- Chromium/Playwright dependencies for browser tests.
- Render and Vercel projects only when preparing hosted deployments.

## 10. Local installation

Run these commands from the repository root in PowerShell:

```powershell
npm ci
if (-not (Test-Path backend\.env)) { Copy-Item backend\.env.example backend\.env }
if (-not (Test-Path frontend\.env)) { Copy-Item frontend\.env.example frontend\.env }
```

Set local values in the copied files using your own Supabase and Gemini configuration. Do not commit either `.env` file. Start both applications with:

```powershell
npm run dev
```

The Vite frontend defaults to port `5173`; the API defaults to port `4000`.

## 11. Environment configuration

Variable names only are listed here; see the example env files for the template format. Never put backend secrets in a `VITE_` variable.

| Scope | Variable names |
| --- | --- |
| Backend core | `NODE_ENV`, `PORT`, `FRONTEND_URL` |
| Supabase backend | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` |
| Gemini | `GEMINI_API_KEY`, `GEMINI_CHAT_MODEL`, `GEMINI_EMBEDDING_MODEL` |
| PDF and embeddings | `EMBEDDING_DIMENSIONS`, `EMBEDDING_BATCH_SIZE`, `EMBEDDING_MAX_RETRIES`, `EMBEDDING_REQUESTS_PER_MINUTE`, `MAX_PDF_PAGES`, `MAX_UPLOAD_MB` |
| Retrieval and AI limits | `CHUNK_SIZE`, `CHUNK_OVERLAP`, `RETRIEVAL_TOP_K`, `SIMILARITY_THRESHOLD`, `RAG_TOP_K`, `RAG_PER_MODEL_TOP_K`, `RAG_MIN_SIMILARITY`, `RAG_MAX_CONTEXT_CHARS`, `CHAT_HISTORY_TURNS`, `AI_REQUESTS_PER_HOUR`, `AI_DAILY_LIMIT`, `GENERATION_TIMEOUT_MS` |
| Request timeouts | `REQUEST_TIMEOUT_MS`, `UPLOAD_TIMEOUT_MS`, `DOCUMENT_PROCESSING_TIMEOUT_MS` |
| Frontend public config | `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_MAX_UPLOAD_MB` |
| Optional test configuration | `API_BASE_URL`, `FRONTEND_ORIGIN`, `E2E_RUN_FULL`, `E2E_BASE_URL`, `E2E_EMAIL`, `E2E_PASSWORD`, `SEC_USER_A_EMAIL`, `SEC_USER_A_PASSWORD`, `SEC_USER_B_EMAIL`, `SEC_USER_B_PASSWORD` |

In production, `FRONTEND_URL` must be a comma-separated list of exact HTTP(S) origins. The backend rejects wildcards, paths, and localhost/loopback origins in production.

## 12. Database setup

1. Create a Supabase project and keep its URL and public anon key available for configuration.
2. Apply `database/migrations/001_extensions.sql` through `010_garage_analytics.sql` in numeric order, or use the consolidated [`database/schema.sql`](database/schema.sql) as appropriate for a fresh database.
3. Confirm the migrations create the expected RLS policies, pgvector functions, and private `brochures` bucket.
4. The seed migration includes the initial vehicle catalog. User-specific brochure evidence remains separate from that catalog.

Do not run both the full migration sequence and consolidated schema blindly against an already-migrated project.

## 13. Development, test, and build commands

Run from the repository root:

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run frontend and backend together |
| `npm run dev:frontend` | Run Vite only |
| `npm run dev:backend` | Run the API in watch mode |
| `npm run typecheck` | Typecheck both workspaces |
| `npm run lint` | Lint both workspaces |
| `npm run test` | Run backend and frontend Vitest suites |
| `npm run test:responsive -w frontend` | Run Playwright browser checks |
| `npm run build` | Build backend and frontend |
| `npm run smoke:prod` | Smoke-test a running local or specified API |
| `npm run secret:scan` | Scan tracked files for secrets |
| `npm run images:optimize` | Rebuild processed image variants |

`smoke:prod` targets the API and requires that API to be running separately.

## 14. Render backend deployment

The root [`render.yaml`](render.yaml) defines the Node web service. Render uses the repository root when `rootDir` is omitted, which keeps the npm workspace lockfile and backend package available to its commands.

| Setting | Configured value |
| --- | --- |
| Build command | `npm ci && npm run build -w backend` |
| Start command | `node backend/dist/server.js` |
| Health check | `/api/health` |
| Port binding | The server listens on `0.0.0.0` using `PORT` |
| Shutdown | SIGINT/SIGTERM handlers stop the worker and close the HTTP server |

Configure the backend environment variable names listed in section 11 through Render's private settings. Keep Supabase service-role and Gemini credentials out of Vercel and the browser. Set `FRONTEND_URL` to the final exact Vercel origin after that origin is known; do not use a wildcard.

## 15. Vercel frontend deployment

The existing [`frontend/vercel.json`](frontend/vercel.json) configures the Vite framework, `npm run build`, `dist` output, an SPA fallback rewrite, immutable asset caching, and basic security headers.

The Vercel project should target the `frontend` workspace. The config does not currently declare a custom install command; verify the detected npm workspace install in the Vercel build logs before relying on deployment. Vercel's npm-workspace install pattern is `npm install --workspace=frontend` from the repository workspace root. Configure only public frontend values there, including `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY`; `VITE_MAX_UPLOAD_MB` is optional. Never add backend secrets to Vercel.

## 16. Supabase Auth and email setup

In Supabase Authentication settings, review email confirmation and password recovery behavior, then set the Site URL to the final frontend origin and add only the required exact redirect patterns. The app constructs redirects from `window.location.origin`: sign-up confirmation targets `/login`, and password recovery targets `/reset-password`. Allow only the chosen frontend host and these expected paths; do not accept an arbitrary return URL.

For production delivery, configure custom SMTP in Supabase Auth with the host, port, username, password, sender address, and sender name supplied by your SMTP provider. At the provider, verify the sending domain and publish its required SPF/DKIM records; configure DMARC according to the domain's policy. Review the confirmation and recovery templates and preserve their Supabase confirmation URL placeholders.

The built-in Supabase email sender has low rate limits and is **not suitable for production**. Email confirmation state and actual message delivery have not been verified against a live Supabase project; see [docs/FINAL_TEST_REPORT.md](docs/FINAL_TEST_REPORT.md).

## 17. Security notes

- API routes are authenticated by default; health/readiness endpoints are public and admin routes apply a role check.
- JSON bodies are limited to 1 MB, requests are validated, and API/auth/AI/upload operations have rate limits.
- Supabase RLS and owner-scoped queries protect user documents and records.
- `SUPABASE_SERVICE_ROLE_KEY` and `GEMINI_API_KEY` are backend-only; frontend Supabase uses the public anon key.
- The generic backend error handler avoids logging raw error objects, messages, stacks, or causes; its regression test checks that captured log arguments contain no synthetic credential or stack markers. See [the final test report](docs/FINAL_TEST_REPORT.md) for other remaining security findings.

## 18. Known limitations and demo data

- Render free-tier services can sleep after inactivity and have cold-start delays.
- Email confirmation depends on Supabase project settings; the live confirmation and reset-password delivery flows are not verified.
- Brochures and their extracted content are private to the uploading user. Reviewers need a demo account with brochures uploaded and processed to see populated RAG answers, citations, and comparisons.
- The live runtime audit against the configured Supabase project is incomplete; current app behavior with a real database is not claimed as verified here.
- Lighthouse scores were not measured.
- Vehicle photo source permissions remain unknown, and an interior image remains unassigned. See [docs/credits.md](docs/credits.md) before publishing or redistributing those assets.

## 19. Screenshots

These are existing captured screenshots under `docs/screenshots/`. Status-page screenshots use a local test health response, not a live API result.

| Page and viewport | Screenshot |
| --- | --- |
| Landing, 1440 px | ![Landing page at 1440 px](docs/screenshots/phase-c-landing-1440.png) |
| Landing, 375 px | ![Landing page at 375 px](docs/screenshots/phase-c-landing-375.png) |
| Login, 1280 px | ![Login page at 1280 px](docs/screenshots/phase-c-login-1280.png) |
| Login, 375 px | ![Login page at 375 px](docs/screenshots/phase-c-login-375.png) |
| Status, 1280 px | ![Status page at 1280 px](docs/screenshots/phase-c-status-1280.png) |
| Status, 375 px | ![Status page at 375 px](docs/screenshots/phase-c-status-375.png) |

## 20. Credits and asset attribution

Vehicle photographs are user-supplied assets whose original sources and reuse permissions have not been verified. No license or attribution is inferred. The two identified readable number plates were blurred before optimized outputs were generated; the interior photo is not assigned or displayed pending owner confirmation. See the [credits register](docs/credits.md) and complete its owner-needed fields before public redistribution.

## 21. Independent-project disclaimer

Hyundai DriveWise AI is an independent technical assessment project. It is not affiliated with, endorsed by, or an official product of Hyundai Motor India or Hyundai Motor Company. Vehicle information and recommendations are based on user-uploaded brochures and are not official specifications or buying advice.
# hyundai-drivewise-ai1
