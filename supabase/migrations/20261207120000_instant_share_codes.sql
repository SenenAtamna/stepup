-- One-time, authenticated share codes for exactly one saved report or one
-- private shared plan. This never grants access to the child's full profile.

ALTER TABLE public.report_share_invitations
  ALTER COLUMN recipient_email DROP NOT NULL,
  ALTER COLUMN token_hash DROP NOT NULL,
  ALTER COLUMN expires_at DROP NOT NULL,
  ADD COLUMN share_source TEXT NOT NULL DEFAULT 'email'
    CHECK (share_source IN ('email', 'instant_code')),
  ADD CONSTRAINT report_share_source_content_check CHECK (
    (
      share_source = 'email'
      AND recipient_email IS NOT NULL
      AND token_hash IS NOT NULL
      AND expires_at IS NOT NULL
    )
    OR (
      share_source = 'instant_code'
      AND recipient_email IS NULL
      AND token_hash IS NULL
      AND expires_at IS NULL
      AND accepted_by IS NOT NULL
      AND accepted_at IS NOT NULL
      AND status IN ('accepted', 'revoked')
    )
  );

CREATE OR REPLACE FUNCTION public.accept_report_share(p_token_hash TEXT)
RETURNS TABLE(share_id UUID, shared_report_id UUID, already_accepted BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_child UUID;
  v_row public.report_share_invitations%ROWTYPE;
  v_email TEXT := lower(coalesce((SELECT email FROM auth.users WHERE id = auth.uid()), ''));
BEGIN
  IF auth.uid() IS NULL OR v_email = '' THEN RETURN; END IF;
  SELECT child_id INTO v_child
    FROM public.report_share_invitations
   WHERE token_hash = p_token_hash
     AND share_source = 'email';
  IF v_child IS NULL THEN RETURN; END IF;
  PERFORM id FROM public.children WHERE id = v_child FOR UPDATE;
  SELECT * INTO v_row
    FROM public.report_share_invitations
   WHERE token_hash = p_token_hash
     AND child_id = v_child
     AND share_source = 'email'
   FOR UPDATE;
  IF NOT FOUND
     OR lower(v_row.recipient_email) <> v_email
     OR NOT public.check_subscription_allowed()
     OR NOT EXISTS (
       SELECT 1 FROM public.ai_reports
        WHERE id = v_row.report_id
          AND child_id = v_child
          AND therapist_id = v_row.invited_by
          AND type IN ('iep', 'iep_archive', 'progress', 'summary')
     )
     OR NOT public.can_access_child(v_child, v_row.invited_by) THEN
    RETURN;
  END IF;
  IF v_row.status = 'accepted' AND v_row.accepted_by = auth.uid() THEN
    RETURN QUERY SELECT v_row.id, v_row.report_id, true;
    RETURN;
  END IF;
  IF v_row.status <> 'pending' OR v_row.expires_at <= now() THEN
    IF v_row.status = 'pending' THEN
      UPDATE public.report_share_invitations
         SET status = 'expired', updated_at = now()
       WHERE id = v_row.id;
    END IF;
    RETURN;
  END IF;
  UPDATE public.report_share_invitations
     SET status = 'accepted', accepted_by = auth.uid(), accepted_at = now(), updated_at = now()
   WHERE id = v_row.id;
  RETURN QUERY SELECT v_row.id, v_row.report_id, false;
END
$$;

CREATE OR REPLACE FUNCTION public.decline_report_share(p_token_hash TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_child UUID;
  v_row public.report_share_invitations%ROWTYPE;
  v_email TEXT := lower(coalesce((SELECT email FROM auth.users WHERE id = auth.uid()), ''));
BEGIN
  IF auth.uid() IS NULL OR v_email = '' THEN RETURN false; END IF;
  SELECT child_id INTO v_child
    FROM public.report_share_invitations
   WHERE token_hash = p_token_hash
     AND share_source = 'email';
  IF v_child IS NULL THEN RETURN false; END IF;
  PERFORM id FROM public.children WHERE id = v_child FOR UPDATE;
  SELECT * INTO v_row
    FROM public.report_share_invitations
   WHERE token_hash = p_token_hash
     AND child_id = v_child
     AND share_source = 'email'
   FOR UPDATE;
  IF NOT FOUND OR v_row.status <> 'pending'
     OR lower(v_row.recipient_email) <> v_email THEN
    RETURN false;
  END IF;
  UPDATE public.report_share_invitations
     SET status = 'cancelled', cancelled_at = now(), updated_at = now()
   WHERE id = v_row.id;
  RETURN true;
END
$$;

ALTER TABLE public.private_child_plan_access
  ADD COLUMN plan_id UUID REFERENCES public.private_shared_plans(id) ON DELETE CASCADE,
  ADD COLUMN grant_source TEXT NOT NULL DEFAULT 'invitation'
    CHECK (grant_source IN ('invitation', 'instant_code'));

ALTER TABLE public.private_child_plan_access
  DROP CONSTRAINT private_child_plan_access_child_id_collaborator_id_key;

CREATE UNIQUE INDEX private_child_plan_access_child_wide_unique
  ON public.private_child_plan_access(child_id, collaborator_id)
  WHERE plan_id IS NULL;
CREATE UNIQUE INDEX private_child_plan_access_plan_unique
  ON public.private_child_plan_access(child_id, collaborator_id, plan_id)
  WHERE plan_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.create_private_child_plan_invitation(
  p_child_id UUID,
  p_collaborator_id UUID,
  p_permission TEXT,
  p_can_review BOOLEAN DEFAULT false
) RETURNS public.private_child_plan_access
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  saved public.private_child_plan_access%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR p_collaborator_id = auth.uid()
     OR p_permission NOT IN ('viewer', 'contributor')
     OR (p_can_review AND p_permission <> 'contributor') THEN
    RAISE EXCEPTION 'private_plan_invitation_invalid' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.children
   WHERE id = p_child_id AND therapist_id = auth.uid() AND organization_id IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'private_child_access_denied' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_collaborator_id) THEN
    RAISE EXCEPTION 'private_plan_collaborator_missing' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.private_child_plan_access(
    child_id, collaborator_id, plan_id, permission, can_review, status, invited_by,
    accepted_at, declined_at, revoked_at, grant_source, updated_at
  ) VALUES (
    p_child_id, p_collaborator_id, NULL, p_permission, p_can_review, 'pending', auth.uid(),
    NULL, NULL, NULL, 'invitation', now()
  )
  ON CONFLICT (child_id, collaborator_id) WHERE plan_id IS NULL
  DO UPDATE SET
    permission = EXCLUDED.permission,
    can_review = EXCLUDED.can_review,
    status = 'pending',
    invited_by = auth.uid(),
    accepted_at = NULL,
    declined_at = NULL,
    revoked_at = NULL,
    grant_source = 'invitation',
    updated_at = now()
  RETURNING * INTO saved;
  RETURN saved;
END
$$;
REVOKE ALL ON FUNCTION public.create_private_child_plan_invitation(UUID, UUID, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_private_child_plan_invitation(UUID, UUID, TEXT, BOOLEAN) TO authenticated;

-- The existing save/review RPCs perform their normal role checks. This trigger
-- adds the missing resource boundary: a code-based contributor can mutate only
-- the exact plan named by the code, never another plan for the same child.
CREATE OR REPLACE FUNCTION public.enforce_private_shared_plan_scope()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'private_plan_edit_denied' USING ERRCODE = '42501';
  END IF;
  SELECT therapist_id INTO v_owner
    FROM public.children
   WHERE id = NEW.child_id AND organization_id IS NULL;
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'private_child_not_found' USING ERRCODE = '42501';
  END IF;
  IF auth.uid() = v_owner THEN RETURN NEW; END IF;
  IF NOT EXISTS (
    SELECT 1
      FROM public.private_child_plan_access access
     WHERE access.child_id = NEW.child_id
       AND access.collaborator_id = auth.uid()
       AND access.status = 'accepted'
       AND access.permission = 'contributor'
       AND (access.plan_id IS NULL OR access.plan_id = NEW.id)
  ) THEN
    RAISE EXCEPTION 'private_plan_scope_denied' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER private_shared_plan_scope_guard
  BEFORE INSERT OR UPDATE ON public.private_shared_plans
  FOR EACH ROW EXECUTE FUNCTION public.enforce_private_shared_plan_scope();

CREATE OR REPLACE FUNCTION public.enforce_private_shared_plan_contributor_scope()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner UUID;
  v_contributor_count INTEGER;
BEGIN
  IF NEW.status NOT IN ('submitted', 'approved') THEN RETURN NEW; END IF;
  SELECT therapist_id INTO v_owner
    FROM public.children
   WHERE id = NEW.child_id AND organization_id IS NULL;
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'private_child_not_found' USING ERRCODE = '42501';
  END IF;
  SELECT count(DISTINCT contribution.contributor_id)::INTEGER
    INTO v_contributor_count
    FROM public.private_shared_plan_contributions contribution
   WHERE contribution.plan_id = NEW.id
     AND (
       contribution.contributor_id = v_owner
       OR EXISTS (
         SELECT 1 FROM public.private_child_plan_access access
          WHERE access.child_id = NEW.child_id
            AND access.collaborator_id = contribution.contributor_id
            AND access.status = 'accepted'
            AND access.permission = 'contributor'
            AND (access.plan_id IS NULL OR access.plan_id = NEW.id)
       )
     );
  IF v_contributor_count < 2 THEN
    RAISE EXCEPTION 'private_plan_two_contributors_required' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END
$$;

CREATE CONSTRAINT TRIGGER private_shared_plan_contributor_scope_guard
  AFTER INSERT OR UPDATE ON public.private_shared_plans
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.enforce_private_shared_plan_contributor_scope();

CREATE TABLE public.instant_share_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash TEXT NOT NULL UNIQUE CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  scope_type TEXT NOT NULL CHECK (scope_type IN ('report_view', 'private_shared_plan')),
  resource_id UUID NOT NULL,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('viewer', 'contributor')),
  can_review BOOLEAN NOT NULL DEFAULT false,
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '30 minutes'),
  redeemed_at TIMESTAMPTZ,
  redeemed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  revoked_at TIMESTAMPTZ,
  granted_access_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT instant_share_code_role_scope_check CHECK (
    (scope_type = 'report_view' AND role = 'viewer' AND can_review = false)
    OR (scope_type = 'private_shared_plan' AND role IN ('viewer', 'contributor')
        AND (can_review = false OR role = 'contributor'))
  ),
  CONSTRAINT instant_share_code_redemption_check CHECK (
    (redeemed_at IS NULL AND redeemed_by IS NULL AND granted_access_id IS NULL)
    OR (redeemed_at IS NOT NULL AND redeemed_by IS NOT NULL AND granted_access_id IS NOT NULL)
  ),
  CONSTRAINT instant_share_code_terminal_state_check CHECK (
    NOT (redeemed_at IS NOT NULL AND revoked_at IS NOT NULL)
  )
);
CREATE INDEX instant_share_codes_owner_resource_idx
  ON public.instant_share_codes(created_by, scope_type, resource_id, created_at DESC);
