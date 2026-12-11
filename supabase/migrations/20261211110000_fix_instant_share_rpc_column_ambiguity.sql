-- Existing RPC output-column names overlap with columns selected from tables.
-- Resolve SQL references to table columns consistently instead of PL/pgSQL
-- output variables.

CREATE OR REPLACE FUNCTION public.preview_instant_share_code(p_code_hash TEXT)
RETURNS TABLE(
  code_id UUID, scope_type TEXT, resource_id UUID, child_id UUID, role TEXT,
  can_review BOOLEAN, expires_at TIMESTAMPTZ, created_by UUID
)
LANGUAGE PLPGSQL SECURITY DEFINER SET search_path = public, pg_temp AS $$
#variable_conflict use_column
DECLARE
  v_code public.instant_share_codes%ROWTYPE;
  v_owner UUID;
  v_organization UUID;
BEGIN
  IF auth.uid() IS NULL OR NOT public.check_subscription_allowed()
     OR p_code_hash !~ '^[0-9a-f]{64}$' THEN RETURN; END IF;
  SELECT * INTO v_code FROM public.instant_share_codes
   WHERE code_hash = p_code_hash AND redeemed_at IS NULL AND revoked_at IS NULL
     AND expires_at > now() AND created_by <> auth.uid();
  IF NOT FOUND THEN RETURN; END IF;
  SELECT therapist_id, organization_id INTO v_owner, v_organization
    FROM public.children WHERE id = v_code.child_id;
  IF NOT FOUND OR v_owner <> v_code.created_by OR v_organization IS NOT NULL THEN RETURN; END IF;
  IF v_code.scope_type = 'report_view' AND NOT EXISTS (
    SELECT 1 FROM public.ai_reports
     WHERE id = v_code.resource_id AND child_id = v_code.child_id
       AND therapist_id = v_code.created_by AND type IN ('iep', 'iep_archive', 'progress', 'summary')
  ) THEN RETURN; END IF;
  IF v_code.scope_type = 'private_shared_plan' AND NOT EXISTS (
    SELECT 1 FROM public.private_shared_plans
     WHERE id = v_code.resource_id AND child_id = v_code.child_id AND status <> 'archived'
  ) THEN RETURN; END IF;
  IF v_code.scope_type = 'private_ecological_tala' AND (
    v_code.resource_id <> v_code.child_id
    OR NOT EXISTS (
      SELECT 1 FROM public.children
       WHERE id = v_code.child_id AND therapist_id = v_code.created_by AND organization_id IS NULL
    )
  ) THEN RETURN; END IF;
  RETURN QUERY SELECT v_code.id, v_code.scope_type, v_code.resource_id, v_code.child_id,
    v_code.role, v_code.can_review, v_code.expires_at, v_code.created_by;
