-- Leave is an access change across three related resources. Keep the
-- membership, active assignments, and legacy active-organization pointer in
-- one transaction so a failure cannot leave them out of sync.
CREATE OR REPLACE FUNCTION public.leave_organization(
  p_user_id UUID,
  p_organization_id UUID,
  p_simulate_failure BOOLEAN DEFAULT false
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_membership public.organization_memberships%ROWTYPE;
  v_remaining_membership public.organization_memberships%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_organization_id IS NULL THEN
    RAISE EXCEPTION 'organization leave requires a user and organization';
  END IF;

  -- Serialize a leave with active-context changes for this user.
  SELECT *
    INTO v_profile
    FROM public.profiles
   WHERE id = p_user_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'profile_not_found';
  END IF;

  -- Recheck authorization inside the transaction. The route's earlier read
  -- is only a friendly error; it must not be the authority for these writes.
  SELECT *
    INTO v_membership
    FROM public.organization_memberships
   WHERE user_id = p_user_id
     AND organization_id = p_organization_id
     AND status = 'approved'
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'organization_membership_not_found';
  END IF;
  IF v_membership.organization_role = 'manager' THEN
    RAISE EXCEPTION 'organization_managers_cannot_leave';
  END IF;

  DELETE FROM public.school_clinic_child_assignments
   WHERE organization_id = p_organization_id
     AND therapist_id = p_user_id
     AND status = 'פעילה';

  -- This is used only by the integration test to force a failure after the
  -- first write. The exception proves the whole transaction is rolled back.
  IF p_simulate_failure THEN
    RAISE EXCEPTION 'simulated_organization_leave_failure';
  END IF;

  DELETE FROM public.organization_memberships
   WHERE user_id = p_user_id
     AND organization_id = p_organization_id;

  IF v_profile.organization_id = p_organization_id THEN
    SELECT *
      INTO v_remaining_membership
      FROM public.organization_memberships
     WHERE user_id = p_user_id
       AND status = 'approved'
     ORDER BY created_at ASC, organization_id ASC
     LIMIT 1;

    UPDATE public.profiles
       SET organization_id = v_remaining_membership.organization_id,
           organization_role = v_remaining_membership.organization_role
     WHERE id = p_user_id;
  END IF;

  -- A therapist leaving a non-active organization keeps the current context.
  IF v_profile.organization_id <> p_organization_id THEN
    RETURN v_profile.organization_id;
  END IF;
  RETURN v_remaining_membership.organization_id;
END;
$$;

REVOKE ALL ON FUNCTION public.leave_organization(UUID, UUID, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.leave_organization(UUID, UUID, BOOLEAN) TO service_role;