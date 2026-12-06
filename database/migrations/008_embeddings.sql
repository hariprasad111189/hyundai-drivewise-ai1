-- 008_embeddings.sql
-- Embedding generation support: content_hash deduplication, batched pgvector RPC,
-- dimension verification helper, and non-blocking verification/analyze helper.

-- ---------------------------------------------------------------------------
-- document_chunks.content_hash for owner-scoped embedding reuse
-- ---------------------------------------------------------------------------
ALTER TABLE public.document_chunks
  ADD COLUMN IF NOT EXISTS content_hash text;

CREATE INDEX IF NOT EXISTS document_chunks_content_hash_idx
  ON public.document_chunks (owner_id, content_hash, embedding_model)
  WHERE embedding IS NOT NULL AND content_hash IS NOT NULL;

-- ---------------------------------------------------------------------------
-- set_chunk_embeddings: batched pgvector update (service_role only)
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- get_chunk_embedding_dimension: startup dimension check (service_role only)
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- verify_document_embeddings: count embedded chunks and run non-blocking ANALYZE
-- ---------------------------------------------------------------------------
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

  -- ANALYZE acquires ShareUpdateExclusiveLock only and never blocks reads/writes or index builds.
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
