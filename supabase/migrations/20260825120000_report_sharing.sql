-- Selected ai_report sharing. Recipients never obtain table/RLS access to a child or report.
CREATE TABLE public.report_share_invitations (
  id UUID PRIMARY KEY,
  report_id UUID NOT NULL REFERENCES public.ai_reports(id) ON DELETE CASCADE,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  invited_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  token_version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','expired','cancelled','revoked')),
  expires_at TIMESTAMPTZ NOT NULL, sent_at TIMESTAMPTZ, accepted_at TIMESTAMPTZ,
  accepted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  cancelled_at TIMESTAMPTZ, revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX report_share_active_unique ON public.report_share_invitations(report_id, lower(recipient_email)) WHERE status IN ('pending','accepted');
CREATE INDEX report_share_owner_idx ON public.report_share_invitations(report_id, invited_by, created_at DESC);
CREATE INDEX report_share_recipient_idx ON public.report_share_invitations(accepted_by, status);
ALTER TABLE public.report_share_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.report_share_invitations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.report_share_invitations TO service_role;

CREATE OR REPLACE FUNCTION public.create_report_share_invitation(p_invitation_id UUID, p_report_id UUID, p_owner_id UUID, p_recipient_email TEXT, p_token_hash TEXT, p_expires_at TIMESTAMPTZ)
RETURNS SETOF public.report_share_invitations LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_child UUID; v_row public.report_share_invitations%ROWTYPE;
BEGIN
  SELECT child_id INTO v_child FROM public.ai_reports WHERE id=p_report_id;
  IF v_child IS NULL THEN RETURN; END IF;
  PERFORM id FROM public.children WHERE id=v_child FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM public.ai_reports r JOIN public.profiles p ON p.id=p_owner_id WHERE r.id=p_report_id AND r.child_id=v_child AND r.therapist_id=p_owner_id AND r.type IN ('iep','iep_archive','progress','summary') AND public.can_access_child(v_child,p_owner_id) AND (p.subscription_status IN ('active','trial') OR p.payment_exempt OR p.is_admin)) THEN RETURN; END IF;
  SELECT * INTO v_row FROM public.report_share_invitations WHERE report_id=p_report_id AND lower(recipient_email)=lower(p_recipient_email) AND status='pending' FOR UPDATE;
  IF FOUND THEN UPDATE public.report_share_invitations SET token_hash=p_token_hash,token_version=token_version+1,expires_at=p_expires_at,sent_at=NULL,updated_at=now() WHERE id=v_row.id RETURNING * INTO v_row;
  ELSE BEGIN INSERT INTO public.report_share_invitations(id,report_id,child_id,invited_by,recipient_email,token_hash,expires_at) VALUES(p_invitation_id,p_report_id,v_child,p_owner_id,lower(p_recipient_email),p_token_hash,p_expires_at) RETURNING * INTO v_row; EXCEPTION WHEN unique_violation THEN RETURN; END; END IF;
  RETURN NEXT v_row;
END $$;

CREATE OR REPLACE FUNCTION public.resend_report_share_invitation(p_invitation_id UUID,p_owner_id UUID,p_token_hash TEXT,p_expires_at TIMESTAMPTZ)
RETURNS SETOF public.report_share_invitations LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_child UUID; v_row public.report_share_invitations%ROWTYPE;
BEGIN
 SELECT child_id INTO v_child FROM public.report_share_invitations WHERE id=p_invitation_id; IF v_child IS NULL THEN RETURN; END IF;
 PERFORM id FROM public.children WHERE id=v_child FOR UPDATE;
 SELECT * INTO v_row FROM public.report_share_invitations WHERE id=p_invitation_id AND child_id=v_child FOR UPDATE;
 IF NOT FOUND OR v_row.invited_by<>p_owner_id OR v_row.status NOT IN ('pending','expired') OR NOT EXISTS(SELECT 1 FROM public.ai_reports r JOIN public.profiles p ON p.id=p_owner_id WHERE r.id=v_row.report_id AND r.child_id=v_child AND r.therapist_id=p_owner_id AND r.type IN ('iep','iep_archive','progress','summary') AND public.can_access_child(v_child,p_owner_id) AND (p.subscription_status IN ('active','trial') OR p.payment_exempt OR p.is_admin)) THEN RETURN; END IF;
 UPDATE public.report_share_invitations SET status='pending',token_hash=p_token_hash,token_version=token_version+1,expires_at=p_expires_at,sent_at=NULL,cancelled_at=NULL,updated_at=now() WHERE id=v_row.id RETURNING * INTO v_row; RETURN NEXT v_row;
END $$;

