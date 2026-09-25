-- Profession-specific child profiles belong to the organization child record
-- and are authored independently by each actively assigned therapist.
CREATE TABLE IF NOT EXISTS public.school_clinic_child_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  child_id UUID NOT NULL REFERENCES public.school_clinic_children(id) ON DELETE CASCADE,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  profession TEXT NOT NULL CHECK (length(trim(profession)) > 0),
  content JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT school_clinic_child_profiles_child_therapist_unique
    UNIQUE (child_id, therapist_id)
);

CREATE INDEX IF NOT EXISTS school_clinic_child_profiles_org_child_idx
  ON public.school_clinic_child_profiles(organization_id, child_id, updated_at DESC);

ALTER TABLE public.school_clinic_child_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.school_clinic_child_profiles FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.school_clinic_child_profiles TO service_role;

CREATE OR REPLACE FUNCTION public.school_clinic_validate_child_profile()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.school_clinic_children
     WHERE id = NEW.child_id AND organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'school clinic profile does not belong to organization';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.school_clinic_child_assignments
     WHERE organization_id = NEW.organization_id
       AND child_id = NEW.child_id
       AND therapist_id = NEW.therapist_id
       AND status = 'פעילה'
  ) THEN
    RAISE EXCEPTION 'school clinic profile therapist is not actively assigned';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.organization_memberships
     WHERE organization_id = NEW.organization_id
       AND user_id = NEW.therapist_id
       AND status = 'approved'
  ) AND NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = NEW.therapist_id AND is_admin = true
  ) THEN
    RAISE EXCEPTION 'school clinic profile therapist is not an approved organization member';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.school_clinic_validate_child_profile()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS school_clinic_child_profiles_validate
  ON public.school_clinic_child_profiles;
CREATE TRIGGER school_clinic_child_profiles_validate
  BEFORE INSERT OR UPDATE ON public.school_clinic_child_profiles
  FOR EACH ROW EXECUTE FUNCTION public.school_clinic_validate_child_profile();

-- Keep profile contents out of audit snapshots; the event records who owns the
-- profile and which profession changed without copying clinical notes.
CREATE OR REPLACE FUNCTION public.school_clinic_audit_child_profile()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO public.school_clinic_audit_log (
    organization_id, actor_id, action, entity_type, entity_id, before_data, after_data
  ) VALUES (
    COALESCE(NEW.organization_id, OLD.organization_id),
    COALESCE(auth.uid(), NEW.therapist_id, OLD.therapist_id),
    lower(TG_OP),
    TG_TABLE_NAME,
    COALESCE(NEW.id, OLD.id),
    CASE WHEN TG_OP IN ('UPDATE', 'DELETE')
      THEN jsonb_build_object('therapist_id', OLD.therapist_id, 'profession', OLD.profession)
      ELSE NULL END,
    CASE WHEN TG_OP IN ('INSERT', 'UPDATE')
      THEN jsonb_build_object('therapist_id', NEW.therapist_id, 'profession', NEW.profession)
      ELSE NULL END
  );
  RETURN COALESCE(NEW, OLD);
END; $$;
REVOKE ALL ON FUNCTION public.school_clinic_audit_child_profile()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS school_clinic_child_profiles_audit
  ON public.school_clinic_child_profiles;
CREATE TRIGGER school_clinic_child_profiles_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.school_clinic_child_profiles
  FOR EACH ROW EXECUTE FUNCTION public.school_clinic_audit_child_profile();