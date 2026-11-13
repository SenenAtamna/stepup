-- Organization setting types are configured by a manager. Each child has one
-- setting per school year; individual therapist TALA documents remain additive.
CREATE TABLE IF NOT EXISTS public.organization_educational_settings (
  organization_id UUID PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  enabled_setting_types TEXT[] NOT NULL,
  updated_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.school_clinic_child_educational_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  child_id UUID NOT NULL REFERENCES public.school_clinic_children(id) ON DELETE CASCADE,
  school_year TEXT NOT NULL CHECK (length(trim(school_year)) BETWEEN 1 AND 30),
  setting_type TEXT NOT NULL CHECK (setting_type IN (
    'rehabilitative_daycare',
    'special_ed_kindergarten',
    'special_ed_class_in_regular_school',
    'special_ed_school',
    'mainstream_personal_eligibility',
    'mainstream_institutional_inclusion'
  )),
  updated_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, child_id, school_year)
);
CREATE INDEX IF NOT EXISTS school_clinic_child_educational_settings_year_idx
  ON public.school_clinic_child_educational_settings(organization_id, school_year, setting_type);

ALTER TABLE public.organization_educational_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_clinic_child_educational_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.organization_educational_settings,
  public.school_clinic_child_educational_settings FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.organization_educational_settings,
  public.school_clinic_child_educational_settings TO service_role;

CREATE OR REPLACE FUNCTION public.set_organization_educational_settings(
  p_organization_id UUID,
  p_actor_id UUID,
  p_enabled_setting_types TEXT[]
) RETURNS public.organization_educational_settings
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  saved public.organization_educational_settings%ROWTYPE;
  previous_types TEXT[];
BEGIN
  IF p_enabled_setting_types IS NULL OR cardinality(p_enabled_setting_types) < 1
     OR cardinality(p_enabled_setting_types) > 6
     OR cardinality(p_enabled_setting_types) <> (
       SELECT count(DISTINCT setting_type) FROM unnest(p_enabled_setting_types) AS values(setting_type)
     )
     OR EXISTS (
       SELECT 1 FROM unnest(p_enabled_setting_types) AS values(setting_type)
       WHERE setting_type NOT IN (
         'rehabilitative_daycare', 'special_ed_kindergarten',
         'special_ed_class_in_regular_school', 'special_ed_school',
         'mainstream_personal_eligibility', 'mainstream_institutional_inclusion'
       )
     ) THEN
    RAISE EXCEPTION 'educational_setting_types_invalid' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.organizations
    WHERE id = p_organization_id AND NOT clinic_deletion_in_progress FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'organization_unavailable' USING ERRCODE = 'P0002'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.organization_memberships
    WHERE organization_id = p_organization_id AND user_id = p_actor_id
      AND status = 'approved' AND organization_role = 'manager'
  ) THEN
    RAISE EXCEPTION 'organization_manager_required' USING ERRCODE = '42501';
  END IF;
  SELECT enabled_setting_types INTO previous_types
    FROM public.organization_educational_settings
    WHERE organization_id = p_organization_id FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM public.school_clinic_child_educational_settings
    WHERE organization_id = p_organization_id
      AND NOT (setting_type = ANY(p_enabled_setting_types))
  ) THEN
    RAISE EXCEPTION 'educational_setting_type_in_use' USING ERRCODE = '23503';
  END IF;
  INSERT INTO public.organization_educational_settings
    (organization_id, enabled_setting_types, updated_by)
  VALUES (p_organization_id, p_enabled_setting_types, p_actor_id)
  ON CONFLICT (organization_id) DO UPDATE SET
    enabled_setting_types = EXCLUDED.enabled_setting_types,
    updated_by = EXCLUDED.updated_by,
    updated_at = now()
  RETURNING * INTO saved;
  INSERT INTO public.school_clinic_audit_log
    (organization_id, actor_id, action, entity_type, entity_id, before_data, after_data)
  VALUES (
    p_organization_id, p_actor_id, 'update', 'organization_educational_settings',
    p_organization_id,
    CASE WHEN previous_types IS NULL THEN NULL
      ELSE jsonb_build_object('enabled_setting_types', to_jsonb(previous_types)) END,
    jsonb_build_object('enabled_setting_types', to_jsonb(p_enabled_setting_types))
  );
  RETURN saved;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_school_clinic_child_educational_setting(
  p_organization_id UUID,
  p_child_id UUID,
  p_school_year TEXT,
  p_setting_type TEXT,
  p_actor_id UUID
) RETURNS public.school_clinic_child_educational_settings
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  saved public.school_clinic_child_educational_settings%ROWTYPE;
  previous public.school_clinic_child_educational_settings%ROWTYPE;
  v_is_tala_shared BOOLEAN;
  v_is_tachi BOOLEAN;
