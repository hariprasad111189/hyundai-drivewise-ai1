# Architecture

Status key: **implemented** (Module 1) · **planned** (later modules)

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
   Supabase (Postgres + pgvector + Auth + Storage)  [planned]
```

## Implemented now

- npm workspaces monorepo (`frontend`, `backend`)
- Express app factory (`app.ts`) + server entry (`server.ts`)
- Zod-validated environment loading with fail-fast errors
- Security/ops middleware: Helmet, CORS (FRONTEND_URL only), JSON body limit, rate limit, request IDs, Pino logging, centralized error + 404 handlers
- `GET /api/health` and `GET /api/ready` (ready checks report `not_configured` for database and Gemini)
- React + Vite frontend with Tailwind CSS v4 / shadcn-ready setup
- Landing page + live `/status` page that calls the real backend via TanStack Query
- Typed frontend API client (`services/api.ts`)
- ESLint, Prettier, Vitest smoke/API tests

## Planned

- Supabase schema, migrations, RLS, and repositories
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
