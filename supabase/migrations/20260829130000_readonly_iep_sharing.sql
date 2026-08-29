-- Patient-file sharing is now a read-only share of one report (the active
-- תל"א), managed by report_share_invitations. Keep old child_collaborators rows
-- for compatibility, but make them unable to expose or mutate clinical data.

CREATE OR REPLACE FUNCTION public.can_access_child(
  p_child_id UUID,
  p_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.children
    WHERE id = p_child_id
      AND therapist_id = p_user_id
  );
$$;

REVOKE ALL ON FUNCTION public.can_access_child(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_access_child(UUID, UUID) TO authenticated, service_role;

-- Pending legacy invitations can still be accepted for compatibility, but
-- acceptance must not create a new whole-file collaborator. New invitations
-- use the report-share flow for the active IEP instead.
CREATE OR REPLACE FUNCTION public.accept_child_share(p_token_hash TEXT)
RETURNS TABLE(accepted_child_id UUID, already_accepted BOOLEAN)
LANGUAGE plpgsql SECURITY DEFINER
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
  WHERE token_hash = p_token_hash AND child_id = v_child_id FOR UPDATE;
  IF NOT FOUND OR lower(v_invitation.recipient_email) <> v_email THEN RETURN; END IF;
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
  UPDATE public.child_share_invitations
  SET status = 'accepted', accepted_at = now(),
      accepted_by = v_user_id, updated_at = now()
  WHERE id = v_invitation.id;
  RETURN QUERY SELECT v_invitation.child_id, false;
END;
$$;
REVOKE ALL ON FUNCTION public.accept_child_share(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_child_share(TEXT) TO authenticated;

DROP POLICY IF EXISTS collaborators_manage_policy ON public.child_collaborators;
DROP POLICY IF EXISTS child_collaborators_select_policy ON public.child_collaborators;
DROP POLICY IF EXISTS child_collaborators_insert_policy ON public.child_collaborators;
DROP POLICY IF EXISTS child_collaborators_update_policy ON public.child_collaborators;
DROP POLICY IF EXISTS child_collaborators_delete_policy ON public.child_collaborators;
DROP POLICY IF EXISTS subscription_gate_child_collaborators ON public.child_collaborators;
CREATE POLICY child_collaborators_select_policy ON public.child_collaborators
  FOR SELECT TO authenticated
  USING (public.is_child_owner(child_id));
CREATE POLICY subscription_gate_child_collaborators ON public.child_collaborators
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.check_subscription_allowed())
  WITH CHECK (public.check_subscription_allowed());

DROP POLICY IF EXISTS children_select_policy ON public.children;
DROP POLICY IF EXISTS children_update_policy ON public.children;
DROP POLICY IF EXISTS children_insert_policy ON public.children;
DROP POLICY IF EXISTS children_delete_policy ON public.children;
DROP POLICY IF EXISTS children_manage_policy ON public.children;
CREATE POLICY children_select_policy ON public.children
  FOR SELECT TO authenticated
  USING (public.is_child_owner(id));
CREATE POLICY children_insert_policy ON public.children
  FOR INSERT TO authenticated
  WITH CHECK (therapist_id = auth.uid());
CREATE POLICY children_update_policy ON public.children
  FOR UPDATE TO authenticated
  USING (public.is_child_owner(id))
  WITH CHECK (public.is_child_owner(id));
CREATE POLICY children_delete_policy ON public.children
  FOR DELETE TO authenticated
  USING (public.is_child_owner(id));

DROP POLICY IF EXISTS sessions_select_policy ON public.sessions;
DROP POLICY IF EXISTS sessions_insert_policy ON public.sessions;
DROP POLICY IF EXISTS sessions_update_policy ON public.sessions;
DROP POLICY IF EXISTS sessions_delete_policy ON public.sessions;
DROP POLICY IF EXISTS subscription_gate_sessions ON public.sessions;
CREATE POLICY sessions_select_policy ON public.sessions
  FOR SELECT TO authenticated
  USING (
    public.is_child_owner(child_id)
    OR (
      is_locked = true
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid() AND p.is_admin = true
      )
    )
  );
CREATE POLICY sessions_insert_policy ON public.sessions
  FOR INSERT TO authenticated
  WITH CHECK (public.is_child_owner(child_id));
CREATE POLICY sessions_update_policy ON public.sessions
  FOR UPDATE TO authenticated
  USING (public.is_child_owner(child_id))
  WITH CHECK (public.is_child_owner(child_id));
CREATE POLICY sessions_delete_policy ON public.sessions
  FOR DELETE TO authenticated
  USING (public.is_child_owner(child_id));
CREATE POLICY subscription_gate_sessions ON public.sessions
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.check_subscription_allowed())
  WITH CHECK (public.check_subscription_allowed());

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
  FOR SELECT TO authenticated
  USING (public.is_child_owner(child_id));
CREATE POLICY ai_reports_insert_policy ON public.ai_reports
  FOR INSERT TO authenticated
  WITH CHECK (public.is_child_owner(child_id) AND therapist_id = auth.uid());
CREATE POLICY ai_reports_update_policy ON public.ai_reports
  FOR UPDATE TO authenticated
  USING (public.is_child_owner(child_id))
  WITH CHECK (public.is_child_owner(child_id));
