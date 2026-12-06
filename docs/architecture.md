# Architecture

Status key: **implemented** (Modules 1–3 + Auth) · **planned** (later modules)

## High-level

```
Browser (React + Supabase Auth anon key)
   │  HTTPS / JSON + Bearer JWT
   ▼
Express API
   ├── Auth middleware          [implemented]
   ├── Document upload + PDF    [planned]
   ├── Embeddings (Gemini)      [planned]
   ├── RAG retrieval            [planned]
   ├── Recommendations          [planned]
   └── Health / Ready           [implemented]
          │
          ▼
   Supabase (Postgres + pgvector + Auth + Storage)  [schema + auth implemented]
```

## Authentication decision (Module 2)

**Registration, login, and password reset are performed only through Supabase Auth on the frontend** using the anon/publishable key (`VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`).

The Express API does **not** duplicate password signup/signin/reset endpoints. Backend responsibilities:

- Validate `Authorization: Bearer <access_token>` with the service-role client (`auth.getUser`)
- Load `profiles` (including `role`) from Postgres — never trust client-supplied roles
- Expose `GET/PATCH /api/auth/me`, `POST /api/auth/logout` (audit only; client clears the session)
- Enforce `requireAuth` / `requireAdmin` on protected routes

`handle_new_user` (DB trigger) creates the `profiles` row when Supabase Auth inserts into `auth.users`.

## Implemented now

- npm workspaces monorepo (`frontend`, `backend`)
- Express app factory + Zod env validation (Supabase keys required when `NODE_ENV != test`)
- Security middleware: Helmet, CORS, rate limits (stricter on `/api/auth/*`), request IDs, Pino, error handlers
- Health/ready endpoints; database ready-check queries `vehicles` when configured
- SQL migrations, RLS, pgvector, seed vehicles, `db:verify`
- Auth middleware, profile routes, audit logs, protected/admin ping proof routes
- Frontend AuthProvider, ProtectedRoute/AdminRoute, login/register/forgot/reset/verify/profile
- App shell with sidebar after login (`/dashboard`)
- Landing Login / Get Started CTAs

## Planned

- PDF ingestion, chunking, embeddings, and vector search
- Gemini chat / RAG orchestration
- Vehicle comparison, garage, analytics, and recommendation features
- Background jobs for document processing

## Environment boundaries

| Concern | Location |
| --- | --- |
| Server secrets / config | `backend/.env` (`SUPABASE_SERVICE_ROLE_KEY` server-only) |
| Public Vite config | `frontend/.env` (`VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) |
| Shared template | root `.env.example` |
