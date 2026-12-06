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
