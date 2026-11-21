-- Pricing catalog and institution-managed seat licenses.
-- This migration is additive and intentionally does not alter profiles,
-- Auth ban_duration, clinical records, or existing organization memberships.

INSERT INTO public.system_settings (key, value, updated_at)
VALUES ('public_pricing_visible', 'false', now())
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.pricing_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  plan_type TEXT NOT NULL
    CHECK (plan_type IN ('personal', 'team', 'institutional')),
  price_incl_vat NUMERIC(10, 2) NOT NULL DEFAULT 0
    CHECK (price_incl_vat >= 0),
  billing_cycle TEXT NOT NULL
    CHECK (billing_cycle IN ('monthly', 'annual')),
  max_seats INTEGER CHECK (max_seats IS NULL OR max_seats > 0),
  max_children INTEGER CHECK (max_children IS NULL OR max_children > 0),
  features JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(features) = 'array'),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pricing_plans_active_type_idx
  ON public.pricing_plans (is_active, plan_type, billing_cycle);

CREATE TABLE IF NOT EXISTS public.institutional_licenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL
    REFERENCES public.organizations(id) ON DELETE RESTRICT,
  institution_identifier TEXT,
  plan_id UUID NOT NULL REFERENCES public.pricing_plans(id) ON DELETE RESTRICT,
  seat_limit INTEGER NOT NULL CHECK (seat_limit > 0),
  starts_at DATE NOT NULL DEFAULT CURRENT_DATE,
  expires_at DATE,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'trial', 'expired', 'suspended')),
  dpa_accepted_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (expires_at IS NULL OR expires_at >= starts_at)
);

CREATE INDEX IF NOT EXISTS institutional_licenses_org_status_idx
  ON public.institutional_licenses (organization_id, status, expires_at);

CREATE INDEX IF NOT EXISTS institutional_licenses_plan_idx
  ON public.institutional_licenses (plan_id, status);

CREATE TABLE IF NOT EXISTS public.organization_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL
    REFERENCES public.organizations(id) ON DELETE CASCADE,
  license_id UUID NOT NULL
    REFERENCES public.institutional_licenses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member'
    CHECK (role IN ('org_admin', 'member')),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'removed')),
  added_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (license_id, user_id)
);

CREATE INDEX IF NOT EXISTS organization_members_org_status_idx
  ON public.organization_members (organization_id, status, role);

CREATE INDEX IF NOT EXISTS organization_members_user_status_idx
  ON public.organization_members (user_id, status, organization_id);

COMMENT ON TABLE public.organization_members IS
  'Institutional license seat assignments only; does not grant organization workspace membership or clinical-data access.';

