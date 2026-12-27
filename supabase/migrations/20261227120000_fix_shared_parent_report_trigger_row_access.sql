CREATE OR REPLACE FUNCTION public.school_clinic_validate_parent_report_org()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  row_data JSONB;
  old_data JSONB;
  child_org UUID;
  actor_id UUID;
  report_org UUID;
  report_child UUID;
  report_therapist UUID;
BEGIN
  row_data := CASE
    WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD)
    ELSE to_jsonb(NEW)
  END;
  IF TG_OP = 'UPDATE' THEN
    old_data := to_jsonb(OLD);
  END IF;

  IF TG_TABLE_NAME IN ('school_clinic_parent_conversations', 'school_clinic_reports')
    AND TG_OP <> 'INSERT'
  THEN
    RAISE EXCEPTION 'school clinic parent conversations and reports are append-only';
  END IF;

  SELECT organization_id INTO child_org
    FROM public.school_clinic_children
   WHERE id = (row_data->>'child_id')::UUID;
  IF child_org IS NULL OR child_org <> (row_data->>'organization_id')::UUID THEN
    RAISE EXCEPTION 'school clinic clinical record does not belong to organization';
  END IF;

  IF TG_TABLE_NAME = 'school_clinic_document_deliveries' THEN
    SELECT organization_id, child_id, therapist_id
      INTO report_org, report_child, report_therapist
      FROM public.school_clinic_reports
     WHERE id = (row_data->>'report_id')::UUID;
    IF report_org IS NULL
      OR report_org <> (row_data->>'organization_id')::UUID
      OR report_child <> (row_data->>'child_id')::UUID
      OR report_therapist <> (row_data->>'therapist_id')::UUID
    THEN
      RAISE EXCEPTION 'school clinic document delivery does not match its report';
    END IF;
    IF TG_OP = 'UPDATE' THEN
      IF row_data->>'organization_id' IS DISTINCT FROM old_data->>'organization_id'
        OR row_data->>'report_id' IS DISTINCT FROM old_data->>'report_id'
        OR row_data->>'child_id' IS DISTINCT FROM old_data->>'child_id'
        OR row_data->>'therapist_id' IS DISTINCT FROM old_data->>'therapist_id'
        OR row_data->>'recipient_email' IS DISTINCT FROM old_data->>'recipient_email'
        OR row_data->>'storage_path' IS DISTINCT FROM old_data->>'storage_path'
        OR row_data->>'file_name' IS DISTINCT FROM old_data->>'file_name'
      THEN
        RAISE EXCEPTION 'school clinic document delivery identity is immutable';
      END IF;
      RETURN NEW;
    END IF;
  END IF;

  actor_id := CASE
    WHEN TG_TABLE_NAME = 'school_clinic_parent_conversations'
      THEN COALESCE(row_data->>'updated_by', row_data->>'author_id')::UUID
    ELSE (row_data->>'therapist_id')::UUID
  END;

  IF NOT EXISTS (
    SELECT 1
      FROM public.organization_memberships
     WHERE user_id = actor_id
       AND organization_id = (row_data->>'organization_id')::UUID
       AND status = 'approved'
  ) THEN
    RAISE EXCEPTION 'school clinic clinical record author is not an approved organization member';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.school_clinic_child_assignments
     WHERE organization_id = (row_data->>'organization_id')::UUID
       AND child_id = (row_data->>'child_id')::UUID
       AND therapist_id = actor_id
       AND status = 'פעילה'
  ) THEN
    RAISE EXCEPTION 'school clinic clinical record author has no active child assignment';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
