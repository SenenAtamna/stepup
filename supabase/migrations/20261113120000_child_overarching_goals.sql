-- Add a manager-maintained, child/year-scoped JSON goals layer without
-- combining the individual, ecological, or TAHI plan documents.
ALTER TABLE public.organization_plan_documents
  DROP CONSTRAINT IF EXISTS organization_plan_documents_document_type_check;
ALTER TABLE public.organization_plan_documents
  ADD CONSTRAINT organization_plan_documents_document_type_check
  CHECK (document_type IN (
    'individual_discipline_tala',
    'tachi_inclusion_plan',
    'child_overarching_goals'
  ));
ALTER TABLE public.organization_plan_documents
  DROP CONSTRAINT IF EXISTS organization_plan_document_discipline_scope;
ALTER TABLE public.organization_plan_documents
  ADD CONSTRAINT organization_plan_document_discipline_scope CHECK (
    (document_type = 'individual_discipline_tala'
      AND discipline_key IS NOT NULL AND length(trim(discipline_key)) > 0)
    OR (document_type IN ('tachi_inclusion_plan', 'child_overarching_goals')
      AND discipline_key IS NULL)
  );
CREATE UNIQUE INDEX IF NOT EXISTS organization_plan_documents_overarching_unique
  ON public.organization_plan_documents(organization_id, child_id, school_year)
  WHERE document_type = 'child_overarching_goals';

CREATE OR REPLACE FUNCTION public.save_organization_plan_document(
  p_organization_id UUID,
  p_child_id UUID,
  p_document_type TEXT,
  p_school_year TEXT,
  p_period TEXT,
  p_discipline_key TEXT,
  p_actor_id UUID,
  p_content JSONB,
  p_status TEXT,
  p_expected_version INTEGER
) RETURNS SETOF public.organization_plan_documents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  current_document public.organization_plan_documents%ROWTYPE;
BEGIN
  IF p_document_type NOT IN (
       'individual_discipline_tala', 'tachi_inclusion_plan', 'child_overarching_goals'
     )
     OR p_period NOT IN ('beginning', 'mid', 'end')
     OR p_status NOT IN ('draft', 'submitted')
     OR p_school_year IS NULL OR length(trim(p_school_year)) = 0 OR length(p_school_year) > 30
     OR p_expected_version IS NULL OR p_expected_version < 0
     OR p_content IS NULL OR jsonb_typeof(p_content) <> 'object' THEN
    RAISE EXCEPTION 'organization_plan_document_input_invalid';
  END IF;

  IF (p_document_type = 'individual_discipline_tala'
      AND (p_discipline_key IS NULL OR length(trim(p_discipline_key)) = 0))
     OR (p_document_type IN ('tachi_inclusion_plan', 'child_overarching_goals')
         AND p_discipline_key IS NOT NULL) THEN
    RAISE EXCEPTION 'organization_plan_document_discipline_invalid';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.organization_memberships
     WHERE user_id = p_actor_id
       AND organization_id = p_organization_id
       AND status = 'approved'
  ) AND NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = p_actor_id AND is_admin = true
  ) THEN
    RAISE EXCEPTION 'organization_plan_document_actor_not_approved';
  END IF;

  PERFORM 1
    FROM public.school_clinic_children
   WHERE id = p_child_id AND organization_id = p_organization_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'organization_plan_document_child_not_found';
  END IF;

  IF p_document_type = 'individual_discipline_tala' THEN
    SELECT * INTO current_document
      FROM public.organization_plan_documents
     WHERE organization_id = p_organization_id
       AND child_id = p_child_id
       AND document_type = p_document_type
       AND school_year = trim(p_school_year)
       AND period = p_period
       AND discipline_key = trim(p_discipline_key)
       AND author_id = p_actor_id
     FOR UPDATE;
  ELSIF p_document_type = 'tachi_inclusion_plan' THEN
    SELECT * INTO current_document
      FROM public.organization_plan_documents
     WHERE organization_id = p_organization_id
       AND child_id = p_child_id
       AND document_type = p_document_type
       AND school_year = trim(p_school_year)
       AND period = p_period
     FOR UPDATE;
  ELSE
    IF p_period <> 'beginning' THEN
      RAISE EXCEPTION 'organization_plan_document_period_invalid';
    END IF;
    SELECT * INTO current_document
      FROM public.organization_plan_documents
     WHERE organization_id = p_organization_id
       AND child_id = p_child_id
       AND document_type = p_document_type
       AND school_year = trim(p_school_year)
     FOR UPDATE;
  END IF;

  IF COALESCE(current_document.version, 0) <> p_expected_version THEN
    RAISE EXCEPTION 'organization_plan_document_version_conflict';
  END IF;

  IF current_document.id IS NOT NULL THEN
    RETURN QUERY
      UPDATE public.organization_plan_documents
         SET content = p_content,
             status = p_status,
             updated_by = p_actor_id,
             version = version + 1,
             updated_at = now()
       WHERE id = current_document.id
       RETURNING *;
  ELSE
    RETURN QUERY
      INSERT INTO public.organization_plan_documents (
        organization_id, child_id, document_type, school_year, period,
        discipline_key, author_id, updated_by, content, status, version
      ) VALUES (
        p_organization_id, p_child_id, p_document_type, trim(p_school_year), p_period,
        NULLIF(trim(COALESCE(p_discipline_key, '')), ''), p_actor_id, p_actor_id,
        p_content, p_status, 1
      )
      RETURNING *;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.save_organization_plan_document(
  UUID, UUID, TEXT, TEXT, TEXT, TEXT, UUID, JSONB, TEXT, INTEGER
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_organization_plan_document(
  UUID, UUID, TEXT, TEXT, TEXT, TEXT, UUID, JSONB, TEXT, INTEGER
) TO service_role;
