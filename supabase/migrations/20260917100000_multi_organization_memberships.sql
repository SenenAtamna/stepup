-- A therapist may be approved by several organizations. profiles.organization_id
-- remains the active organization for backwards-compatible RLS and legacy clients.
CREATE TABLE IF NOT EXISTS public.organization_memberships (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  organization_role TEXT NOT NULL DEFAULT 'therapist',
  status TEXT NOT NULL DEFAULT 'approved'
    CHECK (status IN ('pending', 'approved', 'rejected', 'revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at TIMESTAMPTZ,
  approved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, organization_id)
);

CREATE INDEX IF NOT EXISTS organization_memberships_org_status_idx
  ON public.organization_memberships (organization_id, status, organization_role);
CREATE INDEX IF NOT EXISTS organization_memberships_user_status_idx
  ON public.organization_memberships (user_id, status, created_at);

INSERT INTO public.organization_memberships (
  user_id, organization_id, organization_role, status, approved_at
)
SELECT
  p.id,
  p.organization_id,
  CASE WHEN p.organization_role = 'manager' THEN 'manager' ELSE 'therapist' END,
  'approved',
  now()
FROM public.profiles p
WHERE p.organization_id IS NOT NULL
ON CONFLICT (user_id, organization_id) DO UPDATE
SET organization_role = EXCLUDED.organization_role,
    status = 'approved',
    approved_at = COALESCE(public.organization_memberships.approved_at, EXCLUDED.approved_at);

ALTER TABLE public.organization_memberships ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.organization_memberships FROM PUBLIC, anon;
GRANT SELECT ON public.organization_memberships TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.organization_memberships TO service_role;

DROP POLICY IF EXISTS organization_memberships_select_own ON public.organization_memberships;
CREATE POLICY organization_memberships_select_own
  ON public.organization_memberships
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.is_organization_member(p_organization_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid() AND p.is_admin = true
  )
  OR EXISTS (
    SELECT 1
    FROM public.organization_memberships m
    WHERE m.user_id = auth.uid()
      AND m.organization_id = p_organization_id
      AND m.status = 'approved'
  );
$$;

REVOKE ALL ON FUNCTION public.is_organization_member(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_organization_member(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.school_clinic_is_org_member(p_organization_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.is_organization_member(p_organization_id);
$$;

-- Organization-owned school/clinic records must validate every referenced
-- therapist through memberships, not the single active profile column.
CREATE OR REPLACE FUNCTION public.school_clinic_validate_child_org()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  child_org UUID;
  member_exists BOOLEAN;
BEGIN
  SELECT organization_id INTO child_org
  FROM public.school_clinic_children
  WHERE id = NEW.child_id;

  IF child_org IS NULL OR child_org <> NEW.organization_id THEN
    RAISE EXCEPTION 'school clinic child does not belong to organization';
  END IF;

  IF TG_TABLE_NAME = 'school_clinic_child_assignments' THEN
    SELECT EXISTS (
        SELECT 1 FROM public.organization_memberships
        WHERE user_id = NEW.therapist_id
          AND organization_id = NEW.organization_id
          AND status = 'approved'
      ) INTO member_exists;
  ELSIF TG_TABLE_NAME = 'school_clinic_goals' THEN
    SELECT NEW.owner_therapist_id IS NULL OR EXISTS (
      SELECT 1 FROM public.organization_memberships
      WHERE user_id = NEW.owner_therapist_id
        AND organization_id = NEW.organization_id
        AND status = 'approved'
    ) INTO member_exists;
  ELSIF TG_TABLE_NAME = 'school_clinic_sessions' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.organization_memberships
      WHERE user_id = NEW.therapist_id
        AND organization_id = NEW.organization_id
        AND status = 'approved'
    ) INTO member_exists;
  ELSE
    SELECT EXISTS (
      SELECT 1 FROM public.organization_memberships
      WHERE user_id = NEW.author_id
        AND organization_id = NEW.organization_id
        AND status = 'approved'
    ) INTO member_exists;
  END IF;

  IF NOT member_exists THEN
    RAISE EXCEPTION 'school clinic actor does not belong to organization';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.can_access_child(
  p_child_id UUID,
  p_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.children c
    JOIN public.profiles p ON p.id = p_user_id
    WHERE c.id = p_child_id
      AND c.therapist_id = p_user_id
      AND (
        c.organization_id IS NULL
        OR c.organization_id = p.organization_id
        OR p.is_admin = true
      )
  );
$$;

REVOKE ALL ON FUNCTION public.can_access_child(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_access_child(UUID, UUID) TO authenticated, service_role;