-- Give owners an explicit, auditable bridge from accepted legacy whole-file
-- invitations to a single active תל"א report. This never recreates a child
-- collaborator membership.

ALTER TABLE public.child_share_invitations
  ADD COLUMN IF NOT EXISTS transitioned_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS transitioned_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS transitioned_to_report_id UUID REFERENCES public.ai_reports(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS transitioned_to_report_share_id UUID REFERENCES public.report_share_invitations(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS child_share_transition_idx
  ON public.child_share_invitations (child_id, transitioned_at DESC);

CREATE OR REPLACE FUNCTION public.transition_legacy_child_share(
  p_child_share_id UUID,
  p_report_id UUID,
  p_report_share_id UUID,
  p_owner_id UUID,
  p_token_hash TEXT,
  p_expires_at TIMESTAMPTZ
)
RETURNS SETOF public.report_share_invitations
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_legacy public.child_share_invitations%ROWTYPE;
  v_report public.ai_reports%ROWTYPE;
  v_share public.report_share_invitations%ROWTYPE;
  v_owner_allowed BOOLEAN;
BEGIN
  -- All sharing lifecycle changes use the child lock before invitation locks.
  SELECT child_id INTO v_legacy.child_id
  FROM public.child_share_invitations
  WHERE id = p_child_share_id;
  IF v_legacy.child_id IS NULL THEN RETURN; END IF;
  PERFORM id FROM public.children WHERE id = v_legacy.child_id FOR UPDATE;

  SELECT * INTO v_legacy
  FROM public.child_share_invitations
  WHERE id = p_child_share_id
    AND child_id = v_legacy.child_id
  FOR UPDATE;
  IF NOT FOUND
     OR v_legacy.invited_by <> p_owner_id
     OR v_legacy.status <> 'accepted'
     OR v_legacy.accepted_by IS NULL THEN
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_owner_id
      AND (
        subscription_status IN ('active', 'trial')
        OR payment_exempt = true
        OR is_admin = true
      )
  ) INTO v_owner_allowed;
  IF NOT v_owner_allowed
     OR NOT EXISTS (
       SELECT 1 FROM public.children
       WHERE id = v_legacy.child_id AND therapist_id = p_owner_id
     ) THEN
    RETURN;
  END IF;

  -- A transition is deliberately one-way. If the owner already transitioned
  -- this historical recipient, return the linked share without creating a
  -- second active invitation.
  IF v_legacy.transitioned_to_report_share_id IS NOT NULL THEN
    SELECT * INTO v_share
    FROM public.report_share_invitations
    WHERE id = v_legacy.transitioned_to_report_share_id;
    IF FOUND THEN RETURN NEXT v_share; END IF;
    RETURN;
  END IF;

  SELECT * INTO v_report
  FROM public.ai_reports
  WHERE id = p_report_id
    AND child_id = v_legacy.child_id
    AND therapist_id = p_owner_id
    AND type = 'iep';
  IF NOT FOUND THEN RETURN; END IF;

  -- If the same report is already shared with this email, link the legacy
  -- record to that share rather than violating the active-share uniqueness
  -- constraint or sending a token that does not belong to the existing row.
  SELECT * INTO v_share
  FROM public.report_share_invitations
  WHERE report_id = p_report_id
    AND lower(recipient_email) = lower(v_legacy.recipient_email)
    AND status IN ('pending', 'accepted')
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.report_share_invitations (
      id, report_id, child_id, invited_by, recipient_email, token_hash,
      expires_at
    ) VALUES (
      p_report_share_id, p_report_id, v_legacy.child_id, p_owner_id,
      lower(v_legacy.recipient_email), p_token_hash, p_expires_at
    )
    RETURNING * INTO v_share;
  END IF;

  UPDATE public.child_share_invitations
  SET transitioned_at = now(),
      transitioned_by = p_owner_id,
      transitioned_to_report_id = p_report_id,
      transitioned_to_report_share_id = v_share.id,
      updated_at = now()
  WHERE id = v_legacy.id;

  RETURN NEXT v_share;
END;
$$;

REVOKE ALL ON FUNCTION public.transition_legacy_child_share(
  UUID, UUID, UUID, UUID, TEXT, TIMESTAMPTZ
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.transition_legacy_child_share(
  UUID, UUID, UUID, UUID, TEXT, TIMESTAMPTZ
) TO service_role;