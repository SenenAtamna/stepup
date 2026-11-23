-- Keep an expected-version mismatch distinguishable from PostgreSQL's
-- transaction-serialization retry signal. The API returns the marker as 409.
CREATE OR REPLACE FUNCTION public.save_private_shared_plan(
  p_child_id UUID,
  p_plan_id UUID,
  p_school_year TEXT,
  p_setting_type TEXT,
  p_period TEXT,
  p_plan_type TEXT,
  p_content JSONB,
  p_status TEXT,
  p_expected_version INTEGER
) RETURNS SETOF public.private_shared_plans
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  actor UUID := auth.uid();
  owner_id UUID;
  current_plan public.private_shared_plans%ROWTYPE;
  saved public.private_shared_plans%ROWTYPE;
  contributor_count INTEGER;
  domain_count INTEGER;
BEGIN
  IF actor IS NULL OR p_school_year IS NULL
     OR length(trim(p_school_year)) NOT BETWEEN 1 AND 30
     OR p_period NOT IN ('beginning', 'mid', 'end')
     OR p_plan_type NOT IN ('shared_tahi', 'shared_tala')
     OR p_status NOT IN ('draft', 'submitted')
     OR p_expected_version IS NULL OR p_expected_version < 0
     OR p_content IS NULL OR jsonb_typeof(p_content) <> 'object' THEN
    RAISE EXCEPTION 'private_shared_plan_input_invalid' USING ERRCODE = '22023';
  END IF;
  SELECT therapist_id INTO owner_id
    FROM public.children
   WHERE id = p_child_id AND organization_id IS NULL
   FOR UPDATE;
  IF owner_id IS NULL THEN RAISE EXCEPTION 'private_child_not_found' USING ERRCODE = '42501'; END IF;
  IF actor <> owner_id AND NOT EXISTS (
    SELECT 1 FROM public.private_child_plan_access
     WHERE child_id = p_child_id AND collaborator_id = actor
       AND status = 'accepted' AND permission = 'contributor'
  ) THEN RAISE EXCEPTION 'private_plan_edit_denied' USING ERRCODE = '42501'; END IF;
  IF (p_plan_id IS NULL OR p_status = 'submitted')
     AND NOT public.private_plan_teacher_qualified(actor) THEN
    RAISE EXCEPTION 'private_plan_teacher_required' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.private_child_educational_settings
     WHERE child_id = p_child_id AND school_year = trim(p_school_year)
       AND setting_type = p_setting_type
       AND (
         (p_plan_type = 'shared_tahi' AND setting_type IN ('mainstream_personal_eligibility', 'mainstream_institutional_inclusion'))
         OR (p_plan_type = 'shared_tala' AND setting_type = 'special_ed_kindergarten')
       )
  ) THEN RAISE EXCEPTION 'private_plan_setting_unsupported' USING ERRCODE = '22023'; END IF;

  IF p_plan_id IS NOT NULL THEN
    SELECT * INTO current_plan FROM public.private_shared_plans
     WHERE id = p_plan_id AND child_id = p_child_id
     FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'private_plan_not_found' USING ERRCODE = '42501'; END IF;
    IF current_plan.status NOT IN ('draft', 'returned') THEN
      RAISE EXCEPTION 'private_plan_not_editable' USING ERRCODE = '42501';
    END IF;
    IF current_plan.version <> p_expected_version THEN
      RAISE EXCEPTION 'private_plan_version_conflict' USING ERRCODE = 'P0001';
    END IF;
    IF current_plan.school_year <> trim(p_school_year)
       OR current_plan.setting_type <> p_setting_type
       OR current_plan.period <> p_period OR current_plan.plan_type <> p_plan_type THEN
      RAISE EXCEPTION 'private_plan_scope_immutable' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.private_shared_plan_versions(plan_id, version, status, content, changed_by)
    VALUES (current_plan.id, current_plan.version, current_plan.status, current_plan.content, actor);
    UPDATE public.private_shared_plans
       SET content = p_content, status = p_status, version = version + 1,
           updated_by = actor, updated_at = now(), review_note = NULL,
           reviewed_by = NULL, reviewed_at = NULL
     WHERE id = current_plan.id
     RETURNING * INTO saved;
  ELSE
    IF p_expected_version <> 0 THEN
      RAISE EXCEPTION 'private_plan_version_conflict' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.private_shared_plans
       WHERE child_id = p_child_id AND school_year = trim(p_school_year)
         AND plan_type = p_plan_type AND period = p_period AND status <> 'archived'
    ) THEN RAISE EXCEPTION 'private_plan_duplicate_active' USING ERRCODE = '23505'; END IF;
    INSERT INTO public.private_shared_plans(
      id, child_id, school_year, setting_type, period, plan_type, status,
      content, version, created_by, updated_by
    ) VALUES (coalesce(p_plan_id, gen_random_uuid()), p_child_id, trim(p_school_year),
      p_setting_type, p_period, p_plan_type, p_status, p_content, 1, actor, actor)
    RETURNING * INTO saved;
  END IF;

  INSERT INTO public.private_shared_plan_contributions(plan_id, contributor_id, content, plan_version, updated_at)
  VALUES (saved.id, actor, p_content, saved.version, now())
  ON CONFLICT (plan_id, contributor_id) DO UPDATE
    SET content = EXCLUDED.content, plan_version = EXCLUDED.plan_version, updated_at = now();

  IF p_status = 'submitted' THEN
    SELECT count(DISTINCT contribution.contributor_id)::INTEGER INTO contributor_count
      FROM public.private_shared_plan_contributions contribution
     WHERE contribution.plan_id = saved.id
       AND (
         contribution.contributor_id = owner_id
         OR EXISTS (
           SELECT 1 FROM public.private_child_plan_access access
            WHERE access.child_id = p_child_id
              AND access.collaborator_id = contribution.contributor_id
              AND access.status = 'accepted' AND access.permission = 'contributor'
         )
       );
    IF contributor_count < 2 THEN
      RAISE EXCEPTION 'private_plan_two_contributors_required' USING ERRCODE = '22023';
    END IF;
    IF p_plan_type = 'shared_tahi' THEN
      SELECT count(DISTINCT row->'values'->>'functional_domain')::INTEGER
        INTO domain_count
        FROM jsonb_array_elements(coalesce(p_content->'repeatSections'->'functional_profile', '[]'::jsonb)) row;
      IF domain_count <> 6
         OR jsonb_array_length(coalesce(p_content->'repeatSections'->'functional_profile', '[]'::jsonb)) <> 6
         OR EXISTS (
           SELECT 1 FROM unnest(ARRAY[
             'כישורי חיים והתארגנות', 'לימודי', 'מוטורי / חושי',
             'רגשי / התנהגותי', 'חברתי', 'שפתי / תקשורתי'
           ]::TEXT[]) AS expected(domain)
            WHERE NOT EXISTS (
              SELECT 1
                FROM jsonb_array_elements(coalesce(p_content->'repeatSections'->'functional_profile', '[]'::jsonb)) row
               WHERE row->'values'->>'functional_domain' = expected.domain
            )
         ) THEN
        RAISE EXCEPTION 'private_tahi_six_domains_required' USING ERRCODE = '22023';
      END IF;
      IF jsonb_typeof(p_content->'repeatSections'->'tachi_goals') <> 'array'
         OR jsonb_array_length(coalesce(p_content->'repeatSections'->'tachi_goals', '[]'::jsonb)) = 0
         OR EXISTS (
           SELECT 1
             FROM jsonb_array_elements(coalesce(p_content->'repeatSections'->'tachi_goals', '[]'::jsonb)) goal
            WHERE length(trim(coalesce(goal->'values'->>'goal_area', ''))) = 0
               OR length(trim(coalesce(goal->'values'->>'annual_goal', ''))) = 0
               OR length(trim(coalesce(goal->'values'->>'class_curriculum_link', ''))) = 0
               OR length(trim(coalesce(goal->'values'->>'goal_baseline', ''))) = 0
               OR length(trim(coalesce(goal->'values'->>'goal_success_criteria', ''))) = 0
               OR length(trim(coalesce(goal->'values'->>'goal_timeframe', ''))) = 0
               OR length(trim(coalesce(goal->'values'->>'goal_responsible_role', ''))) = 0
               OR length(trim(coalesce(goal->'values'->>'goal_responsible_person_id', ''))) = 0
               OR jsonb_typeof(goal->'objectives') <> 'array'
               OR jsonb_array_length(coalesce(goal->'objectives', '[]'::jsonb)) <> 3
               OR EXISTS (
                 SELECT 1
                   FROM jsonb_array_elements(coalesce(goal->'objectives', '[]'::jsonb)) objective
                  WHERE length(trim(coalesce(objective->'values'->>'objective', ''))) = 0
                     OR length(trim(coalesce(objective->'values'->>'success_criteria', ''))) = 0
                     OR length(trim(coalesce(objective->'values'->>'timeframe', ''))) = 0
                     OR length(trim(coalesce(objective->'values'->>'accommodations', ''))) = 0
                     OR length(trim(coalesce(objective->'values'->>'responsible_role', ''))) = 0
                     OR length(trim(coalesce(objective->'values'->>'responsible_person_id', ''))) = 0
                     OR jsonb_typeof(objective->'values'->'accommodation_types') <> 'array'
                     OR jsonb_array_length(coalesce(objective->'values'->'accommodation_types', '[]'::jsonb)) = 0
               )
         ) THEN
        RAISE EXCEPTION 'private_tahi_submission_requirements_missing' USING ERRCODE = '22023';
      END IF;
    ELSE
      IF jsonb_typeof(p_content->'repeatSections'->'shared_ecological_goals') <> 'array'
         OR jsonb_array_length(coalesce(p_content->'repeatSections'->'shared_ecological_goals', '[]'::jsonb)) = 0
         OR EXISTS (
           SELECT 1
             FROM jsonb_array_elements(coalesce(p_content->'repeatSections'->'shared_ecological_goals', '[]'::jsonb)) goal
            WHERE jsonb_typeof(goal->'values'->'target_environments') <> 'array'
               OR jsonb_array_length(coalesce(goal->'values'->'target_environments', '[]'::jsonb)) = 0
               OR length(trim(coalesce(goal->'values'->>'measurable_objectives', ''))) = 0
               OR length(trim(coalesce(goal->'values'->>'measurable_success_indicators', ''))) = 0
               OR length(trim(coalesce(goal->'values'->>'timeframe', ''))) = 0
         ) THEN
        RAISE EXCEPTION 'private_tala_submission_requirements_missing' USING ERRCODE = '22023';
      END IF;
    END IF;
  END IF;
  RETURN NEXT saved;
END;
$$;
REVOKE ALL ON FUNCTION public.save_private_shared_plan(UUID, UUID, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_private_shared_plan(UUID, UUID, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT, INTEGER) TO authenticated;
NOTIFY pgrst, 'reload schema';
