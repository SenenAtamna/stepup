-- Upgrade the already-applied parent/report schema without rewriting history.
ALTER TABLE public.school_clinic_parent_conversations
  DROP CONSTRAINT IF EXISTS school_clinic_parent_conversations_organization_id_child_id_key;
ALTER TABLE public.school_clinic_parent_conversations
  DROP CONSTRAINT IF EXISTS school_clinic_parent_conversations_require_content;
ALTER TABLE public.school_clinic_parent_conversations
  ADD CONSTRAINT school_clinic_parent_conversations_require_content
  CHECK (
    conversation_date IS NOT NULL
    OR method IS NOT NULL
    OR (notes IS NOT NULL AND length(trim(notes)) > 0)
  ) NOT VALID;

ALTER TABLE public.school_clinic_reports
  ADD COLUMN IF NOT EXISTS document_storage_path TEXT,
  ADD COLUMN IF NOT EXISTS document_file_name TEXT;

CREATE TABLE IF NOT EXISTS public.school_clinic_document_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  report_id UUID NOT NULL REFERENCES public.school_clinic_reports(id) ON DELETE CASCADE,
  child_id UUID NOT NULL REFERENCES public.school_clinic_children(id) ON DELETE CASCADE,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  recipient_email TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'sent', 'failed', 'expired', 'revoked', 'redeemed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  token_version INTEGER NOT NULL DEFAULT 1 CHECK (token_version >= 1),
  token_hash TEXT NOT NULL UNIQUE,
  token_expires_at TIMESTAMPTZ NOT NULL,
  redeemed_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  next_attempt_at TIMESTAMPTZ DEFAULT now(),
  last_error TEXT,
  provider_message_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, report_id, therapist_id)
);

