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
