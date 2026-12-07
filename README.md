# Hyundai DriveWise AI

Independent full-stack RAG automotive assistant for a technical assessment project.

> **Disclaimer:** Independent technical assessment project. Not affiliated with or endorsed by Hyundai Motor India.

> **Photography notice:** Image sources and reuse permissions are not yet verified. See [docs/credits.md](docs/credits.md); do not publish or redistribute the vehicle photographs until the owner completes the missing attribution and permission details.

## Overview

Module 1 establishes a runnable npm-workspaces monorepo where the React frontend talks to a real Express health API. Auth, database, uploads, and AI are intentionally not implemented yet.

## Stack

| Layer | Technology |
| --- | --- |
| Monorepo | npm workspaces + concurrently |
| Frontend | React, Vite, TypeScript, Tailwind CSS v4, shadcn/ui, TanStack Query, React Router |
| Backend | Node.js, Express, TypeScript (ESM), Zod, Pino, Helmet, CORS, rate limiting |
| Quality | ESLint (flat), Prettier, Vitest, Supertest |

## Quick start

```bash
# From hyundai-drivewise-ai/
npm install

# Backend env (required)
cp backend/.env.example backend/.env

# Optional frontend env
cp frontend/.env.example frontend/.env

# Run frontend (:5173) + backend (:4000)
npm run dev
```

- Frontend: http://localhost:5173
- Backend health: http://localhost:4000/api/health
- Backend ready: http://localhost:4000/api/ready
- Status UI: http://localhost:5173/status

## Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start frontend and backend together |
| `npm run dev:frontend` | Start Vite only |
| `npm run dev:backend` | Start API with `tsx watch` |
| `npm run build` | Build backend then frontend |
| `npm run lint` | ESLint both workspaces |
| `npm run typecheck` | TypeScript `--noEmit` both workspaces |
| `npm test` | Vitest both workspaces |
| `npm run format` | Prettier write across the repo |

## Project layout

```
hyundai-drivewise-ai/
  frontend/     React + Vite app
  backend/      Express API
  database/     migrations + seed (placeholders)
  docs/         architecture notes
  scripts/      utility scripts (placeholders)
```

## Documentation

See [docs/architecture.md](docs/architecture.md) for planned vs implemented architecture.