END
$$;
REVOKE ALL ON FUNCTION public.preview_instant_share_code(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_instant_share_code(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.redeem_instant_share_code(p_code_hash TEXT)
RETURNS TABLE(
  scope_type TEXT, resource_id UUID, child_id UUID, role TEXT, can_review BOOLEAN,
  access_id UUID, redeemed_at TIMESTAMPTZ
)
LANGUAGE PLPGSQL SECURITY DEFINER SET search_path = public, pg_temp AS $$
#variable_conflict use_column
DECLARE
  v_child UUID;
  v_owner UUID;
  v_organization UUID;
  v_code public.instant_share_codes%ROWTYPE;
  v_access_id UUID;
  v_redeemed_at TIMESTAMPTZ;
BEGIN
  IF auth.uid() IS NULL OR NOT public.check_subscription_allowed()
     OR p_code_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'instant_share_unavailable' USING ERRCODE = '22023';
  END IF;
  SELECT instant_share_codes.child_id INTO v_child
    FROM public.instant_share_codes WHERE code_hash = p_code_hash;
  IF v_child IS NULL THEN RAISE EXCEPTION 'instant_share_unavailable' USING ERRCODE = 'P0002'; END IF;
  PERFORM id FROM public.children WHERE id = v_child FOR UPDATE;
  SELECT * INTO v_code FROM public.instant_share_codes
   WHERE code_hash = p_code_hash AND instant_share_codes.child_id = v_child FOR UPDATE;
  SELECT therapist_id, organization_id INTO v_owner, v_organization
    FROM public.children WHERE id = v_child;
  IF NOT FOUND OR v_code.id IS NULL OR v_code.redeemed_at IS NOT NULL
     OR v_code.revoked_at IS NOT NULL OR v_code.expires_at <= now()
     OR v_code.created_by = auth.uid() OR v_owner <> v_code.created_by
     OR v_organization IS NOT NULL THEN
    RAISE EXCEPTION 'instant_share_unavailable' USING ERRCODE = 'P0002';
  END IF;

  IF v_code.scope_type = 'report_view' THEN
    IF v_code.role <> 'viewer' OR v_code.can_review OR NOT EXISTS (
      SELECT 1 FROM public.ai_reports
       WHERE id = v_code.resource_id AND child_id = v_child
         AND therapist_id = v_code.created_by AND type IN ('iep', 'iep_archive', 'progress', 'summary')
    ) THEN RAISE EXCEPTION 'instant_share_unavailable' USING ERRCODE = 'P0002'; END IF;
    INSERT INTO public.report_share_invitations(
      id, report_id, child_id, invited_by, recipient_email, token_hash, share_source,
      status, expires_at, accepted_by, accepted_at, created_at, updated_at
    ) VALUES (
      gen_random_uuid(), v_code.resource_id, v_child, v_code.created_by, NULL, NULL,
      'instant_code', 'accepted', NULL, auth.uid(), now(), now(), now()
    ) RETURNING id INTO v_access_id;
  ELSIF v_code.scope_type = 'private_shared_plan' THEN
    IF NOT EXISTS (SELECT 1 FROM public.private_shared_plans
      WHERE id = v_code.resource_id AND child_id = v_child AND status <> 'archived') THEN
      RAISE EXCEPTION 'instant_share_unavailable' USING ERRCODE = 'P0002';
    END IF;
    INSERT INTO public.private_child_plan_access(
      child_id, collaborator_id, plan_id, permission, can_review, status, invited_by,
      accepted_at, declined_at, revoked_at, grant_source, updated_at
    ) VALUES (
      v_child, auth.uid(), v_code.resource_id, v_code.role, v_code.can_review,
      'accepted', v_code.created_by, now(), NULL, NULL, 'instant_code', now()
    )
    ON CONFLICT (child_id, collaborator_id, plan_id) WHERE plan_id IS NOT NULL
    DO UPDATE SET permission = EXCLUDED.permission, can_review = EXCLUDED.can_review,
      status = 'accepted', invited_by = EXCLUDED.invited_by, accepted_at = now(),
      declined_at = NULL, revoked_at = NULL, grant_source = 'instant_code', updated_at = now()
    RETURNING id INTO v_access_id;
  ELSIF v_code.scope_type = 'private_ecological_tala' THEN
    IF v_code.resource_id <> v_child OR v_code.can_review
       OR v_code.role NOT IN ('viewer', 'contributor') THEN
      RAISE EXCEPTION 'instant_share_unavailable' USING ERRCODE = 'P0002';
    END IF;
    INSERT INTO public.private_ecological_access(child_id, user_id, role, status, granted_by)
    VALUES (v_child, auth.uid(), v_code.role, 'accepted', v_code.created_by)
    ON CONFLICT (child_id, user_id)
    DO UPDATE SET role = EXCLUDED.role, status = 'accepted',
      granted_by = EXCLUDED.granted_by, created_at = now(), revoked_at = NULL
    RETURNING id INTO v_access_id;
  ELSE
    RAISE EXCEPTION 'instant_share_unavailable' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.instant_share_codes
     SET redeemed_at = now(), redeemed_by = auth.uid(), granted_access_id = v_access_id
   WHERE id = v_code.id
   RETURNING instant_share_codes.redeemed_at INTO v_redeemed_at;
  RETURN QUERY SELECT v_code.scope_type, v_code.resource_id, v_child,
    v_code.role, v_code.can_review, v_access_id, v_redeemed_at;
END
$$;
REVOKE ALL ON FUNCTION public.redeem_instant_share_code(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_instant_share_code(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_owner_instant_share_codes(p_scope_type TEXT, p_resource_id UUID)
RETURNS TABLE(
  id UUID, scope_type TEXT, resource_id UUID, child_id UUID, role TEXT, can_review BOOLEAN,
  expires_at TIMESTAMPTZ, redeemed_at TIMESTAMPTZ, redeemed_by UUID, revoked_at TIMESTAMPTZ,
  granted_access_id UUID, created_at TIMESTAMPTZ
)
LANGUAGE PLPGSQL SECURITY DEFINER SET search_path = public, pg_temp AS $$
#variable_conflict use_column
DECLARE
  v_child UUID;
BEGIN
  IF auth.uid() IS NULL OR p_scope_type NOT IN ('report_view', 'private_shared_plan', 'private_ecological_tala') THEN RETURN; END IF;
  IF p_scope_type = 'report_view' THEN
    SELECT child_id INTO v_child FROM public.ai_reports
     WHERE id = p_resource_id AND therapist_id = auth.uid()
       AND type IN ('iep', 'iep_archive', 'progress', 'summary');
  ELSIF p_scope_type = 'private_shared_plan' THEN
    SELECT plan.child_id INTO v_child
      FROM public.private_shared_plans plan JOIN public.children child ON child.id = plan.child_id
     WHERE plan.id = p_resource_id AND plan.status <> 'archived'
       AND child.therapist_id = auth.uid() AND child.organization_id IS NULL;
  ELSE
    v_child := p_resource_id;
  END IF;
  IF v_child IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.children WHERE id = v_child
      AND therapist_id = auth.uid() AND organization_id IS NULL
  ) THEN RAISE EXCEPTION 'instant_share_owner_required' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT code.id, code.scope_type, code.resource_id, code.child_id, code.role,
      code.can_review, code.expires_at, code.redeemed_at, code.redeemed_by, code.revoked_at,
      code.granted_access_id, code.created_at
    FROM public.instant_share_codes code
   WHERE code.created_by = auth.uid() AND code.scope_type = p_scope_type
     AND code.resource_id = p_resource_id
   ORDER BY code.created_at DESC;
END
$$;
REVOKE ALL ON FUNCTION public.list_owner_instant_share_codes(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_owner_instant_share_codes(TEXT, UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
