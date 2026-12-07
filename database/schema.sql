-- =============================================================================
-- Hyundai DriveWise AI — combined schema
-- Generated from database/migrations/001-006. Prefer running migrations in order
-- in the Supabase SQL Editor, or execute this file once on a fresh project.
-- =============================================================================

-- >>> BEGIN database/migrations/001_extensions.sql <<<
-- 001_extensions.sql
-- Enable PostgreSQL extensions required by DriveWise (pgvector + crypto helpers).

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- >>> END database/migrations/001_extensions.sql <<<

-- >>> BEGIN database/migrations/002_core_tables.sql <<<
-- 002_core_tables.sql
-- Core DriveWise tables, constraints, indexes, and updated_at trigger.

-- ---------------------------------------------------------------------------
-- Shared updated_at trigger function
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text,
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

DROP TRIGGER IF EXISTS profiles_set_updated_at ON public.profiles;
CREATE TRIGGER profiles_set_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- vehicles (catalog — no technical specs stored here)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brand text NOT NULL DEFAULT 'Hyundai',
  model text NOT NULL,
  slug text NOT NULL UNIQUE,
  body_style text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS vehicles_slug_idx ON public.vehicles (slug);

-- ---------------------------------------------------------------------------
-- vehicle_variants
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vehicle_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES public.vehicles (id) ON DELETE CASCADE,
  name text NOT NULL,
  fuel_type text,
  transmission text,
  seating integer,
  source_document_id uuid,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS vehicle_variants_vehicle_id_idx
  ON public.vehicle_variants (vehicle_id);

-- ---------------------------------------------------------------------------
-- documents
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  vehicle_id uuid REFERENCES public.vehicles (id) ON DELETE SET NULL,
  original_filename text NOT NULL,
  display_name text NOT NULL,
  vehicle_model text,
  model_year integer,
  variant_coverage text,
  category text NOT NULL DEFAULT 'brochure',
  storage_path text NOT NULL,
  file_size_bytes bigint,
  mime_type text,
  file_hash text NOT NULL,
  status text NOT NULL DEFAULT 'uploaded'
    CHECK (status IN (
      'uploaded',
      'pending',
      'processing',
      'extracting',
      'generating_embeddings',
      'indexing',
      'completed',
      'failed'
    )),
  progress integer NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  page_count integer,
  chunk_count integer,
  error_message text,
  published_date date,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (owner_id, file_hash)
);

CREATE INDEX IF NOT EXISTS documents_owner_id_idx ON public.documents (owner_id);
CREATE INDEX IF NOT EXISTS documents_vehicle_id_idx ON public.documents (vehicle_id);
CREATE INDEX IF NOT EXISTS documents_status_idx ON public.documents (status);
CREATE INDEX IF NOT EXISTS documents_vehicle_model_idx ON public.documents (vehicle_model);

DROP TRIGGER IF EXISTS documents_set_updated_at ON public.documents;
CREATE TRIGGER documents_set_updated_at
  BEFORE UPDATE ON public.documents
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Deferred FK: variants may reference documents after both tables exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'vehicle_variants_source_document_id_fkey'
  ) THEN
    ALTER TABLE public.vehicle_variants
      ADD CONSTRAINT vehicle_variants_source_document_id_fkey
      FOREIGN KEY (source_document_id)
      REFERENCES public.documents (id)
      ON DELETE SET NULL;
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- document_processing_jobs
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.document_processing_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.documents (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  attempt integer NOT NULL DEFAULT 0 CHECK (attempt >= 0),
  started_at timestamptz,
  finished_at timestamptz,
  error_message text,
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS document_processing_jobs_document_id_idx
  ON public.document_processing_jobs (document_id);
CREATE INDEX IF NOT EXISTS document_processing_jobs_status_idx
  ON public.document_processing_jobs (status);

-- ---------------------------------------------------------------------------
-- document_pages
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.document_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.documents (id) ON DELETE CASCADE,
  page_number integer NOT NULL CHECK (page_number >= 1),
  text text NOT NULL DEFAULT '',
  char_count integer NOT NULL DEFAULT 0 CHECK (char_count >= 0),
  is_empty boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (document_id, page_number)
);

CREATE INDEX IF NOT EXISTS document_pages_document_id_idx
  ON public.document_pages (document_id);

