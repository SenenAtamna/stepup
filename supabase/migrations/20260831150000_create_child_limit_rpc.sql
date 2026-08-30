-- Atomically enforce per-subscription child limits when creating a child.
-- The API server calls this RPC instead of inserting into children directly.

REVOKE INSERT ON TABLE public.children FROM authenticated;

CREATE OR REPLACE FUNCTION public.create_child_for_current_user(
  p_child_id UUID,
  p_name TEXT,
  p_age INTEGER,
  p_gender TEXT DEFAULT 'זכר'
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

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'profile_not_found' USING ERRCODE = 'P0001';
  END IF;

  IF NOT v_profile.is_admin AND NOT v_profile.payment_exempt
     AND (
       lower(coalesce(v_profile.subscription_status, '')) IN ('expired', 'cancelled', 'canceled')
       OR (
         v_profile.subscription_expires_at IS NOT NULL
         AND v_profile.subscription_expires_at <= now()
       )
     ) THEN
    RAISE EXCEPTION 'subscription_inactive' USING ERRCODE = 'P0001';
  END IF;

  v_limit := CASE lower(coalesce(v_profile.subscription_status, ''))
    WHEN 'small' THEN 10
    WHEN 'pro' THEN 25
    WHEN 'clinic' THEN 1000
    WHEN 'active' THEN 1000
    WHEN 'trial' THEN 1
    ELSE 1
  END;

  SELECT count(*)
  INTO v_count
  FROM public.children
  WHERE therapist_id = v_user_id;

  IF v_count >= v_limit THEN
    RAISE EXCEPTION 'child_limit_reached' USING ERRCODE = 'P0001';
  END IF;

  RETURN QUERY
  INSERT INTO public.children (id, therapist_id, name, age, gender)
  VALUES (
    p_child_id,
    v_user_id,
    trim(p_name),
    p_age,
    coalesce(nullif(trim(p_gender), ''), 'זכר')
  )
  RETURNING *;
END;
$$;

REVOKE ALL ON FUNCTION public.create_child_for_current_user(UUID, TEXT, INTEGER, TEXT)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_child_for_current_user(UUID, TEXT, INTEGER, TEXT)
TO authenticated;