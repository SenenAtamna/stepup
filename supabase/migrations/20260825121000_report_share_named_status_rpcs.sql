-- PostgREST resolves RPC JSON arguments by parameter name.
DROP FUNCTION IF EXISTS public.cancel_report_share_invitation(UUID,UUID);
DROP FUNCTION IF EXISTS public.revoke_report_share_invitation(UUID,UUID);

CREATE FUNCTION public.cancel_report_share_invitation(
  p_invitation_id UUID,
  p_owner_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path=public,pg_temp
AS $$
  SELECT public.change_report_share_status(
    p_invitation_id,
    p_owner_id,
    ARRAY['pending'],
    'cancelled'
  )
$$;

CREATE FUNCTION public.revoke_report_share_invitation(
  p_invitation_id UUID,
  p_owner_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path=public,pg_temp
AS $$
  SELECT public.change_report_share_status(
    p_invitation_id,
    p_owner_id,
    ARRAY['pending','accepted'],
    'revoked'
  )
$$;

REVOKE ALL ON FUNCTION public.cancel_report_share_invitation(UUID,UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.revoke_report_share_invitation(UUID,UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_report_share_invitation(UUID,UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.revoke_report_share_invitation(UUID,UUID) TO service_role;