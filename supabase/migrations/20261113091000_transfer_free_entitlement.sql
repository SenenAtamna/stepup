-- Bring historical migration installs into parity with the current setup SQL:
-- the recipient's entitlement must use the shared helper, including free users.
CREATE OR REPLACE FUNCTION public.transfer_child_ownership(
  p_child_id UUID, p_new_owner_id UUID
)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_old_owner_id UUID := auth.uid();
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
      AND public.check_profile_subscription_allowed(p_new_owner_id)
  ) THEN RETURN false; END IF;
  PERFORM id FROM public.child_share_invitations
  WHERE child_id = p_child_id AND status = 'pending' FOR UPDATE;
  UPDATE public.child_share_invitations
  SET status = 'revoked', revoked_at = now(), updated_at = now()
  WHERE child_id = p_child_id AND status = 'pending';
  PERFORM set_config('stepup.owner_transfer_rpc', 'allowed', true);
  UPDATE public.children SET therapist_id = p_new_owner_id WHERE id = p_child_id;
  PERFORM set_config('stepup.owner_transfer_rpc', '', true);
  DELETE FROM public.child_collaborators
  WHERE child_id = p_child_id AND collaborator_id = p_new_owner_id;
  INSERT INTO public.child_collaborators(child_id, collaborator_id)
  VALUES (p_child_id, v_old_owner_id) ON CONFLICT (child_id, collaborator_id) DO NOTHING;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.transfer_child_ownership(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transfer_child_ownership(UUID, UUID) TO authenticated;
NOTIFY pgrst, 'reload schema';
