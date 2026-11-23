ALTER TABLE public.private_child_plan_access
  DROP CONSTRAINT private_child_plan_access_status_check,
  ADD CONSTRAINT private_child_plan_access_status_check
    CHECK (status IN ('pending', 'accepted', 'declined', 'revoked'));

ALTER TABLE public.private_child_plan_access
  ADD COLUMN declined_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.create_private_child_plan_invitation(
  p_child_id UUID,
  p_collaborator_id UUID,
  p_permission TEXT,
  p_can_review BOOLEAN DEFAULT false
) RETURNS public.private_child_plan_access
LANGUAGE plpgsql SECURITY DEFINER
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
  IF NOT FOUND THEN RAISE EXCEPTION 'private_child_access_denied' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_collaborator_id) THEN
    RAISE EXCEPTION 'private_plan_collaborator_missing' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.private_child_plan_access(
    child_id, collaborator_id, permission, can_review, status, invited_by,
    accepted_at, declined_at, revoked_at, updated_at
  ) VALUES (p_child_id, p_collaborator_id, p_permission, p_can_review, 'pending',
            auth.uid(), NULL, NULL, NULL, now())
  ON CONFLICT (child_id, collaborator_id) DO UPDATE SET
    permission = EXCLUDED.permission, can_review = EXCLUDED.can_review,
    status = 'pending', invited_by = auth.uid(), accepted_at = NULL,
    declined_at = NULL, revoked_at = NULL, updated_at = now()
  RETURNING * INTO saved;
  RETURN saved;
END;
$$;
REVOKE ALL ON FUNCTION public.create_private_child_plan_invitation(UUID, UUID, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_private_child_plan_invitation(UUID, UUID, TEXT, BOOLEAN) TO authenticated;

CREATE OR REPLACE FUNCTION public.decline_private_child_plan_invitation(p_access_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  target_child UUID;
  current_owner UUID;
  invitation public.private_child_plan_access%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT child_id INTO target_child
    FROM public.private_child_plan_access
   WHERE id = p_access_id
     AND collaborator_id = auth.uid()
     AND status = 'pending';
  IF target_child IS NULL THEN RETURN false; END IF;

  SELECT therapist_id INTO current_owner
    FROM public.children
   WHERE id = target_child AND organization_id IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  SELECT * INTO invitation
    FROM public.private_child_plan_access
   WHERE id = p_access_id
     AND collaborator_id = auth.uid()
   FOR UPDATE;
  IF NOT FOUND
     OR invitation.child_id <> target_child
     OR invitation.status <> 'pending'
     OR invitation.invited_by <> current_owner THEN
    RETURN false;
  END IF;

  UPDATE public.private_child_plan_access
     SET status = 'declined', declined_at = now(), updated_at = now()
   WHERE id = p_access_id
     AND collaborator_id = auth.uid()
     AND status = 'pending';
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.decline_private_child_plan_invitation(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decline_private_child_plan_invitation(UUID) TO authenticated;
