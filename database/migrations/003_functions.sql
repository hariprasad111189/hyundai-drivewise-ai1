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