BEGIN
  IF p_school_year IS NULL OR length(trim(p_school_year)) NOT BETWEEN 1 AND 30
     OR p_setting_type IS NULL OR p_setting_type NOT IN (
       'rehabilitative_daycare', 'special_ed_kindergarten',
       'special_ed_class_in_regular_school', 'special_ed_school',
       'mainstream_personal_eligibility', 'mainstream_institutional_inclusion'
     ) THEN
    RAISE EXCEPTION 'child_educational_setting_invalid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.organization_memberships
    WHERE organization_id = p_organization_id AND user_id = p_actor_id
      AND status = 'approved' AND organization_role = 'manager'
  ) THEN
    RAISE EXCEPTION 'organization_manager_required' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.organizations
    WHERE id = p_organization_id AND NOT clinic_deletion_in_progress FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'organization_unavailable' USING ERRCODE = 'P0002'; END IF;
  PERFORM 1 FROM public.school_clinic_children
    WHERE id = p_child_id AND organization_id = p_organization_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'organization_child_not_found' USING ERRCODE = 'P0002'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.organization_educational_settings
    WHERE organization_id = p_organization_id
      AND p_setting_type = ANY(enabled_setting_types)
  ) THEN
    RAISE EXCEPTION 'educational_setting_not_enabled' USING ERRCODE = '22023';
  END IF;
  v_is_tala_shared := p_setting_type IN ('special_ed_kindergarten', 'special_ed_school');
  v_is_tachi := p_setting_type IN ('mainstream_personal_eligibility', 'mainstream_institutional_inclusion');
  IF v_is_tala_shared AND EXISTS (
    SELECT 1 FROM public.organization_plan_documents
    WHERE organization_id = p_organization_id AND child_id = p_child_id
      AND school_year = trim(p_school_year) AND document_type = 'tachi_inclusion_plan'
  ) THEN
    RAISE EXCEPTION 'educational_setting_conflicts_with_primary_plan' USING ERRCODE = '23505';
  END IF;
  IF NOT v_is_tala_shared AND EXISTS (
    SELECT 1 FROM public.organization_ecological_plans
    WHERE organization_id = p_organization_id AND child_id = p_child_id
      AND school_year = trim(p_school_year)
    UNION ALL
    SELECT 1 FROM public.organization_ecological_contributions
    WHERE organization_id = p_organization_id AND child_id = p_child_id
      AND school_year = trim(p_school_year)
  ) THEN
    RAISE EXCEPTION 'educational_setting_conflicts_with_primary_plan' USING ERRCODE = '23505';
  END IF;
  IF NOT v_is_tachi AND EXISTS (
    SELECT 1 FROM public.organization_plan_documents
    WHERE organization_id = p_organization_id AND child_id = p_child_id
      AND school_year = trim(p_school_year) AND document_type = 'tachi_inclusion_plan'
  ) THEN
    RAISE EXCEPTION 'educational_setting_conflicts_with_primary_plan' USING ERRCODE = '23505';
  END IF;
  SELECT * INTO previous FROM public.school_clinic_child_educational_settings
    WHERE organization_id = p_organization_id AND child_id = p_child_id
      AND school_year = trim(p_school_year) FOR UPDATE;
  IF previous.id IS NOT NULL AND previous.setting_type <> p_setting_type THEN
    IF EXISTS (
      SELECT 1 FROM public.organization_plan_documents
      WHERE organization_id = p_organization_id AND child_id = p_child_id
        AND school_year = trim(p_school_year)
        AND document_type NOT IN ('individual_discipline_tala', 'child_overarching_goals')
    ) OR EXISTS (
      SELECT 1 FROM public.organization_ecological_plans
      WHERE organization_id = p_organization_id AND child_id = p_child_id
        AND school_year = trim(p_school_year)
    ) OR EXISTS (
      SELECT 1 FROM public.organization_ecological_contributions
      WHERE organization_id = p_organization_id AND child_id = p_child_id
        AND school_year = trim(p_school_year)
    ) THEN
      RAISE EXCEPTION 'educational_setting_has_primary_plan' USING ERRCODE = '23505';
    END IF;
  END IF;
  INSERT INTO public.school_clinic_child_educational_settings
    (organization_id, child_id, school_year, setting_type, updated_by)
  VALUES (p_organization_id, p_child_id, trim(p_school_year), p_setting_type, p_actor_id)
  ON CONFLICT (organization_id, child_id, school_year) DO UPDATE SET
    setting_type = EXCLUDED.setting_type,
    updated_by = EXCLUDED.updated_by,
    updated_at = now()
  RETURNING * INTO saved;
  INSERT INTO public.school_clinic_audit_log
    (organization_id, actor_id, action, entity_type, entity_id, before_data, after_data)
  VALUES (
    p_organization_id, p_actor_id, 'update', 'child_educational_setting', p_child_id,
    CASE WHEN previous.id IS NULL THEN NULL
      ELSE jsonb_build_object('school_year', previous.school_year, 'setting_type', previous.setting_type) END,
    jsonb_build_object('school_year', saved.school_year, 'setting_type', saved.setting_type)
  );
  RETURN saved;
