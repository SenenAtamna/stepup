-- Permanent free accounts are entitled to use the dashboard and the
-- three-patient allowance. Keep the restrictive RLS gate aligned with the
-- child-creation RPC and the generated SQL setup.

CREATE OR REPLACE FUNCTION public.check_profile_subscription_allowed(
  p_user_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = p_user_id
      AND (
        p.payment_exempt = true
        OR p.is_admin = true
        OR lower(coalesce(p.subscription_status, '')) = 'free'
        OR (
          lower(coalesce(p.subscription_status, '')) IN ('active', 'trial')
          AND (
            p.subscription_expires_at IS NULL
            OR p.subscription_expires_at > now()
          )
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.check_profile_subscription_allowed(UUID) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.check_subscription_allowed()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.check_profile_subscription_allowed(auth.uid());
$$;

REVOKE ALL ON FUNCTION public.check_subscription_allowed() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_subscription_allowed() TO authenticated;