-- Keep the organization child record's parent-conversation and report data
-- separate from private-child tables and accessible only through the API.
CREATE TABLE IF NOT EXISTS public.school_clinic_parent_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  child_id UUID NOT NULL REFERENCES public.school_clinic_children(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  updated_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  conversation_date DATE,
  method TEXT CHECK (method IS NULL OR method IN ('in_person', 'phone')),
  notes TEXT CHECK (notes IS NULL OR length(notes) <= 5000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, child_id)
);

CREATE TABLE IF NOT EXISTS public.school_clinic_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  child_id UUID NOT NULL REFERENCES public.school_clinic_children(id) ON DELETE CASCADE,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  type TEXT NOT NULL CHECK (type IN ('summary', 'progress')),
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
  content JSONB NOT NULL DEFAULT '{}'::jsonb,
  ai_model TEXT,
  therapist_profession TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS school_clinic_reports_child_created_idx
  ON public.school_clinic_reports (organization_id, child_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.school_clinic_validate_parent_report_org()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  child_org UUID;
  actor_id UUID;
BEGIN
  SELECT organization_id INTO child_org
    FROM public.school_clinic_children
   WHERE id = NEW.child_id;
  IF child_org IS NULL OR child_org <> NEW.organization_id THEN
    RAISE EXCEPTION 'school clinic clinical record does not belong to organization';
  END IF;

  actor_id := CASE
    WHEN TG_TABLE_NAME = 'school_clinic_parent_conversations' THEN NEW.updated_by
    ELSE NEW.therapist_id
  END;

  IF NOT EXISTS (
    SELECT 1
      FROM public.organization_memberships
     WHERE user_id = actor_id
       AND organization_id = NEW.organization_id
       AND status = 'approved'
  ) THEN
    RAISE EXCEPTION 'school clinic clinical record author is not an approved organization member';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.school_clinic_child_assignments
     WHERE organization_id = NEW.organization_id
       AND child_id = NEW.child_id
       AND therapist_id = actor_id
       AND status = 'פעילה'
  ) THEN
    RAISE EXCEPTION 'school clinic clinical record author has no active child assignment';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.school_clinic_audit_parent_report()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  row_data JSONB;
  actor_id UUID;
  entity_id UUID;
  organization_id UUID;
  audit_data JSONB;
BEGIN
  row_data := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  actor_id := CASE
    WHEN TG_TABLE_NAME = 'school_clinic_parent_conversations'
      THEN COALESCE(row_data->>'updated_by', row_data->>'author_id')::UUID
    ELSE (row_data->>'therapist_id')::UUID
  END;
  entity_id := (row_data->>'id')::UUID;
  organization_id := (row_data->>'organization_id')::UUID;

  IF TG_TABLE_NAME = 'school_clinic_parent_conversations' THEN
    audit_data := jsonb_build_object(
      'conversation_date', row_data->'conversation_date',
      'method', row_data->'method',
      'has_notes', length(COALESCE(row_data->>'notes', '')) > 0
    );
  ELSE
    audit_data := jsonb_build_object(
      'type', row_data->'type',
      'title', row_data->'title'
    );
  END IF;

  INSERT INTO public.school_clinic_audit_log (
    organization_id, actor_id, action, entity_type, entity_id, before_data, after_data
  )
  VALUES (
    organization_id,
    actor_id,
    lower(TG_OP),
    TG_TABLE_NAME,
    entity_id,
    CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN audit_data END,
    CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN audit_data END
  );

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS school_clinic_parent_conversations_validate
  ON public.school_clinic_parent_conversations;
CREATE TRIGGER school_clinic_parent_conversations_validate
  BEFORE INSERT OR UPDATE ON public.school_clinic_parent_conversations
  FOR EACH ROW EXECUTE FUNCTION public.school_clinic_validate_parent_report_org();

DROP TRIGGER IF EXISTS school_clinic_reports_validate
  ON public.school_clinic_reports;
CREATE TRIGGER school_clinic_reports_validate
  BEFORE INSERT OR UPDATE ON public.school_clinic_reports
  FOR EACH ROW EXECUTE FUNCTION public.school_clinic_validate_parent_report_org();

DROP TRIGGER IF EXISTS school_clinic_parent_conversations_audit
  ON public.school_clinic_parent_conversations;
CREATE TRIGGER school_clinic_parent_conversations_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.school_clinic_parent_conversations
  FOR EACH ROW EXECUTE FUNCTION public.school_clinic_audit_parent_report();

DROP TRIGGER IF EXISTS school_clinic_reports_audit
  ON public.school_clinic_reports;
CREATE TRIGGER school_clinic_reports_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.school_clinic_reports
  FOR EACH ROW EXECUTE FUNCTION public.school_clinic_audit_parent_report();

ALTER TABLE public.school_clinic_parent_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_clinic_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.school_clinic_parent_conversations
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.school_clinic_reports
  FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.school_clinic_parent_conversations TO service_role;
GRANT ALL ON TABLE public.school_clinic_reports TO service_role;
REVOKE ALL ON FUNCTION public.school_clinic_validate_parent_report_org() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.school_clinic_audit_parent_report() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';