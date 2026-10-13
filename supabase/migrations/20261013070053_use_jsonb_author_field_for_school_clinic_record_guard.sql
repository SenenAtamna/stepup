-- Observations use author_id while IEP rows use created_by. Access the
-- optional actor field through JSON so PostgreSQL's trigger RECORD does not
-- resolve a column that is absent from the current table.
CREATE OR REPLACE FUNCTION public.school_clinic_validate_clinical_record_org()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  child_org UUID;
  actor UUID;
BEGIN
  SELECT organization_id
    INTO child_org
    FROM public.school_clinic_children
   WHERE id = NEW.child_id;

  IF child_org IS NULL OR child_org <> NEW.organization_id THEN
    RAISE EXCEPTION 'school clinic record does not belong to organization';
  END IF;

  IF TG_OP = 'INSERT' THEN
    actor := COALESCE(
      (to_jsonb(NEW)->>'author_id')::UUID,
      (to_jsonb(NEW)->>'created_by')::UUID
    );

    IF NOT EXISTS (
      SELECT 1
        FROM public.organization_memberships
       WHERE user_id = actor
         AND organization_id = NEW.organization_id
         AND status = 'approved'
    ) AND NOT EXISTS (
      SELECT 1
        FROM public.profiles
       WHERE id = actor
         AND is_admin = true
    ) THEN
      RAISE EXCEPTION 'school clinic record author is not an approved organization member';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
