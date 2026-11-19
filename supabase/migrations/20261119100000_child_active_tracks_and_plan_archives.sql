-- A child has one explicitly selected primary plan track. The individual
-- discipline plans remain additive and available on either track.
ALTER TABLE public.school_clinic_children
  ADD COLUMN IF NOT EXISTS active_track TEXT NOT NULL DEFAULT 'ecological_tala',
  ADD COLUMN IF NOT EXISTS active_track_manually_set BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.school_clinic_children
  DROP CONSTRAINT IF EXISTS school_clinic_children_active_track_check;
ALTER TABLE public.school_clinic_children
  ADD CONSTRAINT school_clinic_children_active_track_check
  CHECK (active_track IN ('ecological_tala', 'tachi'));

-- Backfill legacy children from their newest explicitly assigned setting.
UPDATE public.school_clinic_children AS child
SET active_track = CASE
  WHEN (
    SELECT setting_type
    FROM public.school_clinic_child_educational_settings
    WHERE child_id = child.id AND organization_id = child.organization_id
    ORDER BY school_year DESC
    LIMIT 1
  ) IN ('mainstream_personal_eligibility', 'mainstream_institutional_inclusion')
    THEN 'tachi'
  ELSE 'ecological_tala'
END
WHERE child.active_track_manually_set = false;

ALTER TABLE public.organization_plan_documents
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_by UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS archived_from_track TEXT,
  ADD COLUMN IF NOT EXISTS institutional_approved_by UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS institutional_approved_at TIMESTAMPTZ;

ALTER TABLE public.organization_plan_documents
  DROP CONSTRAINT IF EXISTS organization_plan_documents_status_check;
ALTER TABLE public.organization_plan_documents
  ADD CONSTRAINT organization_plan_documents_status_check
  CHECK (status IN ('draft', 'submitted', 'approved'));

DROP INDEX IF EXISTS public.organization_plan_documents_tachi_unique;
CREATE UNIQUE INDEX organization_plan_documents_tachi_unique
  ON public.organization_plan_documents(organization_id, child_id, school_year, period)
  WHERE document_type = 'tachi_inclusion_plan' AND archived_at IS NULL;

ALTER TABLE public.organization_ecological_plans
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_by UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS archived_from_track TEXT;

ALTER TABLE public.organization_ecological_contributions
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_by UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS archived_from_track TEXT;

CREATE OR REPLACE FUNCTION public.default_child_active_track(p_setting_type TEXT)
RETURNS TEXT
LANGUAGE sql IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN p_setting_type IN ('mainstream_personal_eligibility', 'mainstream_institutional_inclusion')
      THEN 'tachi'
    ELSE 'ecological_tala'
  END