CREATE TABLE IF NOT EXISTS public.subscription_cancellation_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  request_type TEXT NOT NULL
    CHECK (request_type IN ('subscription', 'transaction')),
  details TEXT CHECK (details IS NULL OR length(details) <= 2000),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'completed', 'rejected', 'withdrawn')),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ,
  resolved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  admin_notes TEXT CHECK (admin_notes IS NULL OR length(admin_notes) <= 4000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS subscription_cancellation_requests_user_status_idx
  ON public.subscription_cancellation_requests (user_id, status, requested_at DESC);

CREATE INDEX IF NOT EXISTS subscription_cancellation_requests_status_idx
  ON public.subscription_cancellation_requests (status, requested_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS subscription_cancellation_one_open_request_per_type_idx
  ON public.subscription_cancellation_requests (user_id, request_type)
  WHERE user_id IS NOT NULL AND status IN ('pending', 'processing');

-- The server performs authorization before any write. No browser role can
-- read or mutate the catalog, memberships, or cancellation queue directly.
ALTER TABLE public.pricing_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institutional_licenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_cancellation_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.pricing_plans FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.institutional_licenses FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.organization_members FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.subscription_cancellation_requests FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON TABLE public.pricing_plans TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.institutional_licenses TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.organization_members TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.subscription_cancellation_requests TO service_role;

-- Serialize seat allocation so concurrent admin requests cannot exceed the
-- configured limit. Membership here is a billing/license assignment only; it
-- does not grant organization workspace access.
CREATE OR REPLACE FUNCTION public.admin_add_institutional_license_member(
  p_license_id UUID,
  p_user_id UUID,
  p_role TEXT,
  p_added_by UUID
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_license public.institutional_licenses%ROWTYPE;
  v_plan_active BOOLEAN;
  v_plan_max_seats INTEGER;
  v_already_active BOOLEAN;
  v_active_seats INTEGER;
BEGIN
  IF p_role NOT IN ('org_admin', 'member') THEN
    RAISE EXCEPTION 'invalid_member_role' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_license
  FROM public.institutional_licenses
  WHERE id = p_license_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'license_not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT is_active, max_seats INTO v_plan_active, v_plan_max_seats
  FROM public.pricing_plans
  WHERE id = v_license.plan_id
    AND plan_type = 'institutional';
  IF NOT FOUND OR v_plan_active IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'license_plan_inactive' USING ERRCODE = 'P0001';
  END IF;
  IF v_plan_max_seats IS NOT NULL AND v_license.seat_limit > v_plan_max_seats THEN
    RAISE EXCEPTION 'license_exceeds_plan_seats' USING ERRCODE = 'P0001';
  END IF;
  IF v_license.status NOT IN ('active', 'trial')
     OR v_license.starts_at > CURRENT_DATE
     OR (v_license.expires_at IS NOT NULL AND v_license.expires_at < CURRENT_DATE) THEN
    RAISE EXCEPTION 'license_inactive' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id) THEN
    RAISE EXCEPTION 'user_not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.organization_members
    WHERE license_id = p_license_id
      AND user_id = p_user_id
      AND status = 'active'
  ) INTO v_already_active;

  SELECT count(*)::INTEGER INTO v_active_seats
  FROM public.organization_members
  WHERE license_id = p_license_id
    AND status = 'active';

  IF NOT v_already_active AND v_active_seats >= v_license.seat_limit THEN
    RAISE EXCEPTION 'license_seat_limit_reached' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.organization_members (
    organization_id, license_id, user_id, role, status, added_by, updated_at
  )
  VALUES (
    v_license.organization_id, p_license_id, p_user_id, p_role, 'active', p_added_by, now()
  )
  ON CONFLICT (license_id, user_id) DO UPDATE SET
    role = EXCLUDED.role,
    status = 'active',
    added_by = EXCLUDED.added_by,
    updated_at = now();

  SELECT count(*)::INTEGER INTO v_active_seats
  FROM public.organization_members
  WHERE license_id = p_license_id
    AND status = 'active';
  RETURN v_active_seats;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_add_institutional_license_member(UUID, UUID, TEXT, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_add_institutional_license_member(UUID, UUID, TEXT, UUID)
  TO service_role;

CREATE OR REPLACE FUNCTION public.admin_update_institutional_license(
  p_license_id UUID,
  p_institution_identifier TEXT,
  p_plan_id UUID,
  p_seat_limit INTEGER,
  p_starts_at DATE,
  p_expires_at DATE,
  p_status TEXT,
  p_dpa_accepted BOOLEAN,
  p_updated_by UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_license public.institutional_licenses%ROWTYPE;
  v_plan public.pricing_plans%ROWTYPE;
  v_active_seats INTEGER;
BEGIN
  IF p_seat_limit IS NULL OR p_seat_limit < 1
     OR p_status NOT IN ('active', 'trial', 'expired', 'suspended')
     OR p_starts_at IS NULL
     OR length(coalesce(p_institution_identifier, '')) > 120
     OR (p_expires_at IS NOT NULL AND p_expires_at < p_starts_at) THEN
    RAISE EXCEPTION 'invalid_license_update' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_license
  FROM public.institutional_licenses
  WHERE id = p_license_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'license_not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_plan
  FROM public.pricing_plans
  WHERE id = p_plan_id
    AND plan_type = 'institutional'
    AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'license_plan_inactive' USING ERRCODE = 'P0001';
  END IF;
  IF v_plan.max_seats IS NOT NULL AND p_seat_limit > v_plan.max_seats THEN
    RAISE EXCEPTION 'license_exceeds_plan_seats' USING ERRCODE = '22023';
  END IF;

  SELECT count(*)::INTEGER INTO v_active_seats
  FROM public.organization_members
  WHERE license_id = p_license_id
    AND status = 'active';
  IF v_active_seats > p_seat_limit THEN
    RAISE EXCEPTION 'license_seat_limit_below_usage' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.institutional_licenses
  SET institution_identifier = nullif(trim(p_institution_identifier), ''),
      plan_id = p_plan_id,
      seat_limit = p_seat_limit,
      starts_at = p_starts_at,
      expires_at = p_expires_at,
      status = p_status,
      dpa_accepted_at = CASE
        WHEN p_dpa_accepted THEN COALESCE(dpa_accepted_at, now())
        ELSE NULL
      END,
      updated_by = p_updated_by,
      updated_at = now()
  WHERE id = p_license_id;

  RETURN p_license_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_institutional_license(UUID, TEXT, UUID, INTEGER, DATE, DATE, TEXT, BOOLEAN, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_institutional_license(UUID, TEXT, UUID, INTEGER, DATE, DATE, TEXT, BOOLEAN, UUID)
  TO service_role;
