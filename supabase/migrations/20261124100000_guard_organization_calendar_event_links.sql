CREATE OR REPLACE FUNCTION public.guard_calendar_organization_event_access()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_metadata JSONB;
  v_child_id UUID;
  v_metadata_organization_id UUID;
  v_child_organization_id UUID;
  v_child_type TEXT;
  v_actor UUID := auth.uid();
  v_is_admin BOOLEAN := false;
  v_is_manager BOOLEAN := false;
  v_is_service_role BOOLEAN :=
    coalesce(current_setting('request.jwt.claim.role', true) = 'service_role', false);
BEGIN
  IF NEW.description IS NULL
     OR left(NEW.description, length('__STEPUP_CALENDAR_EVENT_V1__:')) <> '__STEPUP_CALENDAR_EVENT_V1__:' THEN
    RETURN NEW;
  END IF;

  BEGIN
    v_metadata := substring(NEW.description FROM length('__STEPUP_CALENDAR_EVENT_V1__:') + 1)::JSONB;
    v_child_id := nullif(trim(v_metadata->>'childId'), '')::UUID;
    v_metadata_organization_id := nullif(trim(v_metadata->>'organizationId'), '')::UUID;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'organization calendar link is invalid' USING ERRCODE = '42501';
  END;
  v_child_type := v_metadata->>'childType';

  IF v_child_id IS NULL THEN
    IF v_child_type = 'organization' THEN
      RAISE EXCEPTION 'organization calendar link is incomplete' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  SELECT child.organization_id
    INTO v_child_organization_id
  FROM public.school_clinic_children AS child
  WHERE child.id = v_child_id;

  IF NOT FOUND THEN
    IF v_child_type = 'organization' THEN
      RAISE EXCEPTION 'organization calendar child is unavailable' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF v_child_type <> 'organization'
     OR v_metadata_organization_id IS DISTINCT FROM v_child_organization_id
     OR (NOT v_is_service_role AND NEW.therapist_id IS DISTINCT FROM v_actor) THEN
    RAISE EXCEPTION 'organization calendar child is not authorized' USING ERRCODE = '42501';
  END IF;

  IF v_is_service_role THEN
    RETURN NEW;
  END IF;

  SELECT coalesce(profile.is_admin, false)
    INTO v_is_admin
  FROM public.profiles AS profile
  WHERE profile.id = v_actor;

  IF NOT coalesce(v_is_admin, false) THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.organization_memberships AS membership
      WHERE membership.user_id = v_actor
        AND membership.organization_id = v_child_organization_id
        AND membership.status = 'approved'
        AND membership.organization_role = 'manager'
    ) OR (
      NOT EXISTS (
        SELECT 1
        FROM public.organization_memberships AS membership
        WHERE membership.user_id = v_actor
          AND membership.organization_id = v_child_organization_id
      )
      AND EXISTS (
        SELECT 1
        FROM public.profiles AS profile
        WHERE profile.id = v_actor
          AND profile.organization_id = v_child_organization_id
          AND profile.organization_role = 'manager'
      )
    )
    INTO v_is_manager;

    IF NOT v_is_manager AND (
      NOT EXISTS (
        SELECT 1
        FROM public.organization_memberships AS membership
        WHERE membership.user_id = v_actor
          AND membership.organization_id = v_child_organization_id
          AND membership.status = 'approved'
      )
      OR NOT EXISTS (
        SELECT 1
        FROM public.school_clinic_child_assignments AS assignment
        WHERE assignment.therapist_id = v_actor
          AND assignment.organization_id = v_child_organization_id
          AND assignment.child_id = v_child_id
          AND assignment.status = 'פעילה'
      )
    ) THEN
      RAISE EXCEPTION 'organization calendar child is not assigned to this therapist'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_calendar_organization_event_access()
  FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS calendar_organization_event_access_guard ON public.calendar_events;
CREATE TRIGGER calendar_organization_event_access_guard
  BEFORE INSERT OR UPDATE ON public.calendar_events
  FOR EACH ROW EXECUTE FUNCTION public.guard_calendar_organization_event_access();
