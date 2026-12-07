-- 010_garage_analytics.sql
-- My Garage (saved_vehicles upgrade + recent_views), AI request logs, and Hallucination Test Lab runs.

-- ---------------------------------------------------------------------------
-- saved_vehicles: safely upgrade to support vehicle_slug + optional variant_name + note
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- recent_views (keep latest 20 per user in application logic)
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- ai_request_logs (metadata only — never store prompts, answers, or chunk text)
-- ---------------------------------------------------------------------------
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

-- Intentionally no INSERT/UPDATE/DELETE policies for authenticated/anon.
-- Inserts go exclusively through service_role.

-- ---------------------------------------------------------------------------
-- test_lab_runs
-- ---------------------------------------------------------------------------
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