-- ---------------------------------------------------------------------------
-- document_chunks (embedding vector(768) — see docs/database-design.md)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.document_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.documents (id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  chunk_index integer NOT NULL CHECK (chunk_index >= 0),
  page_start integer,
  page_end integer,
  content text NOT NULL,
  content_tsv tsvector GENERATED ALWAYS AS (
    to_tsvector('english', coalesce(content, ''))
  ) STORED,
  embedding vector(768),
  embedding_model text,
  vehicle_model text,
  model_year integer,
  variant text,
  token_estimate integer,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (document_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS document_chunks_document_id_idx
  ON public.document_chunks (document_id);
CREATE INDEX IF NOT EXISTS document_chunks_owner_id_idx
  ON public.document_chunks (owner_id);
CREATE INDEX IF NOT EXISTS document_chunks_vehicle_model_idx
  ON public.document_chunks (vehicle_model);
CREATE INDEX IF NOT EXISTS document_chunks_content_tsv_gin_idx
  ON public.document_chunks USING gin (content_tsv);
CREATE INDEX IF NOT EXISTS document_chunks_embedding_hnsw_idx
  ON public.document_chunks
  USING hnsw (embedding vector_cosine_ops);

-- ---------------------------------------------------------------------------
-- conversations / messages / message_sources
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'New conversation',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS conversations_user_id_idx ON public.conversations (user_id);

DROP TRIGGER IF EXISTS conversations_set_updated_at ON public.conversations;
CREATE TRIGGER conversations_set_updated_at
  BEFORE UPDATE ON public.conversations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations (id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS messages_conversation_id_idx ON public.messages (conversation_id);

CREATE TABLE IF NOT EXISTS public.message_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.messages (id) ON DELETE CASCADE,
  document_id uuid REFERENCES public.documents (id) ON DELETE SET NULL,
  chunk_id uuid REFERENCES public.document_chunks (id) ON DELETE SET NULL,
  page_number integer,
  similarity double precision,
  excerpt text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS message_sources_message_id_idx ON public.message_sources (message_id);
CREATE INDEX IF NOT EXISTS message_sources_document_id_idx ON public.message_sources (document_id);

-- ---------------------------------------------------------------------------
-- User-owned garage / preferences tables
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.saved_vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  vehicle_id uuid NOT NULL REFERENCES public.vehicles (id) ON DELETE CASCADE,
  notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (user_id, vehicle_id)
);

CREATE INDEX IF NOT EXISTS saved_vehicles_user_id_idx ON public.saved_vehicles (user_id);

CREATE TABLE IF NOT EXISTS public.saved_comparisons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  title text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS saved_comparisons_user_id_idx ON public.saved_comparisons (user_id);

DROP TRIGGER IF EXISTS saved_comparisons_set_updated_at ON public.saved_comparisons;
CREATE TRIGGER saved_comparisons_set_updated_at
  BEFORE UPDATE ON public.saved_comparisons
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.recommendations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS recommendations_user_id_idx ON public.recommendations (user_id);

DROP TRIGGER IF EXISTS recommendations_set_updated_at ON public.recommendations;
CREATE TRIGGER recommendations_set_updated_at
  BEFORE UPDATE ON public.recommendations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.customer_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles (id) ON DELETE CASCADE,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS customer_preferences_user_id_idx
  ON public.customer_preferences (user_id);

DROP TRIGGER IF EXISTS customer_preferences_set_updated_at ON public.customer_preferences;
CREATE TRIGGER customer_preferences_set_updated_at
  BEFORE UPDATE ON public.customer_preferences
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- audit_logs
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS audit_logs_user_id_idx ON public.audit_logs (user_id);
CREATE INDEX IF NOT EXISTS audit_logs_entity_idx ON public.audit_logs (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS audit_logs_created_at_idx ON public.audit_logs (created_at DESC);

-- >>> END database/migrations/002_core_tables.sql <<<

-- >>> BEGIN database/migrations/003_functions.sql <<<
-- 003_functions.sql
-- Auth profile bootstrap, admin helper, and retrieval RPCs (service role only).

-- ---------------------------------------------------------------------------
-- handle_new_user: create profiles row when auth.users insert happens
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(
      NEW.raw_user_meta_data ->> 'full_name',
      NEW.raw_user_meta_data ->> 'name',
      ''
    ),
    'user'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ---------------------------------------------------------------------------
-- is_admin: stable helper used by RLS policies
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- extension_enabled: service-role helper used by scripts/db-verify.ts
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.extension_enabled(ext_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM pg_extension
    WHERE extname = ext_name
  );
$$;

REVOKE ALL ON FUNCTION public.extension_enabled(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.extension_enabled(text) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.extension_enabled(text) TO service_role;

-- ---------------------------------------------------------------------------
-- match_chunks: cosine similarity search scoped to filter_owner
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.match_chunks(
  query_embedding vector(768),
  match_count integer,
  similarity_threshold double precision,
  filter_owner uuid,
  filter_model text DEFAULT NULL,
  filter_document_ids uuid[] DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  document_id uuid,
  owner_id uuid,
  chunk_index integer,
  page_start integer,
  page_end integer,
  content text,
  embedding_model text,
  vehicle_model text,
  model_year integer,
  variant text,
  token_estimate integer,
  similarity double precision
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    dc.id,
    dc.document_id,
    dc.owner_id,
    dc.chunk_index,
    dc.page_start,
    dc.page_end,
    dc.content,
    dc.embedding_model,
    dc.vehicle_model,
    dc.model_year,
    dc.variant,
    dc.token_estimate,
    (1 - (dc.embedding <=> query_embedding))::double precision AS similarity
  FROM public.document_chunks AS dc
  WHERE dc.owner_id = filter_owner
    AND dc.embedding IS NOT NULL
    AND (filter_model IS NULL OR dc.vehicle_model = filter_model)
    AND (
      filter_document_ids IS NULL
      OR cardinality(filter_document_ids) = 0
      OR dc.document_id = ANY (filter_document_ids)
    )
    AND (1 - (dc.embedding <=> query_embedding)) >= similarity_threshold
  ORDER BY dc.embedding <=> query_embedding
  LIMIT GREATEST(match_count, 0);
$$;

REVOKE ALL ON FUNCTION public.match_chunks(
  vector(768), integer, double precision, uuid, text, uuid[]
) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.match_chunks(
  vector(768), integer, double precision, uuid, text, uuid[]
) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.match_chunks(
  vector(768), integer, double precision, uuid, text, uuid[]
) TO service_role;

-- ---------------------------------------------------------------------------
-- hybrid_search_chunks: reciprocal rank fusion of vector + full-text
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.hybrid_search_chunks(
  query_text text,
  query_embedding vector(768),
  match_count integer,
  filter_owner uuid,
  filter_model text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  document_id uuid,
  owner_id uuid,
  chunk_index integer,
  page_start integer,
  page_end integer,
  content text,
  embedding_model text,
  vehicle_model text,
  model_year integer,
  variant text,
  token_estimate integer,
  similarity double precision,
  fts_rank double precision,
  rrf_score double precision
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH vector_hits AS (
    SELECT
      dc.id,
      dc.document_id,
      dc.owner_id,
      dc.chunk_index,
      dc.page_start,
      dc.page_end,
      dc.content,
      dc.embedding_model,
      dc.vehicle_model,
      dc.model_year,
      dc.variant,
      dc.token_estimate,
      (1 - (dc.embedding <=> query_embedding))::double precision AS similarity,
      ROW_NUMBER() OVER (ORDER BY dc.embedding <=> query_embedding) AS vector_rank
    FROM public.document_chunks AS dc
    WHERE dc.owner_id = filter_owner
      AND dc.embedding IS NOT NULL
      AND (filter_model IS NULL OR dc.vehicle_model = filter_model)
    ORDER BY dc.embedding <=> query_embedding
    LIMIT GREATEST(match_count * 3, 30)
  ),
  fts_hits AS (
    SELECT
      dc.id,
      dc.document_id,
      dc.owner_id,
      dc.chunk_index,
      dc.page_start,
      dc.page_end,
      dc.content,
      dc.embedding_model,
      dc.vehicle_model,
      dc.model_year,
      dc.variant,
      dc.token_estimate,
      ts_rank_cd(dc.content_tsv, websearch_to_tsquery('english', query_text))::double precision AS fts_rank,
      ROW_NUMBER() OVER (
        ORDER BY ts_rank_cd(dc.content_tsv, websearch_to_tsquery('english', query_text)) DESC
      ) AS fts_rank_pos
    FROM public.document_chunks AS dc
    WHERE dc.owner_id = filter_owner
      AND (filter_model IS NULL OR dc.vehicle_model = filter_model)
      AND query_text IS NOT NULL
      AND length(trim(query_text)) > 0
      AND dc.content_tsv @@ websearch_to_tsquery('english', query_text)
    ORDER BY fts_rank DESC
    LIMIT GREATEST(match_count * 3, 30)
  ),
  fused AS (
    SELECT
      COALESCE(v.id, f.id) AS id,
      COALESCE(v.document_id, f.document_id) AS document_id,
      COALESCE(v.owner_id, f.owner_id) AS owner_id,
      COALESCE(v.chunk_index, f.chunk_index) AS chunk_index,
      COALESCE(v.page_start, f.page_start) AS page_start,
      COALESCE(v.page_end, f.page_end) AS page_end,
      COALESCE(v.content, f.content) AS content,
      COALESCE(v.embedding_model, f.embedding_model) AS embedding_model,
      COALESCE(v.vehicle_model, f.vehicle_model) AS vehicle_model,
      COALESCE(v.model_year, f.model_year) AS model_year,
      COALESCE(v.variant, f.variant) AS variant,
      COALESCE(v.token_estimate, f.token_estimate) AS token_estimate,
      COALESCE(v.similarity, 0)::double precision AS similarity,
      COALESCE(f.fts_rank, 0)::double precision AS fts_rank,
      (
        COALESCE(1.0 / (60 + v.vector_rank), 0)
        + COALESCE(1.0 / (60 + f.fts_rank_pos), 0)
      )::double precision AS rrf_score
    FROM vector_hits AS v
    FULL OUTER JOIN fts_hits AS f ON v.id = f.id
  )
  SELECT
    fused.id,
    fused.document_id,
    fused.owner_id,
    fused.chunk_index,
    fused.page_start,
    fused.page_end,
    fused.content,
    fused.embedding_model,
    fused.vehicle_model,
    fused.model_year,
    fused.variant,
    fused.token_estimate,
    fused.similarity,
    fused.fts_rank,
    fused.rrf_score
  FROM fused
  ORDER BY fused.rrf_score DESC, fused.similarity DESC
  LIMIT GREATEST(match_count, 0);
$$;

REVOKE ALL ON FUNCTION public.hybrid_search_chunks(
  text, vector(768), integer, uuid, text
) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.hybrid_search_chunks(
  text, vector(768), integer, uuid, text
) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hybrid_search_chunks(
  text, vector(768), integer, uuid, text
) TO service_role;

-- >>> END database/migrations/003_functions.sql <<<

-- >>> BEGIN database/migrations/004_rls.sql <<<
-- 004_rls.sql
-- Enable RLS on every public app table and define least-privilege policies.

-- ---------------------------------------------------------------------------
-- Enable RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_processing_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_comparisons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "profiles_update_own_no_role_change" ON public.profiles;
CREATE POLICY "profiles_update_own_no_role_change"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND role = (SELECT p.role FROM public.profiles AS p WHERE p.id = auth.uid())
  );

-- ---------------------------------------------------------------------------
-- vehicles / vehicle_variants (read-only catalog for authenticated users)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "vehicles_select_authenticated" ON public.vehicles;
CREATE POLICY "vehicles_select_authenticated"
  ON public.vehicles
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "vehicle_variants_select_authenticated" ON public.vehicle_variants;
CREATE POLICY "vehicle_variants_select_authenticated"
  ON public.vehicle_variants
  FOR SELECT
  TO authenticated
  USING (true);

-- ---------------------------------------------------------------------------
-- documents
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "documents_select_own_or_admin" ON public.documents;
CREATE POLICY "documents_select_own_or_admin"
  ON public.documents
  FOR SELECT
  TO authenticated
  USING (owner_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "documents_insert_own" ON public.documents;
CREATE POLICY "documents_insert_own"
  ON public.documents
  FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "documents_update_own" ON public.documents;
CREATE POLICY "documents_update_own"
  ON public.documents
  FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "documents_delete_own" ON public.documents;
CREATE POLICY "documents_delete_own"
  ON public.documents
  FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid());

-- ---------------------------------------------------------------------------
-- document_processing_jobs
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "jobs_select_own_or_admin" ON public.document_processing_jobs;
CREATE POLICY "jobs_select_own_or_admin"
  ON public.document_processing_jobs
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.documents AS d
      WHERE d.id = document_id
        AND d.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "jobs_insert_own" ON public.document_processing_jobs;
CREATE POLICY "jobs_insert_own"
  ON public.document_processing_jobs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.documents AS d
      WHERE d.id = document_id
        AND d.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "jobs_update_own" ON public.document_processing_jobs;
CREATE POLICY "jobs_update_own"
  ON public.document_processing_jobs
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.documents AS d
      WHERE d.id = document_id
        AND d.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.documents AS d
      WHERE d.id = document_id
        AND d.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "jobs_delete_own" ON public.document_processing_jobs;
CREATE POLICY "jobs_delete_own"
  ON public.document_processing_jobs
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.documents AS d
      WHERE d.id = document_id
        AND d.owner_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- document_pages
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "pages_select_own" ON public.document_pages;
CREATE POLICY "pages_select_own"
  ON public.document_pages
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.documents AS d
      WHERE d.id = document_id
        AND d.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "pages_insert_own" ON public.document_pages;
CREATE POLICY "pages_insert_own"
  ON public.document_pages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.documents AS d
      WHERE d.id = document_id
        AND d.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "pages_update_own" ON public.document_pages;
CREATE POLICY "pages_update_own"
  ON public.document_pages
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.documents AS d
      WHERE d.id = document_id
        AND d.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.documents AS d
      WHERE d.id = document_id
        AND d.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "pages_delete_own" ON public.document_pages;
CREATE POLICY "pages_delete_own"
  ON public.document_pages
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.documents AS d
      WHERE d.id = document_id
        AND d.owner_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- document_chunks
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "chunks_select_own" ON public.document_chunks;
CREATE POLICY "chunks_select_own"
  ON public.document_chunks
  FOR SELECT
  TO authenticated
  USING (owner_id = auth.uid());

DROP POLICY IF EXISTS "chunks_insert_own" ON public.document_chunks;
CREATE POLICY "chunks_insert_own"
  ON public.document_chunks
  FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "chunks_update_own" ON public.document_chunks;
CREATE POLICY "chunks_update_own"
  ON public.document_chunks
  FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "chunks_delete_own" ON public.document_chunks;
CREATE POLICY "chunks_delete_own"
  ON public.document_chunks
  FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid());

-- ---------------------------------------------------------------------------
-- conversations
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "conversations_select_own" ON public.conversations;
CREATE POLICY "conversations_select_own"
  ON public.conversations
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "conversations_insert_own" ON public.conversations;
CREATE POLICY "conversations_insert_own"
  ON public.conversations
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "conversations_update_own" ON public.conversations;
CREATE POLICY "conversations_update_own"
  ON public.conversations
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "conversations_delete_own" ON public.conversations;
CREATE POLICY "conversations_delete_own"
  ON public.conversations
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- messages
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "messages_select_own" ON public.messages;
CREATE POLICY "messages_select_own"
  ON public.messages
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.conversations AS c
      WHERE c.id = conversation_id
        AND c.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "messages_insert_own" ON public.messages;
CREATE POLICY "messages_insert_own"
  ON public.messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.conversations AS c
      WHERE c.id = conversation_id
        AND c.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "messages_update_own" ON public.messages;
CREATE POLICY "messages_update_own"
  ON public.messages
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.conversations AS c
      WHERE c.id = conversation_id
        AND c.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.conversations AS c
      WHERE c.id = conversation_id
        AND c.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "messages_delete_own" ON public.messages;
CREATE POLICY "messages_delete_own"
  ON public.messages
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.conversations AS c
      WHERE c.id = conversation_id
        AND c.user_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- message_sources
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "message_sources_select_own" ON public.message_sources;
CREATE POLICY "message_sources_select_own"
  ON public.message_sources
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.messages AS m
      JOIN public.conversations AS c ON c.id = m.conversation_id
      WHERE m.id = message_id
        AND c.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "message_sources_insert_own" ON public.message_sources;
CREATE POLICY "message_sources_insert_own"
  ON public.message_sources
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.messages AS m
      JOIN public.conversations AS c ON c.id = m.conversation_id
      WHERE m.id = message_id
        AND c.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "message_sources_update_own" ON public.message_sources;
CREATE POLICY "message_sources_update_own"
  ON public.message_sources
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.messages AS m
      JOIN public.conversations AS c ON c.id = m.conversation_id
      WHERE m.id = message_id
        AND c.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.messages AS m
      JOIN public.conversations AS c ON c.id = m.conversation_id
      WHERE m.id = message_id
        AND c.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "message_sources_delete_own" ON public.message_sources;
CREATE POLICY "message_sources_delete_own"
  ON public.message_sources
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.messages AS m
      JOIN public.conversations AS c ON c.id = m.conversation_id
      WHERE m.id = message_id
        AND c.user_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- saved_vehicles
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "saved_vehicles_select_own" ON public.saved_vehicles;
CREATE POLICY "saved_vehicles_select_own"
  ON public.saved_vehicles
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "saved_vehicles_insert_own" ON public.saved_vehicles;
CREATE POLICY "saved_vehicles_insert_own"
  ON public.saved_vehicles
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "saved_vehicles_update_own" ON public.saved_vehicles;
CREATE POLICY "saved_vehicles_update_own"
  ON public.saved_vehicles
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "saved_vehicles_delete_own" ON public.saved_vehicles;
CREATE POLICY "saved_vehicles_delete_own"
  ON public.saved_vehicles
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- saved_comparisons
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "saved_comparisons_select_own" ON public.saved_comparisons;
CREATE POLICY "saved_comparisons_select_own"
  ON public.saved_comparisons
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "saved_comparisons_insert_own" ON public.saved_comparisons;
CREATE POLICY "saved_comparisons_insert_own"
  ON public.saved_comparisons
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "saved_comparisons_update_own" ON public.saved_comparisons;
CREATE POLICY "saved_comparisons_update_own"
  ON public.saved_comparisons
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "saved_comparisons_delete_own" ON public.saved_comparisons;
CREATE POLICY "saved_comparisons_delete_own"
  ON public.saved_comparisons
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- recommendations
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "recommendations_select_own" ON public.recommendations;
CREATE POLICY "recommendations_select_own"
  ON public.recommendations
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "recommendations_insert_own" ON public.recommendations;
CREATE POLICY "recommendations_insert_own"
  ON public.recommendations
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "recommendations_update_own" ON public.recommendations;
CREATE POLICY "recommendations_update_own"
  ON public.recommendations
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "recommendations_delete_own" ON public.recommendations;
CREATE POLICY "recommendations_delete_own"
  ON public.recommendations
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- customer_preferences
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "customer_preferences_select_own" ON public.customer_preferences;
CREATE POLICY "customer_preferences_select_own"
  ON public.customer_preferences
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "customer_preferences_insert_own" ON public.customer_preferences;
CREATE POLICY "customer_preferences_insert_own"
  ON public.customer_preferences
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "customer_preferences_update_own" ON public.customer_preferences;
CREATE POLICY "customer_preferences_update_own"
  ON public.customer_preferences
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "customer_preferences_delete_own" ON public.customer_preferences;
CREATE POLICY "customer_preferences_delete_own"
  ON public.customer_preferences
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- audit_logs: admins can read; insert only via service role (no insert policy)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "audit_logs_select_admin" ON public.audit_logs;
CREATE POLICY "audit_logs_select_admin"
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- Intentionally no INSERT/UPDATE/DELETE policies for authenticated/anon.
-- Service role bypasses RLS and is the only writer for audit_logs.

-- >>> END database/migrations/004_rls.sql <<<

-- >>> BEGIN database/migrations/005_storage.sql <<<
-- 005_storage.sql
-- Private "brochures" bucket (PDF only, 50MB) with owner-scoped object paths.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'brochures',
  'brochures',
  false,
  52428800, -- 50 MiB
  ARRAY['application/pdf']::text[]
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Path convention: "<user_id>/..." — first folder must equal auth.uid()

DROP POLICY IF EXISTS "brochures_select_own" ON storage.objects;
CREATE POLICY "brochures_select_own"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'brochures'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "brochures_insert_own" ON storage.objects;
CREATE POLICY "brochures_insert_own"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'brochures'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "brochures_update_own" ON storage.objects;
CREATE POLICY "brochures_update_own"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'brochures'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'brochures'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "brochures_delete_own" ON storage.objects;
CREATE POLICY "brochures_delete_own"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'brochures'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- >>> END database/migrations/005_storage.sql <<<

-- >>> BEGIN database/migrations/006_seed.sql <<<
-- 006_seed.sql
-- Seed exactly four Hyundai catalog vehicles (slug + body_style only; no specs/prices).

INSERT INTO public.vehicles (brand, model, slug, body_style)
VALUES
  ('Hyundai', 'Alcazar', 'alcazar', 'SUV'),
  ('Hyundai', 'Creta', 'creta', 'SUV'),
  ('Hyundai', 'i20', 'i20', 'Hatchback'),
  ('Hyundai', 'Aura', 'aura', 'Sedan')
ON CONFLICT (slug) DO NOTHING;

-- >>> END database/migrations/006_seed.sql <<<



-- >>> BEGIN database/migrations/007_processing.sql <<<
-- 007_processing.sql
-- PDF processing support: chunked status, nullable embedding index, job claim/requeue RPCs.
-- Job queue uses existing statuses: queued (pending slot) -> running (in progress).

-- ---------------------------------------------------------------------------
-- documents.status: allow 'chunked' (extracted + chunked, awaiting embeddings)
-- ---------------------------------------------------------------------------
ALTER TABLE public.documents
  DROP CONSTRAINT IF EXISTS documents_status_check;

ALTER TABLE public.documents
  ADD CONSTRAINT documents_status_check
  CHECK (status IN (
    'uploaded',
    'pending',
    'processing',
    'extracting',
    'chunked',
    'generating_embeddings',
    'indexing',
    'completed',
    'failed'
  ));

-- ---------------------------------------------------------------------------
-- document_chunks.embedding is already nullable; ensure partial index for pending embeddings
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS document_chunks_embedding_null_idx
  ON public.document_chunks (id)
  WHERE embedding IS NULL;

-- ---------------------------------------------------------------------------
-- claim_next_processing_job: SKIP LOCKED claim for the worker (service_role only)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_next_processing_job()
RETURNS SETOF public.document_processing_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.document_processing_jobs AS j
  SET
    status = 'running',
    started_at = timezone('utc', now()),
    attempt = j.attempt + 1,
    error_message = NULL
  WHERE j.id = (
    SELECT q.id
    FROM public.document_processing_jobs AS q
    WHERE q.status = 'queued'
    ORDER BY q.created_at ASC
    FOR UPDATE SKIP LOCKED
    LIMIT 1
  )
  RETURNING j.*;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_next_processing_job() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_next_processing_job() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_next_processing_job() TO service_role;

-- ---------------------------------------------------------------------------
-- requeue_stale_processing_jobs: jobs stuck in running longer than stale_minutes
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.requeue_stale_processing_jobs(
  stale_minutes integer DEFAULT 10
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  updated_count integer;
BEGIN
  UPDATE public.document_processing_jobs
  SET
    status = 'queued',
    started_at = NULL,
    error_message = coalesce(error_message, 'Requeued: stale processing job')
  WHERE status = 'running'
    AND started_at IS NOT NULL
    AND started_at < timezone('utc', now()) - make_interval(mins => GREATEST(stale_minutes, 1));

  GET DIAGNOSTICS updated_count = ROW_COUNT;
  RETURN updated_count;
END;
$$;

REVOKE ALL ON FUNCTION public.requeue_stale_processing_jobs(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.requeue_stale_processing_jobs(integer) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.requeue_stale_processing_jobs(integer) TO service_role;

-- >>> END database/migrations/007_processing.sql <<<

-- >>> BEGIN database/migrations/008_embeddings.sql <<<
-- 008_embeddings.sql
-- Embedding generation support: content_hash deduplication, batched pgvector RPC,
-- dimension verification helper, and non-blocking verification/analyze helper.

ALTER TABLE public.document_chunks
  ADD COLUMN IF NOT EXISTS content_hash text;

CREATE INDEX IF NOT EXISTS document_chunks_content_hash_idx
  ON public.document_chunks (owner_id, content_hash, embedding_model)
  WHERE embedding IS NOT NULL AND content_hash IS NOT NULL;

CREATE OR REPLACE FUNCTION public.set_chunk_embeddings(
  chunk_ids uuid[],
  embeddings text[],
  model text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  updated_count integer;
BEGIN
  IF coalesce(array_length(chunk_ids, 1), 0) <> coalesce(array_length(embeddings, 1), 0) THEN
    RAISE EXCEPTION 'chunk_ids and embeddings arrays must have equal length';
  END IF;

  IF coalesce(array_length(chunk_ids, 1), 0) = 0 THEN
    RETURN 0;
  END IF;

  UPDATE public.document_chunks AS dc
  SET
    embedding = v.emb::vector(768),
    embedding_model = model,
    content_hash = coalesce(dc.content_hash, encode(sha256(convert_to(dc.content, 'UTF8')), 'hex'))
  FROM unnest(chunk_ids, embeddings) AS v(id, emb)
  WHERE dc.id = v.id;

  GET DIAGNOSTICS updated_count = ROW_COUNT;
  RETURN updated_count;
END;
$$;

REVOKE ALL ON FUNCTION public.set_chunk_embeddings(uuid[], text[], text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_chunk_embeddings(uuid[], text[], text) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_chunk_embeddings(uuid[], text[], text) TO service_role;

CREATE OR REPLACE FUNCTION public.get_chunk_embedding_dimension()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT substring(format_type(a.atttypid, a.atttypmod) FROM '\((\d+)\)')::integer
  FROM pg_attribute AS a
  JOIN pg_class AS c ON c.oid = a.attrelid
  JOIN pg_namespace AS n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = 'document_chunks'
    AND a.attname = 'embedding'
    AND NOT a.attisdropped;
$$;

REVOKE ALL ON FUNCTION public.get_chunk_embedding_dimension() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_chunk_embedding_dimension() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_chunk_embedding_dimension() TO service_role;

CREATE OR REPLACE FUNCTION public.verify_document_embeddings(
  target_document_id uuid
)
RETURNS TABLE (
  total_chunks integer,
  embedded_chunks integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    count(*)::integer AS total_chunks,
    count(dc.embedding)::integer AS embedded_chunks
  FROM public.document_chunks AS dc
  WHERE dc.document_id = target_document_id;

  BEGIN
    ANALYZE public.document_chunks;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_document_embeddings(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_document_embeddings(uuid) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_document_embeddings(uuid) TO service_role;
-- >>> END database/migrations/008_embeddings.sql <<<

-- >>> BEGIN database/migrations/009_insight_cache.sql <<<
-- 009_insight_cache.sql
-- Owner-scoped cache for extracted vehicle features, variants, and comparisons.
-- Entries are invalidated automatically when source_hash changes.

CREATE TABLE IF NOT EXISTS public.insight_cache (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  cache_key text NOT NULL,
  kind text NOT NULL CHECK (
    kind IN ('vehicle_features', 'vehicle_variants', 'comparison', 'variant_comparison')
  ),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_hash text NOT NULL,
  model text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (owner_id, cache_key)
);

CREATE INDEX IF NOT EXISTS insight_cache_owner_kind_idx
  ON public.insight_cache (owner_id, kind);

DROP TRIGGER IF EXISTS insight_cache_set_updated_at ON public.insight_cache;
CREATE TRIGGER insight_cache_set_updated_at
  BEFORE UPDATE ON public.insight_cache
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.insight_cache ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "insight_cache_select_own" ON public.insight_cache;
CREATE POLICY "insight_cache_select_own"
  ON public.insight_cache
  FOR SELECT
  TO authenticated
  USING (owner_id = auth.uid());

DROP POLICY IF EXISTS "insight_cache_insert_own" ON public.insight_cache;
CREATE POLICY "insight_cache_insert_own"
  ON public.insight_cache
  FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "insight_cache_update_own" ON public.insight_cache;
CREATE POLICY "insight_cache_update_own"
  ON public.insight_cache
  FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "insight_cache_delete_own" ON public.insight_cache;
CREATE POLICY "insight_cache_delete_own"
  ON public.insight_cache
  FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.insight_cache TO service_role;

-- >>> END database/migrations/009_insight_cache.sql <<<

-- >>> BEGIN database/migrations/010_garage_analytics.sql <<<
-- 010_garage_analytics.sql
-- My Garage (saved_vehicles upgrade + recent_views), AI request logs, and Hallucination Test Lab runs.

ALTER TABLE public.saved_vehicles
  ADD COLUMN IF NOT EXISTS vehicle_slug text,
  ADD COLUMN IF NOT EXISTS variant_name text,
  ADD COLUMN IF NOT EXISTS note text;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'saved_vehicles' AND column_name = 'vehicle_id'
  ) THEN
    UPDATE public.saved_vehicles AS sv
    SET vehicle_slug = v.slug
    FROM public.vehicles AS v
    WHERE sv.vehicle_id = v.id
      AND sv.vehicle_slug IS NULL;

    ALTER TABLE public.saved_vehicles
      ALTER COLUMN vehicle_id DROP NOT NULL;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'saved_vehicles' AND column_name = 'notes'
  ) THEN
    UPDATE public.saved_vehicles
    SET note = coalesce(note, notes)
    WHERE note IS NULL AND notes IS NOT NULL;
  END IF;
END
$$;

ALTER TABLE public.saved_vehicles
  DROP CONSTRAINT IF EXISTS saved_vehicles_user_id_vehicle_id_key;

ALTER TABLE public.saved_vehicles
  ALTER COLUMN vehicle_slug SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS saved_vehicles_user_slug_variant_idx
  ON public.saved_vehicles (user_id, vehicle_slug, coalesce(variant_name, ''));

CREATE TABLE IF NOT EXISTS public.recent_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  vehicle_slug text NOT NULL,
  viewed_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (user_id, vehicle_slug)
);

CREATE INDEX IF NOT EXISTS recent_views_user_viewed_idx
  ON public.recent_views (user_id, viewed_at DESC);

ALTER TABLE public.recent_views ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "recent_views_select_own" ON public.recent_views;
CREATE POLICY "recent_views_select_own"
  ON public.recent_views
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "recent_views_insert_own" ON public.recent_views;
CREATE POLICY "recent_views_insert_own"
  ON public.recent_views
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "recent_views_update_own" ON public.recent_views;
CREATE POLICY "recent_views_update_own"
  ON public.recent_views
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "recent_views_delete_own" ON public.recent_views;
CREATE POLICY "recent_views_delete_own"
  ON public.recent_views
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.recent_views TO service_role;

CREATE TABLE IF NOT EXISTS public.ai_request_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (
    kind IN ('chat', 'extraction', 'recommendation', 'test_lab', 'query_rewrite')
  ),
  model text NOT NULL,
  success boolean NOT NULL,
  error_code text,
  latency_ms integer NOT NULL CHECK (latency_ms >= 0),
  retrieved_count integer,
  top_similarity double precision,
  evidence_status text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS ai_request_logs_user_created_idx
  ON public.ai_request_logs (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS ai_request_logs_kind_created_idx
  ON public.ai_request_logs (kind, created_at DESC);

ALTER TABLE public.ai_request_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ai_request_logs_select_own_or_admin" ON public.ai_request_logs;
CREATE POLICY "ai_request_logs_select_own_or_admin"
  ON public.ai_request_logs
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

CREATE TABLE IF NOT EXISTS public.test_lab_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('running', 'completed', 'failed')),
  total integer NOT NULL DEFAULT 0 CHECK (total >= 0),
  passed integer NOT NULL DEFAULT 0 CHECK (passed >= 0),
  failed integer NOT NULL DEFAULT 0 CHECK (failed >= 0),
  skipped integer NOT NULL DEFAULT 0 CHECK (skipped >= 0),
  results jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  finished_at timestamptz
);

CREATE INDEX IF NOT EXISTS test_lab_runs_owner_created_idx
  ON public.test_lab_runs (owner_id, created_at DESC);

ALTER TABLE public.test_lab_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "test_lab_runs_select_own_or_admin" ON public.test_lab_runs;
CREATE POLICY "test_lab_runs_select_own_or_admin"
  ON public.test_lab_runs
  FOR SELECT
  TO authenticated
  USING (owner_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "test_lab_runs_insert_own" ON public.test_lab_runs;
CREATE POLICY "test_lab_runs_insert_own"
  ON public.test_lab_runs
  FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "test_lab_runs_update_own" ON public.test_lab_runs;
CREATE POLICY "test_lab_runs_update_own"
  ON public.test_lab_runs
  FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "test_lab_runs_delete_own" ON public.test_lab_runs;
CREATE POLICY "test_lab_runs_delete_own"
  ON public.test_lab_runs
  FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid());
-- >>> END database/migrations/010_garage_analytics.sql <<<
