-- Server-backed workspace for the school/clinic artifact.
-- The existing StepUp child tables are therapist-owned. These tables model an
-- organization-owned roster with a many-to-many care team.

CREATE TABLE IF NOT EXISTS public.school_clinic_children (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  age INTEGER NOT NULL CHECK (age > 0 AND age <= 30),
  class_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'פעיל'
    CHECK (status IN ('פעיל', 'ממתין לשיבוץ', 'בתהליך קליטה')),
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.school_clinic_child_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  child_id UUID NOT NULL REFERENCES public.school_clinic_children(id) ON DELETE CASCADE,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  role TEXT NOT NULL CHECK (role IN ('מובילה', 'מטפלת נוספת', 'יועצת', 'צפייה בלבד')),
  status TEXT NOT NULL DEFAULT 'פעילה' CHECK (status IN ('פעילה', 'לא פעילה')),
  start_date TEXT NOT NULL,
  end_date TEXT,
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS school_clinic_one_active_primary
  ON public.school_clinic_child_assignments(child_id)
  WHERE status = 'פעילה' AND role = 'מובילה';

CREATE TABLE IF NOT EXISTS public.school_clinic_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  child_id UUID NOT NULL REFERENCES public.school_clinic_children(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  category TEXT NOT NULL,
  owner_therapist_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  shared BOOLEAN NOT NULL DEFAULT false,
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.school_clinic_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  child_id UUID NOT NULL REFERENCES public.school_clinic_children(id) ON DELETE CASCADE,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  session_date TEXT NOT NULL,
  session_type TEXT NOT NULL,
  note TEXT NOT NULL CHECK (length(trim(note)) > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.school_clinic_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  child_id UUID NOT NULL REFERENCES public.school_clinic_children(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  body TEXT NOT NULL CHECK (length(trim(body)) > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.school_clinic_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  before_data JSONB,
  after_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.school_clinic_is_org_member(p_organization_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND (p.organization_id = p_organization_id OR p.is_admin = true)
  );
$$;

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
      SELECT 1 FROM public.profiles
      WHERE id = NEW.therapist_id AND organization_id = NEW.organization_id
    ) INTO member_exists;
  ELSIF TG_TABLE_NAME = 'school_clinic_goals' THEN
    SELECT NEW.owner_therapist_id IS NULL OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = NEW.owner_therapist_id AND organization_id = NEW.organization_id
    ) INTO member_exists;
  ELSIF TG_TABLE_NAME = 'school_clinic_sessions' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = NEW.therapist_id
        AND organization_id = NEW.organization_id
    ) INTO member_exists;
  ELSE
    SELECT EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = NEW.author_id
        AND organization_id = NEW.organization_id
    ) INTO member_exists;
  END IF;

  IF NOT member_exists THEN
    RAISE EXCEPTION 'school clinic actor does not belong to organization';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.school_clinic_write_audit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.school_clinic_audit_log (
    organization_id, actor_id, action, entity_type, entity_id, before_data, after_data
  )
  VALUES (
    COALESCE(NEW.organization_id, OLD.organization_id),
    auth.uid(),
    lower(TG_OP),
    TG_TABLE_NAME,
    COALESCE(NEW.id, OLD.id),
    CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) END,
    CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) END
  );
  RETURN COALESCE(NEW, OLD);
END;
$$;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'school_clinic_child_assignments',
    'school_clinic_goals',
    'school_clinic_sessions',
    'school_clinic_notes'
  ]
  LOOP
    EXECUTE format(
      'DROP TRIGGER IF EXISTS %I ON public.%I',
      table_name || '_validate_org', table_name
    );
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON public.%I
       FOR EACH ROW EXECUTE FUNCTION public.school_clinic_validate_child_org()',
      table_name || '_validate_org', table_name
    );
    EXECUTE format(
      'DROP TRIGGER IF EXISTS %I ON public.%I',
      table_name || '_audit', table_name
    );
    EXECUTE format(
      'CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON public.%I
       FOR EACH ROW EXECUTE FUNCTION public.school_clinic_write_audit()',
      table_name || '_audit', table_name
    );
  END LOOP;
END $$;

DROP TRIGGER IF EXISTS school_clinic_children_audit ON public.school_clinic_children;
CREATE TRIGGER school_clinic_children_audit
AFTER INSERT OR UPDATE OR DELETE ON public.school_clinic_children
FOR EACH ROW EXECUTE FUNCTION public.school_clinic_write_audit();

GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.school_clinic_children,
     public.school_clinic_child_assignments,
     public.school_clinic_goals,
     public.school_clinic_sessions,
     public.school_clinic_notes
  TO authenticated;
GRANT SELECT ON public.school_clinic_audit_log TO authenticated;
REVOKE ALL ON FUNCTION public.school_clinic_is_org_member(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.school_clinic_is_org_member(UUID) TO authenticated;

ALTER TABLE public.school_clinic_children ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_clinic_child_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_clinic_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_clinic_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_clinic_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_clinic_audit_log ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'school_clinic_children',
    'school_clinic_child_assignments',
    'school_clinic_goals',
    'school_clinic_sessions',
    'school_clinic_notes',
    'school_clinic_audit_log'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', table_name || '_org_access', table_name);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated
       USING (public.school_clinic_is_org_member(organization_id))
       WITH CHECK (public.school_clinic_is_org_member(organization_id))',
      table_name || '_org_access', table_name
    );
  END LOOP;
END $$;