END;
$$;

REVOKE ALL ON FUNCTION public.set_organization_educational_settings(UUID, UUID, TEXT[])
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_school_clinic_child_educational_setting(UUID, UUID, TEXT, TEXT, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_organization_educational_settings(UUID, UUID, TEXT[])
  TO service_role;
GRANT EXECUTE ON FUNCTION public.set_school_clinic_child_educational_setting(UUID, UUID, TEXT, TEXT, UUID)
  TO service_role;

-- Serialize primary-plan writes with setting changes; the API check alone
-- cannot protect against a setting changing between its read and RPC save.
CREATE OR REPLACE FUNCTION public.guard_organization_primary_plan_setting()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  assigned_setting TEXT;
  committee_basis TEXT;
BEGIN
  IF TG_TABLE_NAME = 'organization_plan_documents' THEN
    IF NEW.document_type <> 'tachi_inclusion_plan' THEN
      RETURN NEW;
    END IF;
  END IF;
  PERFORM 1 FROM public.school_clinic_children
    WHERE id = NEW.child_id AND organization_id = NEW.organization_id
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'organization_child_not_found' USING ERRCODE = 'P0002';
  END IF;
  SELECT setting_type INTO assigned_setting
    FROM public.school_clinic_child_educational_settings
   WHERE organization_id = NEW.organization_id
     AND child_id = NEW.child_id
     AND school_year = NEW.school_year;
  -- Existing records without a setting remain editable; all new API writes
  -- require an explicit assignment before reaching this trigger.
  IF assigned_setting IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'organization_plan_documents' THEN
    IF assigned_setting NOT IN ('mainstream_personal_eligibility', 'mainstream_institutional_inclusion') THEN
      RAISE EXCEPTION 'primary_plan_setting_mismatch' USING ERRCODE = '23505';
    END IF;
    committee_basis := NEW.content #>> '{values,committee_reference_type}';
    IF committee_basis IS NOT NULL AND committee_basis <> ''
       AND committee_basis <> 'לא תועד'
       AND (
         (assigned_setting = 'mainstream_personal_eligibility'
           AND committee_basis NOT IN ('ועדת זכאות ואפיון', 'המשך זכאות משנה קודמת'))
         OR (assigned_setting = 'mainstream_institutional_inclusion'
           AND committee_basis <> 'צוות רב-מקצועי מוסדי (סל הכלה והשתלבות)')
       ) THEN
      RAISE EXCEPTION 'tachi_basis_setting_mismatch' USING ERRCODE = '23505';
    END IF;
  ELSIF assigned_setting <> 'special_ed_kindergarten' THEN
    RAISE EXCEPTION 'primary_plan_setting_mismatch' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS organization_plan_documents_setting_guard ON public.organization_plan_documents;
CREATE TRIGGER organization_plan_documents_setting_guard
  BEFORE INSERT OR UPDATE ON public.organization_plan_documents
  FOR EACH ROW EXECUTE FUNCTION public.guard_organization_primary_plan_setting();

DROP TRIGGER IF EXISTS organization_ecological_plans_setting_guard ON public.organization_ecological_plans;
CREATE TRIGGER organization_ecological_plans_setting_guard
  BEFORE INSERT OR UPDATE ON public.organization_ecological_plans
  FOR EACH ROW EXECUTE FUNCTION public.guard_organization_primary_plan_setting();

DROP TRIGGER IF EXISTS organization_ecological_contributions_setting_guard ON public.organization_ecological_contributions;
CREATE TRIGGER organization_ecological_contributions_setting_guard
  BEFORE INSERT OR UPDATE ON public.organization_ecological_contributions
  FOR EACH ROW EXECUTE FUNCTION public.guard_organization_primary_plan_setting();

REVOKE ALL ON FUNCTION public.guard_organization_primary_plan_setting()
  FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