CREATE OR REPLACE FUNCTION public.change_report_share_status(p_invitation_id UUID,p_owner_id UUID,p_from TEXT[],p_to TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_child UUID; v_row public.report_share_invitations%ROWTYPE;
BEGIN
 SELECT child_id INTO v_child FROM public.report_share_invitations WHERE id=p_invitation_id; IF v_child IS NULL THEN RETURN false; END IF;
 PERFORM id FROM public.children WHERE id=v_child FOR UPDATE;
 SELECT * INTO v_row FROM public.report_share_invitations WHERE id=p_invitation_id AND child_id=v_child FOR UPDATE;
 IF NOT FOUND OR v_row.invited_by<>p_owner_id OR v_row.status<>ALL(p_from) OR NOT EXISTS(SELECT 1 FROM public.ai_reports r WHERE r.id=v_row.report_id AND r.child_id=v_child AND r.therapist_id=p_owner_id AND public.can_access_child(v_child,p_owner_id)) THEN RETURN false; END IF;
 UPDATE public.report_share_invitations SET status=p_to,cancelled_at=CASE WHEN p_to='cancelled' THEN now() ELSE cancelled_at END,revoked_at=CASE WHEN p_to='revoked' THEN now() ELSE revoked_at END,updated_at=now() WHERE id=v_row.id; RETURN true;
END $$;
CREATE OR REPLACE FUNCTION public.cancel_report_share_invitation(p_invitation_id UUID,p_owner_id UUID) RETURNS BOOLEAN LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$ SELECT public.change_report_share_status(p_invitation_id,p_owner_id,ARRAY['pending'],'cancelled') $$;
CREATE OR REPLACE FUNCTION public.revoke_report_share_invitation(p_invitation_id UUID,p_owner_id UUID) RETURNS BOOLEAN LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$ SELECT public.change_report_share_status(p_invitation_id,p_owner_id,ARRAY['pending','accepted'],'revoked') $$;

CREATE OR REPLACE FUNCTION public.accept_report_share(p_token_hash TEXT)
RETURNS TABLE(share_id UUID, shared_report_id UUID, already_accepted BOOLEAN) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_child UUID; v_row public.report_share_invitations%ROWTYPE; v_email TEXT:=lower(coalesce((SELECT email FROM auth.users WHERE id=auth.uid()),''));
BEGIN
 IF auth.uid() IS NULL OR v_email='' THEN RETURN; END IF;
 SELECT child_id INTO v_child FROM public.report_share_invitations WHERE token_hash=p_token_hash; IF v_child IS NULL THEN RETURN; END IF;
 PERFORM id FROM public.children WHERE id=v_child FOR UPDATE;
 SELECT * INTO v_row FROM public.report_share_invitations WHERE token_hash=p_token_hash AND child_id=v_child FOR UPDATE;
 IF NOT FOUND OR lower(v_row.recipient_email)<>v_email OR NOT public.check_subscription_allowed()
    OR NOT EXISTS(SELECT 1 FROM public.ai_reports WHERE id=v_row.report_id AND child_id=v_child AND therapist_id=v_row.invited_by AND type IN ('iep','iep_archive','progress','summary'))
    OR NOT public.can_access_child(v_child,v_row.invited_by) THEN RETURN; END IF;
 IF v_row.status='accepted' AND v_row.accepted_by=auth.uid() THEN RETURN QUERY SELECT v_row.id,v_row.report_id,true; RETURN; END IF;
 IF v_row.status<>'pending' OR v_row.expires_at<=now() THEN IF v_row.status='pending' THEN UPDATE public.report_share_invitations SET status='expired',updated_at=now() WHERE id=v_row.id; END IF; RETURN; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.ai_reports WHERE id=v_row.report_id AND child_id=v_child) THEN RETURN; END IF;
 UPDATE public.report_share_invitations SET status='accepted',accepted_by=auth.uid(),accepted_at=now(),updated_at=now() WHERE id=v_row.id;
 RETURN QUERY SELECT v_row.id,v_row.report_id,false;
END $$;
CREATE OR REPLACE FUNCTION public.decline_report_share(p_token_hash TEXT) RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_child UUID; v_row public.report_share_invitations%ROWTYPE; v_email TEXT:=lower(coalesce((SELECT email FROM auth.users WHERE id=auth.uid()),''));
BEGIN
 IF auth.uid() IS NULL OR v_email='' THEN RETURN false; END IF; SELECT child_id INTO v_child FROM public.report_share_invitations WHERE token_hash=p_token_hash; IF v_child IS NULL THEN RETURN false; END IF;
 PERFORM id FROM public.children WHERE id=v_child FOR UPDATE; SELECT * INTO v_row FROM public.report_share_invitations WHERE token_hash=p_token_hash AND child_id=v_child FOR UPDATE;
 IF NOT FOUND OR v_row.status<>'pending' OR lower(v_row.recipient_email)<>v_email THEN RETURN false; END IF; UPDATE public.report_share_invitations SET status='cancelled',cancelled_at=now(),updated_at=now() WHERE id=v_row.id; RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.create_report_share_invitation(UUID,UUID,UUID,TEXT,TEXT,TIMESTAMPTZ),public.resend_report_share_invitation(UUID,UUID,TEXT,TIMESTAMPTZ),public.change_report_share_status(UUID,UUID,TEXT[],TEXT),public.cancel_report_share_invitation(UUID,UUID),public.revoke_report_share_invitation(UUID,UUID),public.accept_report_share(TEXT),public.decline_report_share(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_report_share_invitation(UUID,UUID,UUID,TEXT,TEXT,TIMESTAMPTZ),public.resend_report_share_invitation(UUID,UUID,TEXT,TIMESTAMPTZ),public.cancel_report_share_invitation(UUID,UUID),public.revoke_report_share_invitation(UUID,UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.accept_report_share(TEXT),public.decline_report_share(TEXT) TO authenticated;