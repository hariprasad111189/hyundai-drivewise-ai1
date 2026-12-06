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
