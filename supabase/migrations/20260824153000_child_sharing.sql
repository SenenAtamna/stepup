CREATE TABLE IF NOT EXISTS public.child_collaborators (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  collaborator_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT DEFAULT 'מטפל שותף',
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (child_id, collaborator_id)
);
REVOKE INSERT, UPDATE, DELETE ON TABLE public.child_collaborators FROM authenticated;
GRANT SELECT ON TABLE public.child_collaborators TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.child_collaborators TO service_role;
ALTER TABLE public.child_collaborators ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.child_share_invitations (
  id UUID PRIMARY KEY,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  invited_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  token_version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'expired', 'cancelled', 'revoked')),
  expires_at TIMESTAMPTZ NOT NULL,
  sent_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  accepted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  cancelled_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS child_share_invitations_pending_unique
  ON public.child_share_invitations (child_id, lower(recipient_email))
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS child_share_invitations_owner_idx
  ON public.child_share_invitations (child_id, invited_by, created_at DESC);
CREATE INDEX IF NOT EXISTS child_share_invitations_recipient_idx
  ON public.child_share_invitations (lower(recipient_email), status);

ALTER TABLE public.child_share_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.child_share_invitations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.child_share_invitations TO service_role;

CREATE OR REPLACE FUNCTION public.create_child_share_invitation(
  p_invitation_id UUID,
  p_child_id UUID,
  p_owner_id UUID,
  p_recipient_email TEXT,
  p_token_hash TEXT,
  p_expires_at TIMESTAMPTZ
)
RETURNS SETOF public.child_share_invitations
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_invitation public.child_share_invitations%ROWTYPE;
BEGIN
  PERFORM id FROM public.children
  WHERE id = p_child_id
  FOR UPDATE;
  IF NOT EXISTS (
    SELECT 1 FROM public.children
    WHERE id = p_child_id AND therapist_id = p_owner_id
  ) OR NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_owner_id
      AND (subscription_status IN ('active', 'trial') OR payment_exempt = true OR is_admin = true)
  ) THEN RETURN; END IF;
  SELECT * INTO v_invitation
  FROM public.child_share_invitations
  WHERE child_id = p_child_id
    AND lower(recipient_email) = lower(p_recipient_email)
    AND status = 'pending'
  FOR UPDATE;
  IF FOUND THEN
    UPDATE public.child_share_invitations
    SET token_hash = p_token_hash,
        token_version = token_version + 1,
        expires_at = p_expires_at,
        sent_at = NULL,
        updated_at = now()
    WHERE id = v_invitation.id
    RETURNING * INTO v_invitation;
  ELSE
    INSERT INTO public.child_share_invitations(
      id, child_id, invited_by, recipient_email, token_hash, expires_at
    ) VALUES (
      p_invitation_id, p_child_id, p_owner_id, lower(p_recipient_email), p_token_hash, p_expires_at
    ) RETURNING * INTO v_invitation;
  END IF;
  RETURN NEXT v_invitation;
