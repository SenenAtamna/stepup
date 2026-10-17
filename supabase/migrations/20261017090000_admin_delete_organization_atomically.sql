-- Parent/report records are append-only for clients, but administrators must
-- be able to remove them as part of an organization cleanup.
CREATE OR REPLACE FUNCTION public.school_clinic_validate_parent_report_org()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  child_org UUID;
  actor_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  IF TG_TABLE_NAME IN ('school_clinic_parent_conversations', 'school_clinic_reports')
    AND TG_OP <> 'INSERT'
  THEN
    RAISE EXCEPTION 'school clinic parent conversations and reports are append-only';
  END IF;

  SELECT organization_id INTO child_org
    FROM public.school_clinic_children
   WHERE id = NEW.child_id;
  IF child_org IS NULL OR child_org <> NEW.organization_id THEN
    RAISE EXCEPTION 'school clinic clinical record does not belong to organization';
  END IF;

  IF TG_TABLE_NAME = 'school_clinic_document_deliveries' THEN
    IF NOT EXISTS (
      SELECT 1
        FROM public.school_clinic_reports
       WHERE id = NEW.report_id
         AND organization_id = NEW.organization_id
         AND child_id = NEW.child_id
         AND therapist_id = NEW.therapist_id
    ) THEN
      RAISE EXCEPTION 'school clinic document delivery does not match its report';
    END IF;
    IF TG_OP = 'UPDATE' THEN
      IF NEW.organization_id <> OLD.organization_id
        OR NEW.report_id <> OLD.report_id
        OR NEW.child_id <> OLD.child_id
        OR NEW.therapist_id <> OLD.therapist_id
        OR NEW.recipient_email <> OLD.recipient_email
        OR NEW.storage_path <> OLD.storage_path
        OR NEW.file_name <> OLD.file_name
      THEN
        RAISE EXCEPTION 'school clinic document delivery identity is immutable';
      END IF;
      RETURN NEW;
    END IF;
  END IF;

  actor_id := CASE
    WHEN TG_TABLE_NAME = 'school_clinic_parent_conversations' THEN NEW.author_id
    ELSE NEW.therapist_id
  END;

  IF NOT EXISTS (
    SELECT 1
      FROM public.organization_memberships
     WHERE user_id = actor_id
       AND organization_id = NEW.organization_id
       AND status = 'approved'
  ) THEN
    RAISE EXCEPTION 'school clinic clinical record author is not an approved organization member';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.school_clinic_child_assignments
     WHERE organization_id = NEW.organization_id
       AND child_id = NEW.child_id
       AND therapist_id = actor_id
       AND status = 'פעילה'
  ) THEN
    RAISE EXCEPTION 'school clinic clinical record author has no active child assignment';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS school_clinic_parent_conversations_validate
  ON public.school_clinic_parent_conversations;
CREATE TRIGGER school_clinic_parent_conversations_validate
  BEFORE INSERT OR UPDATE ON public.school_clinic_parent_conversations
  FOR EACH ROW EXECUTE FUNCTION public.school_clinic_validate_parent_report_org();

DROP TRIGGER IF EXISTS school_clinic_reports_validate
  ON public.school_clinic_reports;
CREATE TRIGGER school_clinic_reports_validate
  BEFORE INSERT OR UPDATE ON public.school_clinic_reports
  FOR EACH ROW EXECUTE FUNCTION public.school_clinic_validate_parent_report_org();

-- Keep profile context, clinic records, generated clinic audit rows, the
-- organization row, and the public administrator audit event in one transaction.
CREATE OR REPLACE FUNCTION public.admin_delete_organization(
  p_organization_id UUID,
  p_admin_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_organization_name TEXT;
BEGIN
  IF p_organization_id IS NULL OR p_admin_id IS NULL THEN
    RAISE EXCEPTION 'organization and administrator are required';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = p_admin_id AND is_admin = true
  ) THEN
    RAISE EXCEPTION 'administrator_not_found_or_not_authorized';
  END IF;

  SELECT name
    INTO v_organization_name
    FROM public.organizations
   WHERE id = p_organization_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'organization_not_found';
  END IF;

  -- Lock affected profiles and their memberships before selecting fallback
  -- active organizations, so another change cannot interleave this cleanup.
  PERFORM 1
    FROM public.profiles
   WHERE organization_id = p_organization_id
   FOR UPDATE;

  PERFORM 1
    FROM public.organization_memberships AS membership
   WHERE membership.user_id IN (
     SELECT id FROM public.profiles WHERE organization_id = p_organization_id
   )
   FOR UPDATE;

  WITH fallback_memberships AS (
    SELECT DISTINCT ON (membership.user_id)
      membership.user_id,
      membership.organization_id,
      membership.organization_role
    FROM public.organization_memberships AS membership
    JOIN public.profiles AS profile ON profile.id = membership.user_id
    WHERE profile.organization_id = p_organization_id
      AND membership.organization_id <> p_organization_id
      AND membership.status = 'approved'
    ORDER BY membership.user_id, membership.created_at ASC, membership.organization_id ASC
  )
  UPDATE public.profiles AS profile
     SET organization_id = fallback.organization_id,
         organization_role = fallback.organization_role
    FROM fallback_memberships AS fallback
   WHERE profile.id = fallback.user_id
     AND profile.organization_id = p_organization_id;

  UPDATE public.profiles
     SET organization_id = NULL,
         organization_role = NULL
   WHERE organization_id = p_organization_id;

  -- Delete in FK order while the organization row still exists. Each delete
  -- may write a clinic audit row, which is removed after all triggers finish.
  DELETE FROM public.school_clinic_document_deliveries
   WHERE organization_id = p_organization_id;
  DELETE FROM public.school_clinic_reports
   WHERE organization_id = p_organization_id;
  DELETE FROM public.school_clinic_parent_conversations
   WHERE organization_id = p_organization_id;
  DELETE FROM public.school_clinic_child_profiles
   WHERE organization_id = p_organization_id;
  DELETE FROM public.school_clinic_child_assignments
   WHERE organization_id = p_organization_id;
  DELETE FROM public.school_clinic_goals
   WHERE organization_id = p_organization_id;
  DELETE FROM public.school_clinic_sessions
   WHERE organization_id = p_organization_id;
  DELETE FROM public.school_clinic_notes
   WHERE organization_id = p_organization_id;
  DELETE FROM public.school_clinic_observations
   WHERE organization_id = p_organization_id;
  DELETE FROM public.school_clinic_ieps
   WHERE organization_id = p_organization_id;
  DELETE FROM public.school_clinic_children
   WHERE organization_id = p_organization_id;
  DELETE FROM public.school_clinic_audit_log
   WHERE organization_id = p_organization_id;

  DELETE FROM public.organizations
   WHERE id = p_organization_id;

  INSERT INTO public.audit_log (
    admin_id, action, target_type, target_id, details
  ) VALUES (
    p_admin_id,
    'force_delete_organization',
    'organization',
    p_organization_id,
    jsonb_build_object(
      'name', v_organization_name,
      'password_reauthenticated', true
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_organization(UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_organization(UUID, UUID)
  TO service_role;
