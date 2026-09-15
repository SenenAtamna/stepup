ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS join_code TEXT;

UPDATE public.organizations
SET join_code = UPPER(REPLACE(SUBSTRING(gen_random_uuid()::text, 1, 8), '-', ''))
WHERE join_code IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS organizations_join_code_key
  ON public.organizations (join_code)
  WHERE join_code IS NOT NULL;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS organization_role TEXT;

ALTER TABLE public.join_requests
  ADD COLUMN IF NOT EXISTS organization_id UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'join_requests_organization_id_fkey'
  ) THEN
    ALTER TABLE public.join_requests
      ADD CONSTRAINT join_requests_organization_id_fkey
      FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS join_requests_organization_status_idx
  ON public.join_requests (organization_id, status, created_at DESC);

ALTER TABLE public.children
  ADD COLUMN IF NOT EXISTS organization_id UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'children_organization_id_fkey'
  ) THEN
    ALTER TABLE public.children
      ADD CONSTRAINT children_organization_id_fkey
      FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS children_organization_idx
  ON public.children (organization_id);

CREATE OR REPLACE FUNCTION public.validate_child_organization()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.organization_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = NEW.therapist_id
      AND organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'child_organization_not_allowed' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS children_validate_organization ON public.children;
CREATE TRIGGER children_validate_organization
  BEFORE INSERT OR UPDATE OF organization_id, therapist_id ON public.children
  FOR EACH ROW EXECUTE FUNCTION public.validate_child_organization();

DROP FUNCTION IF EXISTS public.create_child_for_current_user(UUID, TEXT, INTEGER, TEXT);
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
     AND v_profile.organization_id IS DISTINCT FROM p_organization_id THEN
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
    ELSE 5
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

REVOKE ALL ON FUNCTION public.create_child_for_current_user(UUID, TEXT, INTEGER, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_child_for_current_user(UUID, TEXT, INTEGER, TEXT, UUID) TO authenticated, service_role;