END;
$$;
REVOKE ALL ON FUNCTION public.create_child_share_invitation(
  UUID, UUID, UUID, TEXT, TEXT, TIMESTAMPTZ
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_child_share_invitation(
  UUID, UUID, UUID, TEXT, TEXT, TIMESTAMPTZ
) TO service_role;

CREATE OR REPLACE FUNCTION public.resend_child_share_invitation(
  p_invitation_id UUID,
  p_owner_id UUID,
  p_token_hash TEXT,
  p_expires_at TIMESTAMPTZ
)
RETURNS SETOF public.child_share_invitations
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_child_id UUID;
  v_invitation public.child_share_invitations%ROWTYPE;
BEGIN
  SELECT child_id INTO v_child_id
  FROM public.child_share_invitations
  WHERE id = p_invitation_id;
  IF v_child_id IS NULL THEN RETURN; END IF;
  PERFORM id FROM public.children WHERE id = v_child_id FOR UPDATE;
  IF NOT EXISTS (
    SELECT 1 FROM public.children
    WHERE id = v_child_id AND therapist_id = p_owner_id
  ) OR NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_owner_id
      AND (subscription_status IN ('active', 'trial') OR payment_exempt = true OR is_admin = true)
  ) THEN RETURN; END IF;
  UPDATE public.child_share_invitations
  SET status = 'pending',
      token_hash = p_token_hash,
      token_version = token_version + 1,
      expires_at = p_expires_at,
      sent_at = NULL,
      cancelled_at = NULL,
      updated_at = now()
  WHERE id = p_invitation_id
    AND child_id = v_child_id
    AND invited_by = p_owner_id
    AND status IN ('pending', 'expired')
  RETURNING * INTO v_invitation;
  IF FOUND THEN RETURN NEXT v_invitation; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.resend_child_share_invitation(
  UUID, UUID, TEXT, TIMESTAMPTZ
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resend_child_share_invitation(
  UUID, UUID, TEXT, TIMESTAMPTZ
) TO service_role;

CREATE OR REPLACE FUNCTION public.cancel_child_share_invitation(
  p_invitation_id UUID,
  p_owner_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_child_id UUID;
  v_updated INTEGER;
BEGIN
  SELECT child_id INTO v_child_id
  FROM public.child_share_invitations
  WHERE id = p_invitation_id;
  IF v_child_id IS NULL THEN RETURN false; END IF;
  PERFORM id FROM public.children WHERE id = v_child_id FOR UPDATE;
  IF NOT EXISTS (
    SELECT 1 FROM public.children
    WHERE id = v_child_id AND therapist_id = p_owner_id
  ) OR NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_owner_id
      AND (subscription_status IN ('active', 'trial') OR payment_exempt = true OR is_admin = true)
  ) THEN RETURN false; END IF;
  UPDATE public.child_share_invitations
  SET status = 'cancelled', cancelled_at = now(), updated_at = now()
  WHERE id = p_invitation_id
    AND child_id = v_child_id
    AND invited_by = p_owner_id
    AND status = 'pending';
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated = 1;
END;
$$;
REVOKE ALL ON FUNCTION public.cancel_child_share_invitation(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_child_share_invitation(UUID, UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.is_child_owner(
  p_child_id UUID,
  p_user_id UUID DEFAULT auth.uid()
) RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.children
    WHERE id = p_child_id AND therapist_id = p_user_id
  );
$$;

CREATE OR REPLACE FUNCTION public.can_access_child(
  p_child_id UUID,
  p_user_id UUID DEFAULT auth.uid()
) RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.is_child_owner(p_child_id, p_user_id)
    OR EXISTS (
      SELECT 1 FROM public.child_collaborators
      WHERE child_id = p_child_id AND collaborator_id = p_user_id
    );
$$;

REVOKE ALL ON FUNCTION public.is_child_owner(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_access_child(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_child_owner(UUID, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_access_child(UUID, UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.accept_child_share(p_token_hash TEXT)
RETURNS TABLE(accepted_child_id UUID, already_accepted BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_invitation public.child_share_invitations%ROWTYPE;
  v_user_id UUID := auth.uid();
  v_email TEXT;
  v_child_id UUID;
BEGIN
  IF v_user_id IS NULL THEN RETURN; END IF;
  SELECT child_id INTO v_child_id
  FROM public.child_share_invitations
  WHERE token_hash = p_token_hash;
  IF v_child_id IS NULL THEN RETURN; END IF;
  PERFORM id FROM public.children WHERE id = v_child_id FOR UPDATE;
  IF NOT public.check_subscription_allowed() THEN RETURN; END IF;
  SELECT lower(email) INTO v_email FROM auth.users WHERE id = v_user_id;
  IF coalesce(v_email, '') = '' THEN RETURN; END IF;

  SELECT * INTO v_invitation
  FROM public.child_share_invitations
  WHERE token_hash = p_token_hash AND child_id = v_child_id
  FOR UPDATE;

  IF NOT FOUND OR lower(v_invitation.recipient_email) <> v_email THEN
    RETURN;
  END IF;

  IF v_invitation.status = 'accepted' AND v_invitation.accepted_by = v_user_id THEN
    RETURN QUERY SELECT v_invitation.child_id, true;
    RETURN;
  END IF;

  IF v_invitation.status <> 'pending' OR v_invitation.expires_at <= now() THEN
    IF v_invitation.status = 'pending' AND v_invitation.expires_at <= now() THEN
      UPDATE public.child_share_invitations
      SET status = 'expired', updated_at = now()
      WHERE id = v_invitation.id;
    END IF;
    RETURN;
  END IF;

  INSERT INTO public.child_collaborators(child_id, collaborator_id)
  VALUES (v_invitation.child_id, v_user_id)
  ON CONFLICT (child_id, collaborator_id) DO NOTHING;

  UPDATE public.child_share_invitations
  SET status = 'accepted',
      accepted_at = now(),
      accepted_by = v_user_id,
      updated_at = now()
  WHERE id = v_invitation.id;

  RETURN QUERY SELECT v_invitation.child_id, false;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_child_share(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_child_share(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.decline_child_share(p_token_hash TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_invitation public.child_share_invitations%ROWTYPE;
  v_user_id UUID := auth.uid();
  v_email TEXT;
BEGIN
  IF v_user_id IS NULL THEN RETURN false; END IF;
  SELECT lower(email) INTO v_email FROM auth.users WHERE id = v_user_id;
  IF coalesce(v_email, '') = '' THEN RETURN false; END IF;
  SELECT * INTO v_invitation
  FROM public.child_share_invitations
  WHERE token_hash = p_token_hash FOR UPDATE;
  IF NOT FOUND OR lower(v_invitation.recipient_email) <> v_email
     OR v_invitation.status <> 'pending' THEN
    RETURN false;
  END IF;
  UPDATE public.child_share_invitations
  SET status = 'cancelled', cancelled_at = now(), updated_at = now()
  WHERE id = v_invitation.id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.decline_child_share(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.decline_child_share(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.revoke_child_share(
  p_child_id UUID,
  p_collaborator_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_email TEXT;
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  PERFORM id FROM public.children WHERE id = p_child_id FOR UPDATE;
  IF NOT public.check_subscription_allowed()
     OR NOT public.is_child_owner(p_child_id) THEN RETURN false; END IF;
  SELECT lower(email) INTO v_email FROM auth.users WHERE id = p_collaborator_id;
  IF coalesce(v_email, '') = '' THEN RETURN false; END IF;
  PERFORM id FROM public.child_share_invitations
  WHERE child_id = p_child_id
    AND (accepted_by = p_collaborator_id OR lower(recipient_email) = v_email)
    AND status IN ('pending', 'accepted')
  FOR UPDATE;
  UPDATE public.child_share_invitations
  SET status = 'revoked', revoked_at = now(), updated_at = now()
  WHERE child_id = p_child_id
    AND (accepted_by = p_collaborator_id OR lower(recipient_email) = v_email)
    AND status IN ('pending', 'accepted');
  DELETE FROM public.child_collaborators
  WHERE child_id = p_child_id AND collaborator_id = p_collaborator_id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.revoke_child_share(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.revoke_child_share(UUID, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.transfer_child_ownership(
  p_child_id UUID,
  p_new_owner_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_old_owner_id UUID := auth.uid();
BEGIN
  IF v_old_owner_id IS NULL THEN RETURN false; END IF;
  PERFORM id FROM public.children WHERE id = p_child_id FOR UPDATE;
  IF NOT public.check_subscription_allowed()
     OR NOT public.is_child_owner(p_child_id) THEN RETURN false; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.child_collaborators
    WHERE child_id = p_child_id AND collaborator_id = p_new_owner_id
  ) THEN RETURN false; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_new_owner_id
      AND (subscription_status IN ('active', 'trial') OR payment_exempt = true OR is_admin = true)
  ) THEN RETURN false; END IF;
  PERFORM id FROM public.child_share_invitations
  WHERE child_id = p_child_id AND status = 'pending'
  FOR UPDATE;
  UPDATE public.child_share_invitations
  SET status = 'revoked', revoked_at = now(), updated_at = now()
  WHERE child_id = p_child_id AND status = 'pending';
  PERFORM set_config('stepup.owner_transfer_rpc', 'allowed', true);
  UPDATE public.children SET therapist_id = p_new_owner_id WHERE id = p_child_id;
  PERFORM set_config('stepup.owner_transfer_rpc', '', true);
  DELETE FROM public.child_collaborators
  WHERE child_id = p_child_id AND collaborator_id = p_new_owner_id;
  INSERT INTO public.child_collaborators(child_id, collaborator_id)
  VALUES (p_child_id, v_old_owner_id)
  ON CONFLICT (child_id, collaborator_id) DO NOTHING;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.transfer_child_ownership(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.transfer_child_ownership(UUID, UUID) TO authenticated;

DROP POLICY IF EXISTS collaborators_manage_policy ON public.child_collaborators;
DROP POLICY IF EXISTS subscription_gate_child_collaborators ON public.child_collaborators;
DROP POLICY IF EXISTS child_collaborators_select_policy ON public.child_collaborators;
DROP POLICY IF EXISTS child_collaborators_insert_policy ON public.child_collaborators;
DROP POLICY IF EXISTS child_collaborators_delete_policy ON public.child_collaborators;
CREATE POLICY child_collaborators_select_policy ON public.child_collaborators
  FOR SELECT TO authenticated
  USING (public.can_access_child(child_id));
CREATE POLICY subscription_gate_child_collaborators ON public.child_collaborators
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.check_subscription_allowed())
  WITH CHECK (public.check_subscription_allowed());

DROP POLICY IF EXISTS children_select_policy ON public.children;
DROP POLICY IF EXISTS children_update_policy ON public.children;
CREATE POLICY children_select_policy ON public.children
  FOR SELECT TO authenticated USING (public.can_access_child(id));
CREATE POLICY children_update_policy ON public.children
  FOR UPDATE TO authenticated
  USING (public.can_access_child(id))
  WITH CHECK (public.can_access_child(id));

CREATE OR REPLACE FUNCTION public.guard_child_owner_transfer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.therapist_id IS DISTINCT FROM OLD.therapist_id
     AND coalesce(current_setting('stepup.owner_transfer_rpc', true), '') <> 'allowed' THEN
    RAISE EXCEPTION 'Ownership changes require transfer_child_ownership';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_child_owner_transfer_trigger ON public.children;
CREATE TRIGGER guard_child_owner_transfer_trigger
BEFORE UPDATE ON public.children
FOR EACH ROW EXECUTE FUNCTION public.guard_child_owner_transfer();

DROP POLICY IF EXISTS sessions_select_policy ON public.sessions;
DROP POLICY IF EXISTS sessions_insert_policy ON public.sessions;
DROP POLICY IF EXISTS sessions_update_policy ON public.sessions;
DROP POLICY IF EXISTS sessions_delete_policy ON public.sessions;
DROP POLICY IF EXISTS subscription_gate_sessions ON public.sessions;
CREATE POLICY sessions_select_policy ON public.sessions
  FOR SELECT TO authenticated USING (public.can_access_child(child_id));
CREATE POLICY sessions_insert_policy ON public.sessions
  FOR INSERT TO authenticated WITH CHECK (public.can_access_child(child_id));
CREATE POLICY sessions_update_policy ON public.sessions
  FOR UPDATE TO authenticated USING (public.can_access_child(child_id))
  WITH CHECK (public.can_access_child(child_id));
CREATE POLICY sessions_delete_policy ON public.sessions
  FOR DELETE TO authenticated USING (public.can_access_child(child_id));
CREATE POLICY subscription_gate_sessions ON public.sessions
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (check_subscription_allowed()) WITH CHECK (check_subscription_allowed());

DROP POLICY IF EXISTS ai_reports_select_policy ON public.ai_reports;
DROP POLICY IF EXISTS ai_reports_insert_policy ON public.ai_reports;
DROP POLICY IF EXISTS ai_reports_update_policy ON public.ai_reports;
DROP POLICY IF EXISTS ai_reports_delete_policy ON public.ai_reports;
DROP POLICY IF EXISTS reports_select_policy ON public.ai_reports;
DROP POLICY IF EXISTS reports_insert_policy ON public.ai_reports;
DROP POLICY IF EXISTS reports_update_policy ON public.ai_reports;
DROP POLICY IF EXISTS reports_delete_policy ON public.ai_reports;
DROP POLICY IF EXISTS subscription_gate_ai_reports ON public.ai_reports;
CREATE POLICY ai_reports_select_policy ON public.ai_reports
  FOR SELECT TO authenticated USING (public.can_access_child(child_id));
CREATE POLICY ai_reports_insert_policy ON public.ai_reports
  FOR INSERT TO authenticated
  WITH CHECK (public.can_access_child(child_id) AND therapist_id = auth.uid());
CREATE POLICY ai_reports_update_policy ON public.ai_reports
  FOR UPDATE TO authenticated
  USING (therapist_id = auth.uid() OR public.is_child_owner(child_id))
  WITH CHECK (public.can_access_child(child_id));
CREATE POLICY ai_reports_delete_policy ON public.ai_reports
  FOR DELETE TO authenticated
  USING (therapist_id = auth.uid() OR public.is_child_owner(child_id));
CREATE POLICY subscription_gate_ai_reports ON public.ai_reports
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (check_subscription_allowed()) WITH CHECK (check_subscription_allowed());

DROP POLICY IF EXISTS ai_insights_select_policy ON public.ai_insights;
DROP POLICY IF EXISTS ai_insights_insert_policy ON public.ai_insights;
DROP POLICY IF EXISTS ai_insights_update_policy ON public.ai_insights;
DROP POLICY IF EXISTS ai_insights_delete_policy ON public.ai_insights;
DROP POLICY IF EXISTS insights_select_policy ON public.ai_insights;
DROP POLICY IF EXISTS insights_insert_policy ON public.ai_insights;
DROP POLICY IF EXISTS insights_update_policy ON public.ai_insights;
DROP POLICY IF EXISTS insights_delete_policy ON public.ai_insights;
DROP POLICY IF EXISTS subscription_gate_ai_insights ON public.ai_insights;
CREATE POLICY ai_insights_select_policy ON public.ai_insights
  FOR SELECT TO authenticated USING (public.can_access_child(child_id));
CREATE POLICY ai_insights_insert_policy ON public.ai_insights
  FOR INSERT TO authenticated WITH CHECK (public.can_access_child(child_id));
CREATE POLICY ai_insights_update_policy ON public.ai_insights
  FOR UPDATE TO authenticated USING (public.can_access_child(child_id))
  WITH CHECK (public.can_access_child(child_id));
CREATE POLICY ai_insights_delete_policy ON public.ai_insights
  FOR DELETE TO authenticated USING (public.can_access_child(child_id));
CREATE POLICY subscription_gate_ai_insights ON public.ai_insights
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (check_subscription_allowed()) WITH CHECK (check_subscription_allowed());

DROP POLICY IF EXISTS child_files_select_policy ON public.child_files;
DROP POLICY IF EXISTS child_files_insert_policy ON public.child_files;
DROP POLICY IF EXISTS child_files_update_policy ON public.child_files;
DROP POLICY IF EXISTS child_files_delete_policy ON public.child_files;
DROP POLICY IF EXISTS files_manage_policy ON public.child_files;
DROP POLICY IF EXISTS subscription_gate_child_files ON public.child_files;
CREATE POLICY child_files_select_policy ON public.child_files
  FOR SELECT TO authenticated USING (public.can_access_child(child_id));
CREATE POLICY child_files_insert_policy ON public.child_files
  FOR INSERT TO authenticated WITH CHECK (public.can_access_child(child_id));
CREATE POLICY child_files_update_policy ON public.child_files
  FOR UPDATE TO authenticated USING (public.can_access_child(child_id))
  WITH CHECK (public.can_access_child(child_id));
CREATE POLICY child_files_delete_policy ON public.child_files
  FOR DELETE TO authenticated USING (public.can_access_child(child_id));
CREATE POLICY subscription_gate_child_files ON public.child_files
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (check_subscription_allowed()) WITH CHECK (check_subscription_allowed());

DO $$
BEGIN
  IF to_regclass('public.yearly_goals') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS yearly_goals_select_policy ON public.yearly_goals';
    EXECUTE 'DROP POLICY IF EXISTS yearly_goals_insert_policy ON public.yearly_goals';
    EXECUTE 'DROP POLICY IF EXISTS yearly_goals_update_policy ON public.yearly_goals';
    EXECUTE 'DROP POLICY IF EXISTS yearly_goals_delete_policy ON public.yearly_goals';
    EXECUTE 'DROP POLICY IF EXISTS goals_select_policy ON public.yearly_goals';
    EXECUTE 'DROP POLICY IF EXISTS goals_insert_policy ON public.yearly_goals';
    EXECUTE 'DROP POLICY IF EXISTS goals_update_policy ON public.yearly_goals';
    EXECUTE 'DROP POLICY IF EXISTS goals_delete_policy ON public.yearly_goals';
    EXECUTE 'DROP POLICY IF EXISTS subscription_gate_yearly_goals ON public.yearly_goals';
    EXECUTE 'DROP POLICY IF EXISTS yearly_goals_manage_policy ON public.yearly_goals';
    EXECUTE 'CREATE POLICY yearly_goals_select_policy ON public.yearly_goals FOR SELECT TO authenticated USING (public.can_access_child(child_id))';
    EXECUTE 'CREATE POLICY yearly_goals_insert_policy ON public.yearly_goals FOR INSERT TO authenticated WITH CHECK (public.can_access_child(child_id))';
    EXECUTE 'CREATE POLICY yearly_goals_update_policy ON public.yearly_goals FOR UPDATE TO authenticated USING (public.can_access_child(child_id)) WITH CHECK (public.can_access_child(child_id))';
    EXECUTE 'CREATE POLICY yearly_goals_delete_policy ON public.yearly_goals FOR DELETE TO authenticated USING (public.can_access_child(child_id))';
    EXECUTE 'CREATE POLICY subscription_gate_yearly_goals ON public.yearly_goals AS RESTRICTIVE FOR ALL TO authenticated USING (check_subscription_allowed()) WITH CHECK (check_subscription_allowed())';
  END IF;
END $$;