CREATE INDEX instant_share_codes_child_idx
  ON public.instant_share_codes(child_id, expires_at);
ALTER TABLE public.instant_share_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.instant_share_codes FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.instant_share_codes TO service_role;

CREATE TABLE public.instant_share_rate_limits (
  bucket_kind TEXT NOT NULL CHECK (bucket_kind IN ('user', 'ip')),
  fingerprint TEXT NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
  action TEXT NOT NULL CHECK (action IN ('create', 'preview', 'redeem')),
  window_started_at TIMESTAMPTZ NOT NULL,
  attempts INTEGER NOT NULL CHECK (attempts > 0),
  PRIMARY KEY (bucket_kind, fingerprint, action)
);
ALTER TABLE public.instant_share_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.instant_share_rate_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.instant_share_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.consume_instant_share_rate_limit(
  p_user_fingerprint TEXT,
  p_ip_fingerprint TEXT,
  p_action TEXT
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_attempts INTEGER;
  v_ip_attempts INTEGER;
  v_max_user INTEGER;
  v_max_ip INTEGER;
  v_window INTERVAL;
  v_now TIMESTAMPTZ := now();
BEGIN
  IF p_user_fingerprint !~ '^[0-9a-f]{64}$'
     OR p_ip_fingerprint !~ '^[0-9a-f]{64}$'
     OR p_action NOT IN ('create', 'preview', 'redeem') THEN
    RAISE EXCEPTION 'instant_share_rate_limit_input_invalid' USING ERRCODE = '22023';
  END IF;
  IF p_action = 'redeem' THEN
    v_max_user := 5;
    v_max_ip := 20;
    v_window := INTERVAL '15 minutes';
  ELSIF p_action = 'preview' THEN
    v_max_user := 15;
    v_max_ip := 50;
    v_window := INTERVAL '15 minutes';
  ELSE
    v_max_user := 10;
    v_max_ip := 30;
    v_window := INTERVAL '1 hour';
  END IF;

  INSERT INTO public.instant_share_rate_limits(bucket_kind, fingerprint, action, window_started_at, attempts)
  VALUES ('user', p_user_fingerprint, p_action, v_now, 1)
  ON CONFLICT (bucket_kind, fingerprint, action) DO UPDATE
    SET attempts = CASE
          WHEN instant_share_rate_limits.window_started_at <= v_now - v_window THEN 1
          ELSE instant_share_rate_limits.attempts + 1
        END,
        window_started_at = CASE
          WHEN instant_share_rate_limits.window_started_at <= v_now - v_window THEN v_now
          ELSE instant_share_rate_limits.window_started_at
        END
  RETURNING attempts INTO v_user_attempts;

  INSERT INTO public.instant_share_rate_limits(bucket_kind, fingerprint, action, window_started_at, attempts)
  VALUES ('ip', p_ip_fingerprint, p_action, v_now, 1)
  ON CONFLICT (bucket_kind, fingerprint, action) DO UPDATE
    SET attempts = CASE
          WHEN instant_share_rate_limits.window_started_at <= v_now - v_window THEN 1
          ELSE instant_share_rate_limits.attempts + 1
        END,
        window_started_at = CASE
          WHEN instant_share_rate_limits.window_started_at <= v_now - v_window THEN v_now
          ELSE instant_share_rate_limits.window_started_at
        END
  RETURNING attempts INTO v_ip_attempts;

  DELETE FROM public.instant_share_rate_limits
   WHERE window_started_at < v_now - INTERVAL '1 day';
  RETURN v_user_attempts <= v_max_user AND v_ip_attempts <= v_max_ip;
END
$$;
REVOKE ALL ON FUNCTION public.consume_instant_share_rate_limit(TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_instant_share_rate_limit(TEXT, TEXT, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.create_instant_share_code(
  p_code_hash TEXT,
  p_scope_type TEXT,
  p_resource_id UUID,
  p_child_id UUID,
  p_role TEXT,
  p_can_review BOOLEAN
) RETURNS TABLE(code_id UUID, expires_at TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_child UUID;
  v_owner UUID;
  v_organization UUID;
BEGIN
  IF auth.uid() IS NULL OR NOT public.check_subscription_allowed()
     OR p_code_hash !~ '^[0-9a-f]{64}$'
     OR p_scope_type NOT IN ('report_view', 'private_shared_plan')
     OR p_role NOT IN ('viewer', 'contributor')
     OR (p_can_review AND p_role <> 'contributor')
     OR (p_scope_type = 'report_view' AND (p_role <> 'viewer' OR p_can_review)) THEN
    RAISE EXCEPTION 'instant_share_code_invalid' USING ERRCODE = '22023';
  END IF;

  IF p_scope_type = 'report_view' THEN
    SELECT child_id INTO v_child
      FROM public.ai_reports
     WHERE id = p_resource_id
       AND therapist_id = auth.uid()
       AND type IN ('iep', 'iep_archive', 'progress', 'summary');
  ELSE
    SELECT child_id INTO v_child
      FROM public.private_shared_plans
     WHERE id = p_resource_id
       AND status <> 'archived';
  END IF;
  IF v_child IS NULL OR v_child <> p_child_id THEN RETURN; END IF;

  SELECT therapist_id, organization_id INTO v_owner, v_organization
    FROM public.children
   WHERE id = v_child
   FOR UPDATE;
  IF NOT FOUND OR v_owner <> auth.uid() OR v_organization IS NOT NULL THEN RETURN; END IF;
  IF p_scope_type = 'private_shared_plan' AND NOT EXISTS (
    SELECT 1 FROM public.private_shared_plans
     WHERE id = p_resource_id AND child_id = v_child AND status <> 'archived'
  ) THEN RETURN; END IF;
  IF p_scope_type = 'report_view' AND NOT EXISTS (
    SELECT 1 FROM public.ai_reports
     WHERE id = p_resource_id AND child_id = v_child AND therapist_id = auth.uid()
       AND type IN ('iep', 'iep_archive', 'progress', 'summary')
  ) THEN RETURN; END IF;

  RETURN QUERY
    INSERT INTO public.instant_share_codes(
      code_hash, scope_type, resource_id, child_id, role, can_review, created_by
    )
    VALUES (
      p_code_hash, p_scope_type, p_resource_id, v_child, p_role, p_can_review, auth.uid()
    )
    RETURNING id, instant_share_codes.expires_at;
END
$$;
REVOKE ALL ON FUNCTION public.create_instant_share_code(TEXT, TEXT, UUID, UUID, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_instant_share_code(TEXT, TEXT, UUID, UUID, TEXT, BOOLEAN) TO authenticated;

CREATE OR REPLACE FUNCTION public.preview_instant_share_code(p_code_hash TEXT)
RETURNS TABLE(
  code_id UUID,
  scope_type TEXT,
  resource_id UUID,
  child_id UUID,
  role TEXT,
  can_review BOOLEAN,
  expires_at TIMESTAMPTZ,
  created_by UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_code public.instant_share_codes%ROWTYPE;
  v_owner UUID;
  v_organization UUID;
BEGIN
  IF auth.uid() IS NULL OR NOT public.check_subscription_allowed()
     OR p_code_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN;
  END IF;
  SELECT * INTO v_code
    FROM public.instant_share_codes
   WHERE code_hash = p_code_hash
     AND redeemed_at IS NULL
     AND revoked_at IS NULL
     AND expires_at > now()
     AND created_by <> auth.uid();
  IF NOT FOUND THEN RETURN; END IF;
  SELECT therapist_id, organization_id INTO v_owner, v_organization
    FROM public.children
   WHERE id = v_code.child_id;
  IF NOT FOUND OR v_owner <> v_code.created_by OR v_organization IS NOT NULL THEN RETURN; END IF;
  IF v_code.scope_type = 'report_view' AND NOT EXISTS (
    SELECT 1 FROM public.ai_reports
     WHERE id = v_code.resource_id AND child_id = v_code.child_id
       AND therapist_id = v_code.created_by
       AND type IN ('iep', 'iep_archive', 'progress', 'summary')
  ) THEN RETURN; END IF;
  IF v_code.scope_type = 'private_shared_plan' AND NOT EXISTS (
    SELECT 1 FROM public.private_shared_plans
     WHERE id = v_code.resource_id AND child_id = v_code.child_id AND status <> 'archived'
  ) THEN RETURN; END IF;
  RETURN QUERY SELECT v_code.id, v_code.scope_type, v_code.resource_id, v_code.child_id,
                      v_code.role, v_code.can_review, v_code.expires_at, v_code.created_by;
END
$$;
REVOKE ALL ON FUNCTION public.preview_instant_share_code(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_instant_share_code(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.redeem_instant_share_code(p_code_hash TEXT)
RETURNS TABLE(
  scope_type TEXT,
  resource_id UUID,
  child_id UUID,
  role TEXT,
  can_review BOOLEAN,
  access_id UUID,
  redeemed_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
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

  SELECT child_id INTO v_child
    FROM public.instant_share_codes
   WHERE code_hash = p_code_hash;
  IF v_child IS NULL THEN
    RAISE EXCEPTION 'instant_share_unavailable' USING ERRCODE = 'P0002';
  END IF;
  -- Keep the same child-first lock order used by the existing sharing RPCs.
  PERFORM id FROM public.children WHERE id = v_child FOR UPDATE;
  SELECT * INTO v_code
    FROM public.instant_share_codes
   WHERE code_hash = p_code_hash AND child_id = v_child
   FOR UPDATE;
  SELECT therapist_id, organization_id INTO v_owner, v_organization
    FROM public.children
   WHERE id = v_child;
  IF NOT FOUND
     OR v_code.id IS NULL
     OR v_code.redeemed_at IS NOT NULL
     OR v_code.revoked_at IS NOT NULL
     OR v_code.expires_at <= now()
     OR v_code.created_by = auth.uid()
     OR v_owner <> v_code.created_by
     OR v_organization IS NOT NULL THEN
    RAISE EXCEPTION 'instant_share_unavailable' USING ERRCODE = 'P0002';
  END IF;

  IF v_code.scope_type = 'report_view' THEN
    IF v_code.role <> 'viewer' OR v_code.can_review OR NOT EXISTS (
      SELECT 1 FROM public.ai_reports
       WHERE id = v_code.resource_id AND child_id = v_child
         AND therapist_id = v_code.created_by
         AND type IN ('iep', 'iep_archive', 'progress', 'summary')
    ) THEN
      RAISE EXCEPTION 'instant_share_unavailable' USING ERRCODE = 'P0002';
    END IF;
    INSERT INTO public.report_share_invitations(
      id, report_id, child_id, invited_by, recipient_email, token_hash,
      share_source, status, expires_at, accepted_by, accepted_at, created_at, updated_at
    )
    VALUES (
      gen_random_uuid(), v_code.resource_id, v_child, v_code.created_by, NULL, NULL,
      'instant_code', 'accepted', NULL, auth.uid(), now(), now(), now()
    )
    RETURNING id INTO v_access_id;
  ELSIF v_code.scope_type = 'private_shared_plan' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.private_shared_plans
       WHERE id = v_code.resource_id AND child_id = v_child AND status <> 'archived'
    ) THEN
      RAISE EXCEPTION 'instant_share_unavailable' USING ERRCODE = 'P0002';
    END IF;
    INSERT INTO public.private_child_plan_access(
      child_id, collaborator_id, plan_id, permission, can_review, status, invited_by,
      accepted_at, declined_at, revoked_at, grant_source, updated_at
    )
    VALUES (
      v_child, auth.uid(), v_code.resource_id, v_code.role, v_code.can_review,
      'accepted', v_code.created_by, now(), NULL, NULL, 'instant_code', now()
    )
    ON CONFLICT (child_id, collaborator_id, plan_id) WHERE plan_id IS NOT NULL
    DO UPDATE SET
      permission = EXCLUDED.permission,
      can_review = EXCLUDED.can_review,
      status = 'accepted',
      invited_by = EXCLUDED.invited_by,
      accepted_at = now(),
      declined_at = NULL,
      revoked_at = NULL,
      grant_source = 'instant_code',
      updated_at = now()
    RETURNING id INTO v_access_id;
  ELSE
    RAISE EXCEPTION 'instant_share_unavailable' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.instant_share_codes
     SET redeemed_at = now(), redeemed_by = auth.uid(), granted_access_id = v_access_id
   WHERE id = v_code.id
   RETURNING instant_share_codes.redeemed_at INTO v_redeemed_at;
  RETURN QUERY SELECT v_code.scope_type, v_code.resource_id, v_child, v_code.role,
                      v_code.can_review, v_access_id, v_redeemed_at;
END
$$;
REVOKE ALL ON FUNCTION public.redeem_instant_share_code(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_instant_share_code(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_owner_instant_share_codes(
  p_scope_type TEXT,
  p_resource_id UUID
) RETURNS TABLE(
  id UUID,
  scope_type TEXT,
  resource_id UUID,
  child_id UUID,
  role TEXT,
  can_review BOOLEAN,
  expires_at TIMESTAMPTZ,
  redeemed_at TIMESTAMPTZ,
  redeemed_by UUID,
  revoked_at TIMESTAMPTZ,
  granted_access_id UUID,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_child UUID;
BEGIN
  IF auth.uid() IS NULL OR p_scope_type NOT IN ('report_view', 'private_shared_plan') THEN RETURN; END IF;
  IF p_scope_type = 'report_view' THEN
    SELECT child_id INTO v_child FROM public.ai_reports
     WHERE id = p_resource_id AND therapist_id = auth.uid()
       AND type IN ('iep', 'iep_archive', 'progress', 'summary');
  ELSE
    SELECT plan.child_id INTO v_child
      FROM public.private_shared_plans plan
      JOIN public.children child ON child.id = plan.child_id
     WHERE plan.id = p_resource_id AND plan.status <> 'archived'
       AND child.therapist_id = auth.uid() AND child.organization_id IS NULL;
  END IF;
  IF v_child IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.children
     WHERE id = v_child AND therapist_id = auth.uid() AND organization_id IS NULL
  ) THEN
    RAISE EXCEPTION 'instant_share_owner_required' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT code.id, code.scope_type, code.resource_id, code.child_id, code.role,
           code.can_review, code.expires_at, code.redeemed_at, code.redeemed_by,
           code.revoked_at, code.granted_access_id, code.created_at
      FROM public.instant_share_codes code
     WHERE code.created_by = auth.uid()
       AND code.scope_type = p_scope_type
       AND code.resource_id = p_resource_id
     ORDER BY code.created_at DESC;
END
$$;
REVOKE ALL ON FUNCTION public.list_owner_instant_share_codes(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_owner_instant_share_codes(TEXT, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.revoke_instant_share_code(p_code_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_child UUID;
  v_code public.instant_share_codes%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  SELECT child_id INTO v_child
    FROM public.instant_share_codes
   WHERE id = p_code_id AND created_by = auth.uid();
  IF v_child IS NULL THEN RETURN false; END IF;
  PERFORM id FROM public.children
   WHERE id = v_child AND therapist_id = auth.uid() AND organization_id IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO v_code
    FROM public.instant_share_codes
   WHERE id = p_code_id AND child_id = v_child AND created_by = auth.uid()
   FOR UPDATE;
  IF NOT FOUND OR v_code.redeemed_at IS NOT NULL OR v_code.revoked_at IS NOT NULL THEN
    RETURN false;
  END IF;
  UPDATE public.instant_share_codes SET revoked_at = now() WHERE id = p_code_id;
  RETURN FOUND;
END
$$;
REVOKE ALL ON FUNCTION public.revoke_instant_share_code(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_instant_share_code(UUID) TO authenticated;

COMMENT ON TABLE public.instant_share_codes IS
  'One-time codes for one saved report or one private shared plan. Stores only SHA-256 code hashes; never child-wide access.';
COMMENT ON COLUMN public.instant_share_codes.scope_type IS
  'Adding private_ecological_tala or another scope requires a forward migration and a dedicated authorization check.';
COMMENT ON COLUMN public.private_child_plan_access.plan_id IS
  'NULL preserves legacy child-wide private-plan grants; non-NULL limits a new code grant to one exact plan.';
