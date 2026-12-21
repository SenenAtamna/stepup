-- Additive PWA installation metadata. Existing profile data is preserved.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS pwa_installed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS pwa_platform TEXT,
  ADD COLUMN IF NOT EXISTS pwa_last_standalone_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.profiles'::regclass
       AND conname = 'profiles_pwa_platform_valid'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_pwa_platform_valid
      CHECK (pwa_platform IS NULL OR pwa_platform IN ('ios', 'android', 'desktop'))
      NOT VALID;
  END IF;
END
$$;

ALTER TABLE public.profiles
  VALIDATE CONSTRAINT profiles_pwa_platform_valid;

CREATE OR REPLACE FUNCTION public.record_pwa_install_telemetry(
  p_user_id UUID,
  p_platform TEXT,
  p_is_standalone BOOLEAN
) RETURNS VOID
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     OR p_user_id IS NULL
     OR p_platform IS NULL
     OR p_platform NOT IN ('ios', 'android', 'desktop')
     OR p_is_standalone IS NULL THEN
    RAISE EXCEPTION 'invalid_pwa_telemetry' USING ERRCODE = '22023';
  END IF;

  UPDATE public.profiles
     SET pwa_installed_at = COALESCE(pwa_installed_at, now()),
         pwa_platform = CASE
           WHEN pwa_installed_at IS NULL OR p_is_standalone THEN p_platform
           ELSE pwa_platform
         END,
         pwa_last_standalone_at = CASE
           WHEN p_is_standalone THEN now()
           ELSE pwa_last_standalone_at
         END
   WHERE id = p_user_id;
END
$$;

REVOKE ALL ON FUNCTION public.record_pwa_install_telemetry(UUID, TEXT, BOOLEAN)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_pwa_install_telemetry(UUID, TEXT, BOOLEAN)
  TO service_role;

NOTIFY pgrst, 'reload schema';
