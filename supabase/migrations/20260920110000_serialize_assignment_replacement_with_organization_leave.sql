-- Serialize assignment replacements with organization leave. A replacement
-- must lock each requested therapist before touching assignments and recheck
-- membership after that lock. This prevents a replacement that observed
-- membership before leave from restoring access after leave commits.
CREATE OR REPLACE FUNCTION public.replace_school_clinic_child_assignments(
  p_organization_id UUID,
  p_child_id UUID,
  p_user_id UUID,
  p_assignments JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_assignment JSONB;
  v_primary_count INTEGER;
  v_child_id UUID;
  v_assignments JSONB := COALESCE(p_assignments, '[]'::jsonb);
BEGIN
  IF jsonb_typeof(v_assignments) <> 'array' THEN
    RAISE EXCEPTION 'school clinic assignments must be an array';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM jsonb_array_elements(v_assignments) AS requested(value)
     WHERE jsonb_typeof(requested.value) <> 'object'
        OR NULLIF(requested.value->>'therapistId', '') IS NULL
        OR COALESCE(requested.value->>'role', '') NOT IN ('מובילה', 'מטפלת נוספת', 'יועצת', 'צפייה בלבד')
  ) THEN
    RAISE EXCEPTION 'school clinic assignment is invalid';
  END IF;

  SELECT count(*)
    INTO v_primary_count
    FROM jsonb_array_elements(v_assignments) AS requested(value)
   WHERE requested.value->>'role' = 'מובילה';

  IF v_primary_count > 1 THEN
    RAISE EXCEPTION 'לכל ילד/ה יכולה להיות מטפלת מובילה אחת בלבד';
  END IF;

  -- Leave locks the departing therapist profile before deleting membership
  -- and assignments. Use the same first lock here, in UUID order, so a
  -- replacement cannot pass a stale membership read and insert afterward.
  PERFORM profile.id
    FROM public.profiles AS profile
   WHERE profile.id IN (
     SELECT DISTINCT (requested.value->>'therapistId')::UUID
       FROM jsonb_array_elements(v_assignments) AS requested(value)
   )
   ORDER BY profile.id
   FOR UPDATE;

  IF EXISTS (
    SELECT 1
      FROM jsonb_array_elements(v_assignments) AS requested(value)
     WHERE NOT EXISTS (
       SELECT 1
         FROM public.organization_memberships AS membership
        WHERE membership.user_id = (requested.value->>'therapistId')::UUID
          AND membership.organization_id = p_organization_id
          AND membership.status = 'approved'
     )
  ) THEN
    RAISE EXCEPTION 'school clinic therapist is not an approved organization member';
  END IF;

  -- Lock the child before reading or changing its active assignments. The
  -- partial unique index remains a final invariant guard for direct writes.
  SELECT id
    INTO v_child_id
    FROM public.school_clinic_children
   WHERE id = p_child_id
     AND organization_id = p_organization_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'school clinic child does not belong to organization';
  END IF;

  UPDATE public.school_clinic_child_assignments AS current_assignment
     SET status = 'לא פעילה',
         end_date = CURRENT_DATE::TEXT,
         updated_at = now()
   WHERE current_assignment.organization_id = p_organization_id
     AND current_assignment.child_id = p_child_id
     AND current_assignment.status = 'פעילה'
     AND NOT EXISTS (
       SELECT 1
         FROM jsonb_array_elements(v_assignments) AS requested(value)
        WHERE requested.value->>'therapistId' = current_assignment.therapist_id::TEXT
          AND requested.value->>'role' = current_assignment.role
     );

  FOR v_assignment IN
    SELECT value
      FROM jsonb_array_elements(v_assignments)
  LOOP
    IF NOT EXISTS (
      SELECT 1
        FROM public.school_clinic_child_assignments AS current_assignment
       WHERE current_assignment.organization_id = p_organization_id
         AND current_assignment.child_id = p_child_id
         AND current_assignment.therapist_id = (v_assignment->>'therapistId')::UUID
         AND current_assignment.role = v_assignment->>'role'
         AND current_assignment.status = 'פעילה'
    ) THEN
      INSERT INTO public.school_clinic_child_assignments (
        organization_id,
        child_id,
        therapist_id,
        role,
        status,
        start_date,
        created_by
      )
      VALUES (
        p_organization_id,
        p_child_id,
        (v_assignment->>'therapistId')::UUID,
        v_assignment->>'role',
        'פעילה',
        COALESCE(NULLIF(v_assignment->>'startDate', ''), CURRENT_DATE::TEXT),
        p_user_id
      );
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.replace_school_clinic_child_assignments(UUID, UUID, UUID, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.replace_school_clinic_child_assignments(UUID, UUID, UUID, JSONB) TO service_role;