CREATE INDEX IF NOT EXISTS school_clinic_document_deliveries_due_idx
  ON public.school_clinic_document_deliveries (status, next_attempt_at)
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS school_clinic_document_deliveries_scope_idx
  ON public.school_clinic_document_deliveries (organization_id, child_id, therapist_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.school_clinic_validate_parent_report_org()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  child_org UUID;
  actor_id UUID;
  report_org UUID;
  report_child UUID;
  report_therapist UUID;
BEGIN
  IF TG_TABLE_NAME IN ('school_clinic_parent_conversations', 'school_clinic_reports')
    AND TG_OP <> 'INSERT'
  THEN
    RAISE EXCEPTION 'school clinic parent conversations and reports are append-only';
  END IF;

  SELECT organization_id INTO child_org
    FROM public.school_clinic_children
   WHERE id = NEW.child_id;
  IF child_org IS NULL OR child_org <> NEW.organization_id THEN
    RAISE EXCEPTION 'school clinic clinical record does not belong to organization';
  END IF;

  IF TG_TABLE_NAME = 'school_clinic_document_deliveries' THEN
    SELECT organization_id, child_id, therapist_id
      INTO report_org, report_child, report_therapist
      FROM public.school_clinic_reports
     WHERE id = NEW.report_id;
    IF report_org IS NULL
      OR report_org <> NEW.organization_id
      OR report_child <> NEW.child_id
      OR report_therapist <> NEW.therapist_id
    THEN
      RAISE EXCEPTION 'school clinic document delivery does not match its report';
    END IF;
    IF TG_OP = 'UPDATE' THEN
      IF NEW.organization_id <> OLD.organization_id
        OR NEW.report_id <> OLD.report_id
        OR NEW.child_id <> OLD.child_id
        OR NEW.therapist_id <> OLD.therapist_id
        OR NEW.recipient_email <> OLD.recipient_email
        OR NEW.storage_path <> OLD.storage_path
        OR NEW.file_name <> OLD.file_name
      THEN
        RAISE EXCEPTION 'school clinic document delivery identity is immutable';
      END IF;
      RETURN NEW;
    END IF;
  END IF;

  actor_id := CASE
    WHEN TG_TABLE_NAME = 'school_clinic_parent_conversations' THEN NEW.author_id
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
      THEN (row_data->>'author_id')::UUID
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
  ELSIF TG_TABLE_NAME = 'school_clinic_document_deliveries' THEN
    audit_data := jsonb_build_object(
      'report_id', row_data->'report_id',
      'status', row_data->'status'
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

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS school_clinic_parent_conversations_validate
  ON public.school_clinic_parent_conversations;
CREATE TRIGGER school_clinic_parent_conversations_validate
  BEFORE INSERT OR UPDATE OR DELETE ON public.school_clinic_parent_conversations
  FOR EACH ROW EXECUTE FUNCTION public.school_clinic_validate_parent_report_org();

DROP TRIGGER IF EXISTS school_clinic_reports_validate
  ON public.school_clinic_reports;
CREATE TRIGGER school_clinic_reports_validate
  BEFORE INSERT OR UPDATE OR DELETE ON public.school_clinic_reports
  FOR EACH ROW EXECUTE FUNCTION public.school_clinic_validate_parent_report_org();

DROP TRIGGER IF EXISTS school_clinic_document_deliveries_validate
  ON public.school_clinic_document_deliveries;
CREATE TRIGGER school_clinic_document_deliveries_validate
  BEFORE INSERT OR UPDATE ON public.school_clinic_document_deliveries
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

DROP TRIGGER IF EXISTS school_clinic_document_deliveries_audit
  ON public.school_clinic_document_deliveries;
CREATE TRIGGER school_clinic_document_deliveries_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.school_clinic_document_deliveries
  FOR EACH ROW EXECUTE FUNCTION public.school_clinic_audit_parent_report();

ALTER TABLE public.school_clinic_parent_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_clinic_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_clinic_document_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.school_clinic_parent_conversations
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.school_clinic_reports
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.school_clinic_document_deliveries
  FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.school_clinic_parent_conversations TO service_role;
GRANT ALL ON TABLE public.school_clinic_reports TO service_role;
GRANT ALL ON TABLE public.school_clinic_document_deliveries TO service_role;
REVOKE ALL ON FUNCTION public.school_clinic_validate_parent_report_org() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.school_clinic_audit_parent_report() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.consume_school_clinic_document_delivery(
  p_delivery_id UUID,
  p_token_hash TEXT,
  p_user_id UUID,
  p_user_email TEXT
)
RETURNS TABLE (storage_path TEXT, file_name TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  delivery public.school_clinic_document_deliveries%ROWTYPE;
BEGIN
  SELECT * INTO delivery
    FROM public.school_clinic_document_deliveries
   WHERE id = p_delivery_id
   FOR UPDATE;
  IF NOT FOUND
    OR delivery.token_hash <> p_token_hash
    OR delivery.therapist_id <> p_user_id
    OR lower(delivery.recipient_email) <> lower(COALESCE(p_user_email, ''))
    OR delivery.redeemed_at IS NOT NULL
    OR delivery.status IN ('revoked', 'expired', 'redeemed')
    OR delivery.token_expires_at <= now()
  THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.organization_memberships
     WHERE user_id = p_user_id
       AND organization_id = delivery.organization_id
       AND status = 'approved'
  ) OR NOT EXISTS (
    SELECT 1 FROM public.school_clinic_child_assignments
     WHERE organization_id = delivery.organization_id
       AND child_id = delivery.child_id
       AND therapist_id = p_user_id
       AND status = 'פעילה'
  ) OR NOT EXISTS (
    SELECT 1 FROM public.school_clinic_reports
     WHERE id = delivery.report_id
       AND organization_id = delivery.organization_id
       AND child_id = delivery.child_id
       AND therapist_id = p_user_id
  ) THEN
    RETURN;
  END IF;

  UPDATE public.school_clinic_document_deliveries
     SET redeemed_at = now(), status = 'redeemed', updated_at = now()
   WHERE id = delivery.id
     AND redeemed_at IS NULL;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  RETURN QUERY SELECT delivery.storage_path, delivery.file_name;
END;
$$;
REVOKE ALL ON FUNCTION public.consume_school_clinic_document_delivery(UUID, TEXT, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_school_clinic_document_delivery(UUID, TEXT, UUID, TEXT)
  TO service_role;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'school-clinic-documents',
  'school-clinic-documents',
  false,
  20971520,
  ARRAY['application/vnd.openxmlformats-officedocument.wordprocessingml.document']
)
ON CONFLICT (id) DO NOTHING;

NOTIFY pgrst, 'reload schema';