CREATE POLICY ai_reports_delete_policy ON public.ai_reports
  FOR DELETE TO authenticated
  USING (public.is_child_owner(child_id));
CREATE POLICY subscription_gate_ai_reports ON public.ai_reports
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.check_subscription_allowed())
  WITH CHECK (public.check_subscription_allowed());

DROP POLICY IF EXISTS child_files_select_policy ON public.child_files;
DROP POLICY IF EXISTS child_files_insert_policy ON public.child_files;
DROP POLICY IF EXISTS child_files_update_policy ON public.child_files;
DROP POLICY IF EXISTS child_files_delete_policy ON public.child_files;
DROP POLICY IF EXISTS files_manage_policy ON public.child_files;
DROP POLICY IF EXISTS subscription_gate_child_files ON public.child_files;
CREATE POLICY child_files_select_policy ON public.child_files
  FOR SELECT TO authenticated
  USING (public.is_child_owner(child_id));
CREATE POLICY child_files_insert_policy ON public.child_files
  FOR INSERT TO authenticated
  WITH CHECK (public.is_child_owner(child_id));
CREATE POLICY child_files_update_policy ON public.child_files
  FOR UPDATE TO authenticated
  USING (public.is_child_owner(child_id))
  WITH CHECK (public.is_child_owner(child_id));
CREATE POLICY child_files_delete_policy ON public.child_files
  FOR DELETE TO authenticated
  USING (public.is_child_owner(child_id));
CREATE POLICY subscription_gate_child_files ON public.child_files
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.check_subscription_allowed())
  WITH CHECK (public.check_subscription_allowed());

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
    EXECUTE 'CREATE POLICY yearly_goals_select_policy ON public.yearly_goals FOR SELECT TO authenticated USING (public.is_child_owner(child_id))';
    EXECUTE 'CREATE POLICY yearly_goals_insert_policy ON public.yearly_goals FOR INSERT TO authenticated WITH CHECK (public.is_child_owner(child_id))';
    EXECUTE 'CREATE POLICY yearly_goals_update_policy ON public.yearly_goals FOR UPDATE TO authenticated USING (public.is_child_owner(child_id)) WITH CHECK (public.is_child_owner(child_id))';
    EXECUTE 'CREATE POLICY yearly_goals_delete_policy ON public.yearly_goals FOR DELETE TO authenticated USING (public.is_child_owner(child_id))';
    EXECUTE 'CREATE POLICY subscription_gate_yearly_goals ON public.yearly_goals AS RESTRICTIVE FOR ALL TO authenticated USING (public.check_subscription_allowed()) WITH CHECK (public.check_subscription_allowed())';
  END IF;
  IF to_regclass('public.ai_insights') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS ai_insights_select_policy ON public.ai_insights';
    EXECUTE 'DROP POLICY IF EXISTS ai_insights_insert_policy ON public.ai_insights';
    EXECUTE 'DROP POLICY IF EXISTS ai_insights_update_policy ON public.ai_insights';
    EXECUTE 'DROP POLICY IF EXISTS ai_insights_delete_policy ON public.ai_insights';
    EXECUTE 'DROP POLICY IF EXISTS insights_select_policy ON public.ai_insights';
    EXECUTE 'DROP POLICY IF EXISTS insights_insert_policy ON public.ai_insights';
    EXECUTE 'DROP POLICY IF EXISTS insights_update_policy ON public.ai_insights';
    EXECUTE 'DROP POLICY IF EXISTS insights_delete_policy ON public.ai_insights';
    EXECUTE 'CREATE POLICY ai_insights_select_policy ON public.ai_insights FOR SELECT TO authenticated USING (public.is_child_owner(child_id))';
    EXECUTE 'CREATE POLICY ai_insights_insert_policy ON public.ai_insights FOR INSERT TO authenticated WITH CHECK (public.is_child_owner(child_id))';
    EXECUTE 'CREATE POLICY ai_insights_update_policy ON public.ai_insights FOR UPDATE TO authenticated USING (public.is_child_owner(child_id)) WITH CHECK (public.is_child_owner(child_id))';
    EXECUTE 'CREATE POLICY ai_insights_delete_policy ON public.ai_insights FOR DELETE TO authenticated USING (public.is_child_owner(child_id))';
  END IF;
  IF to_regclass('public.session_preparations') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS session_preparations_select_policy ON public.session_preparations';
    EXECUTE 'DROP POLICY IF EXISTS session_preparations_insert_policy ON public.session_preparations';
    EXECUTE 'DROP POLICY IF EXISTS session_preparations_update_policy ON public.session_preparations';
    EXECUTE 'CREATE POLICY session_preparations_select_policy ON public.session_preparations FOR SELECT TO authenticated USING (public.is_child_owner(child_id))';
    EXECUTE 'CREATE POLICY session_preparations_insert_policy ON public.session_preparations FOR INSERT TO authenticated WITH CHECK (public.is_child_owner(child_id))';
    EXECUTE 'CREATE POLICY session_preparations_update_policy ON public.session_preparations FOR UPDATE TO authenticated USING (public.is_child_owner(child_id)) WITH CHECK (public.is_child_owner(child_id))';
  END IF;
END
$$;