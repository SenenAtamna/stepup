ALTER TABLE public.school_clinic_ieps
  ADD COLUMN source_profile_id UUID,
  ADD COLUMN source_therapist_id UUID,
  ADD COLUMN source_therapist_name TEXT,
  ADD COLUMN source_profession TEXT;

ALTER TABLE public.school_clinic_ieps
  ADD CONSTRAINT school_clinic_ieps_source_profile_complete
  CHECK (
    (source_profile_id IS NULL AND source_therapist_id IS NULL
      AND source_therapist_name IS NULL AND source_profession IS NULL)
    OR
    (source_profile_id IS NOT NULL AND source_therapist_id IS NOT NULL
      AND source_therapist_name IS NOT NULL
      AND length(trim(source_therapist_name)) > 0
      AND source_profession IS NOT NULL
      AND length(trim(source_profession)) > 0)
  );

DROP FUNCTION IF EXISTS public.create_school_clinic_iep(UUID, UUID, TEXT, TEXT, JSONB, UUID);

CREATE FUNCTION public.create_school_clinic_iep(
  p_organization_id UUID,
  p_child_id UUID,
  p_school_year TEXT,
  p_period TEXT,
  p_content JSONB,
  p_created_by UUID,
  p_source_profile_id UUID,
  p_source_therapist_id UUID,
  p_source_therapist_name TEXT,
  p_source_profession TEXT
) RETURNS SETOF public.school_clinic_ieps
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM public.school_clinic_children
   WHERE id = p_child_id AND organization_id = p_organization_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'school_clinic_child_not_found';
  END IF;
  UPDATE public.school_clinic_ieps
     SET is_active = false, updated_at = now()
   WHERE organization_id = p_organization_id AND child_id = p_child_id AND is_active = true;
  RETURN QUERY
    INSERT INTO public.school_clinic_ieps
      (organization_id, child_id, school_year, period, content, is_active, created_by,
       source_profile_id, source_therapist_id, source_therapist_name, source_profession)
    VALUES
      (p_organization_id, p_child_id, trim(p_school_year), p_period, p_content, true, p_created_by,
       p_source_profile_id, p_source_therapist_id, p_source_therapist_name, p_source_profession)
    RETURNING *;
END; $$;
REVOKE ALL ON FUNCTION public.create_school_clinic_iep(
  UUID, UUID, TEXT, TEXT, JSONB, UUID, UUID, UUID, TEXT, TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_school_clinic_iep(
  UUID, UUID, TEXT, TEXT, JSONB, UUID, UUID, UUID, TEXT, TEXT
) TO service_role;