$$;
REVOKE ALL ON FUNCTION public.default_child_active_track(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.default_child_active_track(TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.set_school_clinic_child_active_track(
  p_organization_id UUID,
  p_child_id UUID,
  p_track TEXT,
  p_actor_id UUID,
  p_manually_set BOOLEAN DEFAULT true
) RETURNS public.school_clinic_children
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  child_row public.school_clinic_children%ROWTYPE;
  previous_track TEXT;
BEGIN
  IF p_track NOT IN ('ecological_tala', 'tachi') THEN
    RAISE EXCEPTION 'child_active_track_invalid' USING ERRCODE = '22023';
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
  SELECT * INTO child_row FROM public.school_clinic_children
    WHERE id = p_child_id AND organization_id = p_organization_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'organization_child_not_found' USING ERRCODE = 'P0002'; END IF;
  previous_track := child_row.active_track;

  IF previous_track IS DISTINCT FROM p_track THEN
    IF previous_track = 'ecological_tala' THEN
      UPDATE public.organization_ecological_plans
        SET archived_at = now(), archived_by = p_actor_id, archived_from_track = previous_track
        WHERE organization_id = p_organization_id AND child_id = p_child_id AND archived_at IS NULL;
      UPDATE public.organization_ecological_contributions
        SET archived_at = now(), archived_by = p_actor_id, archived_from_track = previous_track
        WHERE organization_id = p_organization_id AND child_id = p_child_id AND archived_at IS NULL;
    ELSIF previous_track = 'tachi' THEN
      UPDATE public.organization_plan_documents
        SET archived_at = now(), archived_by = p_actor_id, archived_from_track = previous_track
        WHERE organization_id = p_organization_id AND child_id = p_child_id
          AND document_type = 'tachi_inclusion_plan' AND archived_at IS NULL;
    END IF;
  END IF;

  UPDATE public.school_clinic_children
    SET active_track = p_track,
        active_track_manually_set = p_manually_set,
        updated_at = now()
    WHERE id = p_child_id AND organization_id = p_organization_id
    RETURNING * INTO child_row;

  IF previous_track IS DISTINCT FROM p_track THEN
    INSERT INTO public.school_clinic_audit_log
      (organization_id, actor_id, action, entity_type, entity_id, before_data, after_data)
    VALUES (
      p_organization_id, p_actor_id, 'track_changed', 'school_clinic_child', p_child_id,
      jsonb_build_object('active_track', previous_track),
      jsonb_build_object('active_track', p_track)
    );
  END IF;
  RETURN child_row;
END;
$$;
REVOKE ALL ON FUNCTION public.set_school_clinic_child_active_track(UUID, UUID, TEXT, UUID, BOOLEAN)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_school_clinic_child_active_track(UUID, UUID, TEXT, UUID, BOOLEAN)
  TO service_role;

-- Setting changes choose the default track unless a manager explicitly chose
-- a different track. Primary-plan history is archived, never deleted.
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
  child_row public.school_clinic_children%ROWTYPE;
BEGIN
  IF p_school_year IS NULL OR length(trim(p_school_year)) NOT BETWEEN 1 AND 30
     OR p_setting_type IS NULL OR p_setting_type NOT IN (
       'rehabilitative_daycare', 'special_ed_kindergarten', 'special_ed_class_in_regular_school',
       'special_ed_school', 'mainstream_personal_eligibility', 'mainstream_institutional_inclusion'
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
  SELECT * INTO child_row FROM public.school_clinic_children
    WHERE id = p_child_id AND organization_id = p_organization_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'organization_child_not_found' USING ERRCODE = 'P0002'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.organization_educational_settings
    WHERE organization_id = p_organization_id AND p_setting_type = ANY(enabled_setting_types)
  ) THEN
    RAISE EXCEPTION 'educational_setting_not_enabled' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO previous FROM public.school_clinic_child_educational_settings
    WHERE organization_id = p_organization_id AND child_id = p_child_id
      AND school_year = trim(p_school_year) FOR UPDATE;
  INSERT INTO public.school_clinic_child_educational_settings
    (organization_id, child_id, school_year, setting_type, updated_by)
  VALUES (p_organization_id, p_child_id, trim(p_school_year), p_setting_type, p_actor_id)
  ON CONFLICT (organization_id, child_id, school_year) DO UPDATE SET
    setting_type = EXCLUDED.setting_type,
    updated_by = EXCLUDED.updated_by,
    updated_at = now()
  RETURNING * INTO saved;

  IF NOT child_row.active_track_manually_set THEN
    PERFORM public.set_school_clinic_child_active_track(
      p_organization_id, p_child_id, public.default_child_active_track(p_setting_type), p_actor_id, false
    );
  END IF;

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
REVOKE ALL ON FUNCTION public.set_school_clinic_child_educational_setting(UUID, UUID, TEXT, TEXT, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_school_clinic_child_educational_setting(UUID, UUID, TEXT, TEXT, UUID)
  TO service_role;

CREATE OR REPLACE FUNCTION public.guard_child_plan_track_and_archive()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  assigned_track TEXT;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.archived_at IS NOT NULL THEN
    IF to_jsonb(NEW) IS DISTINCT FROM to_jsonb(OLD) THEN
      RAISE EXCEPTION 'archived_plan_read_only' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.archived_at IS NOT NULL THEN RETURN NEW; END IF;

  SELECT active_track INTO assigned_track
    FROM public.school_clinic_children
    WHERE id = NEW.child_id AND organization_id = NEW.organization_id;
  IF assigned_track IS NULL THEN RAISE EXCEPTION 'organization_child_not_found' USING ERRCODE = 'P0002'; END IF;

  IF TG_TABLE_NAME = 'organization_plan_documents' THEN
    IF NEW.document_type = 'tachi_inclusion_plan' AND assigned_track <> 'tachi' THEN
      RAISE EXCEPTION 'primary_plan_track_mismatch' USING ERRCODE = '23505';
    END IF;
  ELSIF assigned_track <> 'ecological_tala' THEN
    RAISE EXCEPTION 'primary_plan_track_mismatch' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_child_plan_track_and_archive() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS organization_plan_documents_track_guard ON public.organization_plan_documents;
CREATE TRIGGER organization_plan_documents_track_guard
  BEFORE INSERT OR UPDATE ON public.organization_plan_documents
  FOR EACH ROW EXECUTE FUNCTION public.guard_child_plan_track_and_archive();
DROP TRIGGER IF EXISTS organization_ecological_plans_track_guard ON public.organization_ecological_plans;
CREATE TRIGGER organization_ecological_plans_track_guard
  BEFORE INSERT OR UPDATE ON public.organization_ecological_plans
  FOR EACH ROW EXECUTE FUNCTION public.guard_child_plan_track_and_archive();
DROP TRIGGER IF EXISTS organization_ecological_contributions_track_guard ON public.organization_ecological_contributions;
CREATE TRIGGER organization_ecological_contributions_track_guard
  BEFORE INSERT OR UPDATE ON public.organization_ecological_contributions
  FOR EACH ROW EXECUTE FUNCTION public.guard_child_plan_track_and_archive();

-- Supersede the earlier setting-only guard: archives are immutable history,
-- and active writes must match both the child's selected track and setting.
CREATE OR REPLACE FUNCTION public.guard_organization_primary_plan_setting()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  assigned_setting TEXT;
  assigned_track TEXT;
  committee_basis TEXT;
BEGIN
  IF NEW.archived_at IS NOT NULL THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'organization_plan_documents' THEN
    IF NEW.document_type <> 'tachi_inclusion_plan' THEN RETURN NEW; END IF;
  END IF;
  PERFORM 1 FROM public.school_clinic_children
    WHERE id = NEW.child_id AND organization_id = NEW.organization_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'organization_child_not_found' USING ERRCODE = 'P0002'; END IF;
  SELECT active_track INTO assigned_track FROM public.school_clinic_children
    WHERE id = NEW.child_id AND organization_id = NEW.organization_id;
  SELECT setting_type INTO assigned_setting
    FROM public.school_clinic_child_educational_settings
    WHERE organization_id = NEW.organization_id
      AND child_id = NEW.child_id
      AND school_year = NEW.school_year;
  IF assigned_setting IS NULL THEN RETURN NEW; END IF;

  IF TG_TABLE_NAME = 'organization_plan_documents' THEN
    IF assigned_track <> 'tachi'
       OR assigned_setting NOT IN ('mainstream_personal_eligibility', 'mainstream_institutional_inclusion') THEN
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
  ELSIF assigned_track <> 'ecological_tala' OR assigned_setting <> 'special_ed_kindergarten' THEN
    RAISE EXCEPTION 'primary_plan_setting_mismatch' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_organization_primary_plan_setting() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.approve_organization_tachi_plan(
  p_organization_id UUID,
  p_child_id UUID,
  p_document_id UUID,
  p_actor_id UUID
) RETURNS SETOF public.organization_plan_documents
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.organization_memberships
    WHERE organization_id = p_organization_id AND user_id = p_actor_id
      AND status = 'approved' AND organization_role = 'manager'
  ) THEN
    RAISE EXCEPTION 'organization_manager_required' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.school_clinic_children
    WHERE id = p_child_id AND organization_id = p_organization_id AND active_track = 'tachi'
    FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'child_tachi_track_required' USING ERRCODE = '23505'; END IF;
  RETURN QUERY
    UPDATE public.organization_plan_documents
      SET status = 'approved',
          institutional_approved_by = p_actor_id,
          institutional_approved_at = now(),
          updated_by = p_actor_id,
          updated_at = now(),
          version = version + 1
    WHERE id = p_document_id AND organization_id = p_organization_id AND child_id = p_child_id
      AND document_type = 'tachi_inclusion_plan' AND status = 'submitted' AND archived_at IS NULL
    RETURNING *;
  IF NOT FOUND THEN RAISE EXCEPTION 'tachi_plan_not_submitted' USING ERRCODE = 'P0002'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.approve_organization_tachi_plan(UUID, UUID, UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_organization_tachi_plan(UUID, UUID, UUID, UUID)
  TO service_role;

CREATE OR REPLACE FUNCTION public.get_organization_child_track_archive(
  p_organization_id UUID,
  p_child_id UUID,
  p_actor_id UUID
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  is_manager BOOLEAN;
  child_track TEXT;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.organization_memberships
    WHERE organization_id = p_organization_id AND user_id = p_actor_id
      AND status = 'approved' AND organization_role = 'manager'
  ) INTO is_manager;
  IF NOT is_manager AND NOT EXISTS (
    SELECT 1 FROM public.organization_memberships AS membership
    JOIN public.school_clinic_child_assignments AS assignment
      ON assignment.organization_id = membership.organization_id
     AND assignment.therapist_id = membership.user_id
    WHERE membership.organization_id = p_organization_id AND membership.user_id = p_actor_id
      AND membership.status = 'approved' AND assignment.child_id = p_child_id
      AND assignment.status = 'פעילה'
  ) THEN
    RAISE EXCEPTION 'organization_child_access_denied' USING ERRCODE = '42501';
  END IF;
  SELECT active_track INTO child_track FROM public.school_clinic_children
    WHERE id = p_child_id AND organization_id = p_organization_id;
  IF child_track IS NULL THEN RAISE EXCEPTION 'organization_child_not_found' USING ERRCODE = 'P0002'; END IF;
  RETURN jsonb_build_object(
    'activeTrack', child_track,
    'documents', COALESCE((
      SELECT jsonb_agg(to_jsonb(document) ORDER BY document.archived_at DESC)
      FROM public.organization_plan_documents AS document
      WHERE document.organization_id = p_organization_id AND document.child_id = p_child_id
        AND document.archived_at IS NOT NULL
    ), '[]'::jsonb),
    'ecologicalPlans', COALESCE((
      SELECT jsonb_agg(to_jsonb(plan) ORDER BY plan.archived_at DESC)
      FROM public.organization_ecological_plans AS plan
      WHERE plan.organization_id = p_organization_id AND plan.child_id = p_child_id
        AND plan.archived_at IS NOT NULL
    ), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.get_organization_child_track_archive(UUID, UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_organization_child_track_archive(UUID, UUID, UUID)
  TO service_role;

NOTIFY pgrst, 'reload schema';
