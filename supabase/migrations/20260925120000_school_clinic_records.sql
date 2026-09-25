-- Organization-owned observations, IEP versions, and structured session data.
CREATE TABLE IF NOT EXISTS public.school_clinic_observations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  child_id UUID NOT NULL REFERENCES public.school_clinic_children(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  location TEXT NOT NULL DEFAULT '',
  observation_date TEXT NOT NULL DEFAULT '',
  observation_time TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL CHECK (length(trim(description)) > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS school_clinic_observations_child_idx
  ON public.school_clinic_observations(organization_id, child_id, created_at);

CREATE TABLE IF NOT EXISTS public.school_clinic_ieps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  child_id UUID NOT NULL REFERENCES public.school_clinic_children(id) ON DELETE CASCADE,
  school_year TEXT NOT NULL CHECK (length(trim(school_year)) > 0),
  period TEXT NOT NULL CHECK (period IN ('beginning', 'mid', 'end')),
  content JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS school_clinic_ieps_period_unique
  ON public.school_clinic_ieps(child_id, school_year, period);
CREATE UNIQUE INDEX IF NOT EXISTS school_clinic_ieps_active_unique
  ON public.school_clinic_ieps(child_id) WHERE is_active;

ALTER TABLE public.school_clinic_sessions
  ADD COLUMN IF NOT EXISTS form_data JSONB NOT NULL DEFAULT '{}'::jsonb;

-- These tables are accessed only through the authenticated API server, which
-- checks organization membership and child assignment before using service role.
-- Authenticated clients receive no direct read or write privileges, so a broad
-- organization-membership RLS predicate cannot expose another child's record.
ALTER TABLE public.school_clinic_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_clinic_ieps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.school_clinic_observations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.school_clinic_ieps FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.school_clinic_observations TO service_role;
GRANT ALL ON TABLE public.school_clinic_ieps TO service_role;

CREATE OR REPLACE FUNCTION public.replace_school_clinic_observations(
  p_organization_id UUID, p_child_id UUID, p_author_id UUID, p_observations JSONB
) RETURNS SETOF public.school_clinic_observations
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  DELETE FROM public.school_clinic_observations
   WHERE organization_id = p_organization_id AND child_id = p_child_id AND author_id = p_author_id;
  INSERT INTO public.school_clinic_observations
    (organization_id, child_id, author_id, location, observation_date, observation_time, description)
  SELECT p_organization_id, p_child_id, p_author_id,
    COALESCE(x->>'location',''), COALESCE(x->>'date',''), COALESCE(x->>'time',''), trim(x->>'description')
  FROM jsonb_array_elements(COALESCE(p_observations, '[]'::jsonb)) x
  WHERE length(trim(COALESCE(x->>'description',''))) > 0;
  RETURN QUERY SELECT * FROM public.school_clinic_observations
    WHERE organization_id = p_organization_id AND child_id = p_child_id AND author_id = p_author_id
    ORDER BY created_at;
END; $$;
REVOKE ALL ON FUNCTION public.replace_school_clinic_observations(UUID, UUID, UUID, JSONB)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_school_clinic_observations(UUID, UUID, UUID, JSONB)
  TO service_role;

-- Serialize plan activation per child. A failed insert rolls the previous
-- active-plan update back with the same transaction.
CREATE OR REPLACE FUNCTION public.create_school_clinic_iep(
  p_organization_id UUID,
  p_child_id UUID,
  p_school_year TEXT,
  p_period TEXT,
  p_content JSONB,
  p_created_by UUID
) RETURNS SETOF public.school_clinic_ieps
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM public.school_clinic_children
   WHERE id = p_child_id AND organization_id = p_organization_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'school_clinic_child_not_found';
  END IF;
  UPDATE public.school_clinic_ieps
     SET is_active = false, updated_at = now()
   WHERE organization_id = p_organization_id AND child_id = p_child_id AND is_active = true;
  RETURN QUERY
    INSERT INTO public.school_clinic_ieps
      (organization_id, child_id, school_year, period, content, is_active, created_by)
    VALUES
      (p_organization_id, p_child_id, trim(p_school_year), p_period, p_content, true, p_created_by)
    RETURNING *;
END; $$;
REVOKE ALL ON FUNCTION public.create_school_clinic_iep(UUID, UUID, TEXT, TEXT, JSONB, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_school_clinic_iep(UUID, UUID, TEXT, TEXT, JSONB, UUID)
  TO service_role;

CREATE OR REPLACE FUNCTION public.school_clinic_validate_clinical_record_org()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE child_org UUID; actor UUID;
BEGIN
  SELECT organization_id INTO child_org FROM public.school_clinic_children WHERE id = NEW.child_id;
  IF child_org IS NULL OR child_org <> NEW.organization_id THEN
    RAISE EXCEPTION 'school clinic record does not belong to organization';
  END IF;
  IF TG_OP = 'INSERT' THEN
    actor := CASE WHEN TG_TABLE_NAME = 'school_clinic_observations' THEN NEW.author_id ELSE NEW.created_by END;
    IF NOT EXISTS (SELECT 1 FROM public.organization_memberships
        WHERE user_id = actor AND organization_id = NEW.organization_id AND status = 'approved')
       AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = actor AND is_admin = true) THEN
      RAISE EXCEPTION 'school clinic record author is not an approved organization member';
    END IF;
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.school_clinic_validate_clinical_record_org()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS school_clinic_observations_validate ON public.school_clinic_observations;
DROP TRIGGER IF EXISTS school_clinic_observations_audit ON public.school_clinic_observations;
CREATE TRIGGER school_clinic_observations_validate BEFORE INSERT OR UPDATE
  ON public.school_clinic_observations FOR EACH ROW EXECUTE FUNCTION public.school_clinic_validate_clinical_record_org();
CREATE TRIGGER school_clinic_observations_audit AFTER INSERT OR UPDATE OR DELETE
  ON public.school_clinic_observations FOR EACH ROW EXECUTE FUNCTION public.school_clinic_write_audit();
DROP TRIGGER IF EXISTS school_clinic_ieps_validate ON public.school_clinic_ieps;
DROP TRIGGER IF EXISTS school_clinic_ieps_audit ON public.school_clinic_ieps;
CREATE TRIGGER school_clinic_ieps_validate BEFORE INSERT OR UPDATE
  ON public.school_clinic_ieps FOR EACH ROW EXECUTE FUNCTION public.school_clinic_validate_clinical_record_org();
CREATE TRIGGER school_clinic_ieps_audit AFTER INSERT OR UPDATE OR DELETE
  ON public.school_clinic_ieps FOR EACH ROW EXECUTE FUNCTION public.school_clinic_write_audit();