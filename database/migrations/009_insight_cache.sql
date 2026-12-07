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
