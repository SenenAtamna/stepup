CREATE TABLE IF NOT EXISTS public.organization_memberships (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  organization_role TEXT NOT NULL DEFAULT 'therapist',
  status TEXT NOT NULL DEFAULT 'approved',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  PRIMARY KEY (user_id, organization_id),
  CONSTRAINT organization_memberships_role_check
    CHECK (organization_role IN ('therapist', 'manager')),
  CONSTRAINT organization_memberships_status_check
    CHECK (status IN ('pending', 'approved', 'rejected'))
);

CREATE INDEX IF NOT EXISTS organization_memberships_organization_idx
  ON public.organization_memberships (organization_id, status);

INSERT INTO public.organization_memberships (
  user_id,
  organization_id,
  organization_role,
  status
)
SELECT
  id,
  organization_id,
  CASE WHEN organization_role = 'manager' THEN 'manager' ELSE 'therapist' END,
  'approved'
FROM public.profiles
WHERE organization_id IS NOT NULL
ON CONFLICT (user_id, organization_id) DO UPDATE
SET organization_role = EXCLUDED.organization_role,
    status = 'approved';

ALTER TABLE public.organization_memberships ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS organization_memberships_select_own
  ON public.organization_memberships;
CREATE POLICY organization_memberships_select_own
  ON public.organization_memberships
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.therapist_has_organization_membership(
  p_user_id UUID,
  p_organization_id UUID
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_memberships
    WHERE user_id = p_user_id
      AND organization_id = p_organization_id
      AND status = 'approved'
  );
$$;

REVOKE ALL ON FUNCTION public.therapist_has_organization_membership(UUID, UUID)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.therapist_has_organization_membership(UUID, UUID)
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.validate_child_organization()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.organization_id IS NOT NULL AND NOT public.therapist_has_organization_membership(
    NEW.therapist_id,
    NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'child_organization_not_allowed' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_child_for_current_user(
  p_child_id UUID,
  p_name TEXT,
  p_age INTEGER,
  p_gender TEXT DEFAULT 'זכר',
  p_organization_id UUID DEFAULT NULL
)
RETURNS SETOF public.children
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_limit INTEGER;
  v_count INTEGER;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = 'P0001';
  END IF;
  IF p_name IS NULL OR length(trim(p_name)) = 0 OR length(p_name) > 200
     OR p_age IS NULL OR p_age <= 0 OR p_age > 150 THEN
    RAISE EXCEPTION 'invalid_child' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'profile_not_found' USING ERRCODE = 'P0001';
  END IF;

  IF p_organization_id IS NOT NULL
     AND NOT public.therapist_has_organization_membership(v_user_id, p_organization_id) THEN
    RAISE EXCEPTION 'child_organization_not_allowed' USING ERRCODE = 'P0001';
  END IF;

  IF NOT v_profile.is_admin AND NOT v_profile.payment_exempt
     AND lower(coalesce(v_profile.subscription_status, '')) <> 'free'
     AND (
       lower(coalesce(v_profile.subscription_status, '')) IN ('expired', 'cancelled', 'canceled')
       OR (v_profile.subscription_expires_at IS NOT NULL
           AND v_profile.subscription_expires_at <= now())
     ) THEN
    RAISE EXCEPTION 'subscription_inactive' USING ERRCODE = 'P0001';
  END IF;

  v_limit := CASE lower(coalesce(v_profile.subscription_status, ''))
    WHEN 'small' THEN 10
    WHEN 'pro' THEN 25
    WHEN 'clinic' THEN 1000
    WHEN 'active' THEN 1000
    WHEN 'free' THEN 3
    ELSE 3
  END;

  SELECT count(*) INTO v_count
  FROM public.children
  WHERE therapist_id = v_user_id;
  IF v_count >= v_limit THEN
    RAISE EXCEPTION 'child_limit_reached' USING ERRCODE = 'P0001';
  END IF;

  RETURN QUERY
  INSERT INTO public.children (id, therapist_id, organization_id, name, age, gender)
  VALUES (
    p_child_id,
    v_user_id,
    p_organization_id,
    trim(p_name),
    p_age,
    coalesce(nullif(trim(p_gender), ''), 'זכר')
  )
  RETURNING *;
END;
$$;

REVOKE ALL ON FUNCTION public.create_child_for_current_user(UUID, TEXT, INTEGER, TEXT, UUID)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_child_for_current_user(UUID, TEXT, INTEGER, TEXT, UUID)
  TO authenticated, service_role;