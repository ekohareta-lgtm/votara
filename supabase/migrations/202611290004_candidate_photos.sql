-- Candidate photos: public read for ballot display, tenant-scoped writes.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'candidate-photos',
  'candidate-photos',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS "Tenant admins upload candidate photos" ON storage.objects;
CREATE POLICY "Tenant admins upload candidate photos"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'candidate-photos'
  AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
  AND (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
  AND EXISTS (
    SELECT 1
    FROM public.elections e
    JOIN public.organisation_members om
      ON om.organisation_id = e.organisation_id
    WHERE e.id = ((storage.foldername(name))[2])::uuid
      AND e.organisation_id = ((storage.foldername(name))[1])::uuid
      AND om.user_id = auth.uid()
      AND om.role = 'tenant_admin'
      AND e.is_archived = false
  )
);

DROP POLICY IF EXISTS "Tenant admins update candidate photos" ON storage.objects;
CREATE POLICY "Tenant admins update candidate photos"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'candidate-photos'
  AND EXISTS (
    SELECT 1
    FROM public.elections e
    JOIN public.organisation_members om
      ON om.organisation_id = e.organisation_id
    WHERE e.id = ((storage.foldername(name))[2])::uuid
      AND e.organisation_id = ((storage.foldername(name))[1])::uuid
      AND om.user_id = auth.uid()
      AND om.role = 'tenant_admin'
      AND e.is_archived = false
  )
)
WITH CHECK (
  bucket_id = 'candidate-photos'
  AND EXISTS (
    SELECT 1
    FROM public.elections e
    JOIN public.organisation_members om
      ON om.organisation_id = e.organisation_id
    WHERE e.id = ((storage.foldername(name))[2])::uuid
      AND e.organisation_id = ((storage.foldername(name))[1])::uuid
      AND om.user_id = auth.uid()
      AND om.role = 'tenant_admin'
      AND e.is_archived = false
  )
);

DROP POLICY IF EXISTS "Tenant admins delete candidate photos" ON storage.objects;
CREATE POLICY "Tenant admins delete candidate photos"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'candidate-photos'
  AND EXISTS (
    SELECT 1
    FROM public.elections e
    JOIN public.organisation_members om
      ON om.organisation_id = e.organisation_id
    WHERE e.id = ((storage.foldername(name))[2])::uuid
      AND e.organisation_id = ((storage.foldername(name))[1])::uuid
      AND om.user_id = auth.uid()
      AND om.role = 'tenant_admin'
      AND e.is_archived = false
  )
);
