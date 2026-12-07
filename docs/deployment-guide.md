# Deployment Guide — Hyundai DriveWise AI

DriveWise AI is designed to deploy on free/hobby tiers using **Supabase** (Postgres + pgvector + Auth + private Storage), **Render** (Node/Express API + document processing worker), and **Vercel** (Vite/React SPA).

---

## 1. Supabase Setup

1. Create a Supabase project and note:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY` (public anon/publishable key)
   - `SUPABASE_SERVICE_ROLE_KEY` (**server-only secret** — never place in Vercel/Vite)
2. Apply all SQL migrations in order (`database/migrations/001_extensions.sql` through `010_garage_analytics.sql`) or run [`database/schema.sql`](../database/schema.sql) in the Supabase SQL Editor.
3. Verify extensions (`vector`, `pgcrypto`), RLS policies, RPC permissions (`003_functions.sql`, `008_embeddings.sql`), and private `brochures` storage bucket (`005_storage.sql`, `public = false`, MIME `application/pdf`).
4. Under **Authentication -> URL Configuration**:
   - Set **Site URL** to `https://<your-vercel-domain>.vercel.app`.
   - Add `https://<your-vercel-domain>.vercel.app/**` (and optional preview URLs) to **Redirect URLs**.
5. Promote your initial admin user (optional, for `/admin`):
   ```sql
   UPDATE public.profiles
   SET role = 'admin'
   WHERE email = 'admin@example.com';
   ```

---

## 2. Backend Deployment on Render

The repository includes [`render.yaml`](../render.yaml) at the root for one-click Blueprint deployment, or you can create a **Web Service** manually with these exact settings:

| Setting | Value |
| --- | --- |
| **Root Directory** | `.` (repository root) |
| **Runtime** | `Node` |
| **Build Command** | `npm ci && npm run build -w backend` |
| **Start Command** | `node backend/dist/server.js` |
| **Health Check Path** | `/api/health` |

### Required Render Environment Variables
- `NODE_ENV=production`
- `NODE_VERSION=22`
- `PORT=10000` (Render sets `PORT`; server binds `0.0.0.0:$PORT`)
- `FRONTEND_URL=https://<your-vercel-domain>.vercel.app` (supports comma-separated exact `https://` origins; **no `*` wildcards** and **no `localhost`** in `production`)
- `SUPABASE_URL=https://<your-project>.supabase.co`
- `SUPABASE_ANON_KEY=<your-supabase-anon-key>`
- `SUPABASE_SERVICE_ROLE_KEY=<your-supabase-service-role-key>`
- `GEMINI_API_KEY=<your-gemini-api-key>`
- `GEMINI_CHAT_MODEL=gemini-2.5-flash`
- `GEMINI_EMBEDDING_MODEL=gemini-embedding-001`
- `EMBEDDING_DIMENSIONS=768`
- `MAX_UPLOAD_MB=25`
- `MAX_PDF_PAGES=300`
- `REQUEST_TIMEOUT_MS=60000`
- `UPLOAD_TIMEOUT_MS=120000`
- `DOCUMENT_PROCESSING_TIMEOUT_MS=180000`

> [!NOTE]
> Render free tier spins down after ~15 minutes of inactivity and may take 30–60s on the first request. The frontend client ([`frontend/src/services/api.ts`](../frontend/src/services/api.ts)) displays a friendly waking-up notice after >5s, extends the initial timeout to 90s, and retries once automatically. On 512MB instances, the document worker processes one PDF at a time (`concurrency = 1`), enforces `MAX_UPLOAD_MB=25` and `MAX_PDF_PAGES=300`, and releases page/buffer memory promptly.

---

## 3. Frontend Deployment on Vercel

The frontend includes [`frontend/vercel.json`](../frontend/vercel.json) with SPA fallback rewrites to `/index.html`, immutable `/assets/*` cache headers (`max-age=31536000, immutable`), and security headers.

| Setting | Value |
| --- | --- |
| **Root Directory** | `frontend` |
| **Framework Preset** | `Vite` |
| **Build Command** | `npm run build` |
| **Output Directory** | `dist` |

### Required Vercel Environment Variables
- `VITE_API_BASE_URL=https://<your-render-service>.onrender.com`
- `VITE_SUPABASE_URL=https://<your-project>.supabase.co`
- `VITE_SUPABASE_ANON_KEY=<your-supabase-anon-key>`

> [!CAUTION]
> Never add `SUPABASE_SERVICE_ROLE_KEY` or `GEMINI_API_KEY` to Vercel environment variables. Anything prefixed with `VITE_` is embedded into the public client bundle.

---

## 4. Post-Deployment Verification

Run these checks from your local machine against the live URLs:

```bash
# 1. Production HTTP smoke checks (health, ready, 401 auth gate, CORS allow/deny, headers)
API_BASE_URL=https://<your-render-service>.onrender.com \
FRONTEND_ORIGIN=https://<your-vercel-domain>.vercel.app \
npm run smoke:prod

# 2. Live RLS, Storage, and IDOR/Admin verification (with two dedicated test accounts)
SEC_USER_A_EMAIL=usera@example.com SEC_USER_A_PASSWORD=... \
SEC_USER_B_EMAIL=userb@example.com SEC_USER_B_PASSWORD=... \
API_BASE_URL=https://<your-render-service>.onrender.com \
npm run security:live -w backend

# 3. Full live browser journey E2E
E2E_RUN_FULL=1 \
E2E_BASE_URL=https://<your-vercel-domain>.vercel.app \
E2E_EMAIL=usera@example.com E2E_PASSWORD=... \
npm run test:responsive -w frontend
```
