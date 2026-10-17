ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS clinic_deletion_in_progress BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS clinic_document_work_count INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'organizations_clinic_document_work_count_nonnegative'
  ) THEN
    ALTER TABLE public.organizations
      ADD CONSTRAINT organizations_clinic_document_work_count_nonnegative
      CHECK (clinic_document_work_count >= 0);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.claim_school_clinic_organization_document_work(
  p_organization_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.organizations
     SET clinic_document_work_count = clinic_document_work_count + 1
   WHERE id = p_organization_id
     AND clinic_deletion_in_progress = FALSE;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.release_school_clinic_organization_document_work(
  p_organization_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.organizations
     SET clinic_document_work_count = GREATEST(clinic_document_work_count - 1, 0)
   WHERE id = p_organization_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.begin_school_clinic_organization_deletion(
  p_organization_id UUID,
  p_admin_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_deletion_in_progress BOOLEAN;
  v_document_work_count INTEGER;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = p_admin_id AND is_admin = TRUE
  ) THEN
    RAISE EXCEPTION 'administrator_not_found_or_not_authorized';
  END IF;

  SELECT clinic_deletion_in_progress, clinic_document_work_count
    INTO v_deletion_in_progress, v_document_work_count
    FROM public.organizations
   WHERE id = p_organization_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'organization_not_found';
  END IF;

  IF v_deletion_in_progress OR v_document_work_count > 0 THEN
    RETURN FALSE;
  END IF;

  UPDATE public.organizations
     SET clinic_deletion_in_progress = TRUE
   WHERE id = p_organization_id;
  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.finish_school_clinic_organization_deletion(
  p_organization_id UUID,
  p_admin_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = p_admin_id AND is_admin = TRUE
  ) THEN
    RAISE EXCEPTION 'administrator_not_found_or_not_authorized';
  END IF;

  UPDATE public.organizations
     SET clinic_deletion_in_progress = FALSE
   WHERE id = p_organization_id;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_school_clinic_organization_document_work(UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_school_clinic_organization_document_work(UUID)
  TO service_role;

REVOKE ALL ON FUNCTION public.release_school_clinic_organization_document_work(UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_school_clinic_organization_document_work(UUID)
  TO service_role;

REVOKE ALL ON FUNCTION public.begin_school_clinic_organization_deletion(UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_school_clinic_organization_deletion(UUID, UUID)
  TO service_role;

REVOKE ALL ON FUNCTION public.finish_school_clinic_organization_deletion(UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_school_clinic_organization_deletion(UUID, UUID)
  TO service_role;
