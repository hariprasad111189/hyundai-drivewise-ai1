# Architecture

Status key: **implemented** (Modules 1–3) · **planned** (later modules)

## High-level (planned)

```
Browser (React)
   │  HTTPS / JSON
   ▼
Express API
   ├── Auth middleware          [planned]
   ├── Document upload + PDF    [planned]
   ├── Embeddings (Gemini)      [planned]
   ├── RAG retrieval            [planned]
   ├── Recommendations          [planned]
   └── Health / Ready           [implemented]
          │
          ▼
   Supabase (Postgres + pgvector + Auth + Storage)  [schema implemented]
```

## Implemented now

- npm workspaces monorepo (`frontend`, `backend`)
- Express app factory (`app.ts`) + server entry (`server.ts`)
- Zod-validated environment loading with fail-fast errors (Supabase keys required when `NODE_ENV != test`)
- Security/ops middleware: Helmet, CORS (FRONTEND_URL only), JSON body limit, rate limit, request IDs, Pino logging, centralized error + 404 handlers
- `GET /api/health` and `GET /api/ready` (database check runs a real `vehicles` query when Supabase is configured; Gemini stays `not_configured`)
- Supabase admin + user-scoped clients (`backend/src/config/supabase.ts`)
- Ordered SQL migrations + RLS + private `brochures` storage bucket + seed vehicles (see `docs/database-design.md`)
- `npm run db:verify -w backend` schema/storage verification script
- React + Vite frontend with Tailwind CSS v4 / shadcn-ready setup
- Landing page + live `/status` page that calls the real backend via TanStack Query
- Typed frontend API client (`services/api.ts`)
- ESLint, Prettier, Vitest smoke/API tests

## Planned

- Authentication and protected routes
- PDF ingestion, chunking, embeddings, and vector search
- Gemini chat / RAG orchestration
- Vehicle comparison, garage, analytics, and recommendation features
- Background jobs for document processing

## Environment boundaries

| Concern | Location |
| --- | --- |
| Server secrets / config | `backend/.env` (validated in `backend/src/config/env.ts`) |
| Public Vite config | `frontend/.env` (`VITE_API_BASE_URL` only for Module 1) |
| Shared template | root `.env.example` |
