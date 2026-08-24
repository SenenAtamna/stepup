-- Alerts are internal signals, not saved work that may be shared.
CREATE OR REPLACE FUNCTION public.create_report_share_invitation(
  p_invitation_id UUID,
  p_report_id UUID,
  p_owner_id UUID,
  p_recipient_email TEXT,
  p_token_hash TEXT,
  p_expires_at TIMESTAMPTZ
)
RETURNS SETOF public.report_share_invitations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public,pg_temp
AS $$
DECLARE
  v_child UUID;
  v_row public.report_share_invitations%ROWTYPE;
BEGIN
  SELECT child_id INTO v_child FROM public.ai_reports WHERE id=p_report_id;
  IF v_child IS NULL THEN RETURN; END IF;
  PERFORM id FROM public.children WHERE id=v_child FOR UPDATE;
  IF NOT EXISTS (
    SELECT 1
    FROM public.ai_reports r
    JOIN public.profiles p ON p.id=p_owner_id
    WHERE r.id=p_report_id
      AND r.child_id=v_child
      AND r.therapist_id=p_owner_id
      AND r.type IN ('iep','iep_archive','progress','summary')
      AND public.can_access_child(v_child,p_owner_id)
      AND (p.subscription_status IN ('active','trial') OR p.payment_exempt OR p.is_admin)
  ) THEN RETURN; END IF;
  SELECT * INTO v_row
  FROM public.report_share_invitations
  WHERE report_id=p_report_id
    AND lower(recipient_email)=lower(p_recipient_email)
    AND status='pending'
  FOR UPDATE;
  IF FOUND THEN
    UPDATE public.report_share_invitations
    SET token_hash=p_token_hash,
        token_version=token_version+1,
        expires_at=p_expires_at,
        sent_at=NULL,
        updated_at=now()
    WHERE id=v_row.id
    RETURNING * INTO v_row;
  ELSE
    BEGIN
      INSERT INTO public.report_share_invitations(
        id,report_id,child_id,invited_by,recipient_email,token_hash,expires_at
      )
      VALUES(
        p_invitation_id,p_report_id,v_child,p_owner_id,
        lower(p_recipient_email),p_token_hash,p_expires_at
      )
      RETURNING * INTO v_row;
    EXCEPTION WHEN unique_violation THEN
      RETURN;
    END;
  END IF;
  RETURN NEXT v_row;
END
$$;

CREATE OR REPLACE FUNCTION public.resend_report_share_invitation(
  p_invitation_id UUID,
  p_owner_id UUID,
  p_token_hash TEXT,
  p_expires_at TIMESTAMPTZ
)
RETURNS SETOF public.report_share_invitations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public,pg_temp
AS $$
DECLARE
  v_child UUID;
  v_row public.report_share_invitations%ROWTYPE;
BEGIN
  SELECT child_id INTO v_child
  FROM public.report_share_invitations
  WHERE id=p_invitation_id;
  IF v_child IS NULL THEN RETURN; END IF;
  PERFORM id FROM public.children WHERE id=v_child FOR UPDATE;
  SELECT * INTO v_row
  FROM public.report_share_invitations
  WHERE id=p_invitation_id AND child_id=v_child
  FOR UPDATE;
  IF NOT FOUND
     OR v_row.invited_by<>p_owner_id
     OR v_row.status NOT IN ('pending','expired')
     OR NOT EXISTS (
       SELECT 1
       FROM public.ai_reports r
       JOIN public.profiles p ON p.id=p_owner_id
       WHERE r.id=v_row.report_id
         AND r.child_id=v_child
         AND r.therapist_id=p_owner_id
         AND r.type IN ('iep','iep_archive','progress','summary')
         AND public.can_access_child(v_child,p_owner_id)
         AND (p.subscription_status IN ('active','trial') OR p.payment_exempt OR p.is_admin)
     )
  THEN RETURN; END IF;
  UPDATE public.report_share_invitations
  SET status='pending',
      token_hash=p_token_hash,
      token_version=token_version+1,
      expires_at=p_expires_at,
      sent_at=NULL,
      cancelled_at=NULL,
      updated_at=now()
  WHERE id=v_row.id
  RETURNING * INTO v_row;
  RETURN NEXT v_row;
END
$$;

CREATE OR REPLACE FUNCTION public.accept_report_share(p_token_hash TEXT)
RETURNS TABLE(share_id UUID, shared_report_id UUID, already_accepted BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public,pg_temp
AS $$
DECLARE
  v_child UUID;
  v_row public.report_share_invitations%ROWTYPE;
  v_email TEXT:=lower(coalesce((SELECT email FROM auth.users WHERE id=auth.uid()),''));
BEGIN
  IF auth.uid() IS NULL OR v_email='' THEN RETURN; END IF;
  SELECT child_id INTO v_child
  FROM public.report_share_invitations
  WHERE token_hash=p_token_hash;
  IF v_child IS NULL THEN RETURN; END IF;
  PERFORM id FROM public.children WHERE id=v_child FOR UPDATE;
  SELECT * INTO v_row
  FROM public.report_share_invitations
  WHERE token_hash=p_token_hash AND child_id=v_child
  FOR UPDATE;
  IF NOT FOUND
     OR lower(v_row.recipient_email)<>v_email
     OR NOT public.check_subscription_allowed()
     OR NOT EXISTS (
       SELECT 1
       FROM public.ai_reports
       WHERE id=v_row.report_id
         AND child_id=v_child
         AND therapist_id=v_row.invited_by
         AND type IN ('iep','iep_archive','progress','summary')
     )
     OR NOT public.can_access_child(v_child,v_row.invited_by)
  THEN RETURN; END IF;
  IF v_row.status='accepted' AND v_row.accepted_by=auth.uid() THEN
    RETURN QUERY SELECT v_row.id,v_row.report_id,true;
    RETURN;
  END IF;
  IF v_row.status<>'pending' OR v_row.expires_at<=now() THEN
    IF v_row.status='pending' THEN
      UPDATE public.report_share_invitations
      SET status='expired',updated_at=now()
      WHERE id=v_row.id;
    END IF;
    RETURN;
  END IF;
  UPDATE public.report_share_invitations
  SET status='accepted',
      accepted_by=auth.uid(),
      accepted_at=now(),
      updated_at=now()
  WHERE id=v_row.id;
  RETURN QUERY SELECT v_row.id,v_row.report_id,false;
END
$$;