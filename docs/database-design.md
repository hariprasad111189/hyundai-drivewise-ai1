# Database design (Module 3)

PostgreSQL schema for Supabase: catalog vehicles, owner-scoped brochure documents, pgvector chunks, chat history, and user garage/preferences — with RLS on every table.

## Embedding dimension decision

Verified against Google’s official Gemini embeddings documentation
([Embeddings — Gemini API](https://ai.google.dev/gemini-api/docs/embeddings)):

| Model | Default output dims | Configurable dims |
| --- | --- | --- |
| `gemini-embedding-001` / `gemini-embedding-2` | **3072** | Recommended truncations via `output_dimensionality`: **768**, 1536, 3072 |
| `text-embedding-004` (project default in `.env.example`) | **768** (native) | Can reduce further with `outputDimensionality` (Vertex / older text-embedding APIs) |

**Choice for DriveWise:** store embeddings as `vector(768)` and default `EMBEDDING_DIMENSIONS=768`.

Reasons:

1. 768 is the native size of `text-embedding-004` and a Google-recommended truncation for the newer Gemini embedding models.
2. pgvector **HNSW** indexes have a practical dimension limit (~2000). A 3072-dim column cannot use HNSW; 768 fits comfortably with `vector_cosine_ops`.
3. Dimension is env-configurable (`EMBEDDING_DIMENSIONS`) for future model swaps, but the SQL column is fixed at 768 — changing it requires a migration.

## Tables

| Table | Purpose |
| --- | --- |
| `profiles` | 1:1 with `auth.users`; email, name, role (`user` \| `admin`) |
| `vehicles` | Public catalog (brand, model, slug, body_style only — no specs/prices) |
| `vehicle_variants` | Optional variant rows linked to a vehicle / source document |
| `documents` | Owner-scoped brochure metadata + processing status |
| `document_processing_jobs` | Per-document job attempts and metrics |
| `document_pages` | Extracted page text |
| `document_chunks` | Chunk text, `tsvector`, and `embedding vector(768)` |
| `conversations` / `messages` / `message_sources` | Chat threads and citation excerpts |
| `saved_vehicles` | User garage favorites |
| `saved_comparisons` | Saved comparison payloads (`jsonb`) |
| `recommendations` | Recommendation payloads (`jsonb`) |
| `customer_preferences` | Per-user preference payload (`jsonb`) |
| `audit_logs` | Server-written audit trail |

## Relationships (summary)

```
auth.users 1──1 profiles
profiles 1──* documents 1──* document_pages
                 │       1──* document_chunks
                 └──* document_processing_jobs
profiles 1──* conversations 1──* messages 1──* message_sources
vehicles 1──* vehicle_variants
vehicles 1──* saved_vehicles *──1 profiles
```

Foreign keys use `ON DELETE CASCADE` for owner/document children; catalog FKs from documents use `SET NULL`.

## Indexes

- **HNSW** on `document_chunks.embedding` (`vector_cosine_ops`)
- **GIN** on `document_chunks.content_tsv`
- Btree on owner/document/user/conversation FKs and `documents.status`

## RPC functions (service role only)

| Function | Role |
| --- | --- |
| `match_chunks(...)` | Cosine similarity search scoped to `filter_owner` |
| `hybrid_search_chunks(...)` | Reciprocal rank fusion of vector + full-text |
| `handle_new_user()` | Trigger: create `profiles` row on `auth.users` insert |
| `is_admin()` | RLS helper |
| `extension_enabled(text)` | Used by `npm run db:verify` |

`match_chunks` / `hybrid_search_chunks` / `extension_enabled` are **revoked from `anon` and `authenticated`**; only `service_role` may execute them.

## RLS summary

- RLS enabled on **every** public app table.
- Users **select/update own profile** but cannot change their own `role`.
- Users **CRUD only their own** documents, pages, chunks, jobs (via document ownership), conversations, messages, message_sources, saved_*, recommendations, and preferences.
- `vehicles` / `vehicle_variants`: **SELECT** for any authenticated user.
- Admins (`is_admin()`): read all **profiles**, **documents**, **jobs**, and **audit_logs**.
- `audit_logs`: **no** insert/update/delete policies for clients — writes only via service role (RLS bypass).
- Storage bucket `brochures` is **private** (PDF only, 50 MB); object paths must be `<user_id>/...`.

## Seed data

Exactly four catalog vehicles (slug + body_style only):

| Model | Slug | Body style |
| --- | --- | --- |
| Alcazar | `alcazar` | SUV |
| Creta | `creta` | SUV |
| i20 | `i20` | Hatchback |
| Aura | `aura` | Sedan |

## Manual setup steps

1. Create a Supabase project and copy URL + anon key + service role key into `backend/.env`.
2. Open **Supabase Dashboard → SQL Editor**.
3. Run migrations **001 → 006 in order**, **or** run `database/schema.sql` once on a fresh project:

   - `database/migrations/001_extensions.sql`
   - `database/migrations/002_core_tables.sql`
   - `database/migrations/003_functions.sql`
   - `database/migrations/004_rls.sql`
   - `database/migrations/005_storage.sql`
   - `database/migrations/006_seed.sql`

4. From the repo root, verify:

   ```bash
   npm run db:verify -w backend
   ```

5. Confirm `GET /api/ready` reports `checks.database: "ok"` when the backend is running with the same env.

## Migration files

| File | Contents |
| --- | --- |
| `001_extensions.sql` | `vector`, `pgcrypto` |
| `002_core_tables.sql` | Tables, FKs, indexes, `updated_at` trigger |
| `003_functions.sql` | Profile bootstrap, admin helper, search RPCs |
| `004_rls.sql` | RLS policies |
| `005_storage.sql` | Private `brochures` bucket + storage policies |
| `006_seed.sql` | Four Hyundai vehicles |
| `database/schema.sql` | Combined result of 001–006 |
