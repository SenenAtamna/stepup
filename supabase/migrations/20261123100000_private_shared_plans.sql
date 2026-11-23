-- Private annual education settings and explicitly shared, versioned plans.
-- This migration intentionally grants no direct client table access; all
-- operations are authenticated RPCs or API-server reads after authorization.

CREATE TABLE public.private_child_educational_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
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
  UNIQUE (child_id, school_year)
);

CREATE TABLE public.private_child_plan_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  collaborator_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  permission TEXT NOT NULL CHECK (permission IN ('viewer', 'contributor')),
  can_review BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked')),
  invited_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  accepted_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (child_id, collaborator_id)
);
CREATE INDEX private_child_plan_access_collaborator_idx
  ON public.private_child_plan_access(collaborator_id, status);

CREATE TABLE public.private_shared_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  school_year TEXT NOT NULL CHECK (length(trim(school_year)) BETWEEN 1 AND 30),
  setting_type TEXT NOT NULL CHECK (setting_type IN (
    'rehabilitative_daycare',
    'special_ed_kindergarten',
    'special_ed_class_in_regular_school',
    'special_ed_school',
    'mainstream_personal_eligibility',
    'mainstream_institutional_inclusion'
  )),
  period TEXT NOT NULL CHECK (period IN ('beginning', 'mid', 'end')),
  plan_type TEXT NOT NULL CHECK (plan_type IN ('shared_tahi', 'shared_tala')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'returned', 'approved', 'locked', 'archived')),
  content JSONB NOT NULL DEFAULT '{"values":{}}'::jsonb CHECK (jsonb_typeof(content) = 'object'),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  updated_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  review_note TEXT,
  reviewed_by UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  reviewed_at TIMESTAMPTZ,
  locked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX private_shared_plans_one_active_scope
  ON public.private_shared_plans(child_id, school_year, plan_type, period)
  WHERE status <> 'archived';
CREATE INDEX private_shared_plans_child_year_idx
  ON public.private_shared_plans(child_id, school_year, plan_type, period);

CREATE TABLE public.private_shared_plan_contributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES public.private_shared_plans(id) ON DELETE CASCADE,
  contributor_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  content JSONB NOT NULL CHECK (jsonb_typeof(content) = 'object'),
  plan_version INTEGER NOT NULL CHECK (plan_version > 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (plan_id, contributor_id)
);

CREATE TABLE public.private_shared_plan_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES public.private_shared_plans(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK (version > 0),
  status TEXT NOT NULL,
  content JSONB NOT NULL CHECK (jsonb_typeof(content) = 'object'),
  changed_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  change_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (plan_id, version)
);

DO $$
DECLARE
  relation_name TEXT;
BEGIN
  FOREACH relation_name IN ARRAY ARRAY[
    'private_child_educational_settings',
    'private_child_plan_access',
    'private_shared_plans',
    'private_shared_plan_contributions',
    'private_shared_plan_versions'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', relation_name);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', relation_name);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', relation_name);
  END LOOP;
END
$$;

CREATE OR REPLACE FUNCTION public.private_plan_teacher_qualified(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.profiles
     WHERE id = p_user_id
        AND lower(coalesce(profession, '')) ~ '(גננת|מחנכ|kindergarten_teacher|class_teacher)'
  );
$$;
REVOKE ALL ON FUNCTION public.private_plan_teacher_qualified(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.list_private_child_educational_settings(p_child_id UUID)
RETURNS SETOF public.private_child_educational_settings
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.children
     WHERE id = p_child_id AND therapist_id = auth.uid() AND organization_id IS NULL
  ) THEN
    RAISE EXCEPTION 'private_child_access_denied' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT * FROM public.private_child_educational_settings
     WHERE child_id = p_child_id
     ORDER BY school_year DESC;
END;
$$;
REVOKE ALL ON FUNCTION public.list_private_child_educational_settings(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_private_child_educational_settings(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_private_child_educational_setting(
  p_child_id UUID,
  p_school_year TEXT,
  p_setting_type TEXT
) RETURNS SETOF public.private_child_educational_settings
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL OR p_school_year IS NULL
     OR length(trim(p_school_year)) NOT BETWEEN 1 AND 30
     OR (p_setting_type IS NOT NULL AND p_setting_type NOT IN (
       'rehabilitative_daycare', 'special_ed_kindergarten',
       'special_ed_class_in_regular_school', 'special_ed_school',
       'mainstream_personal_eligibility', 'mainstream_institutional_inclusion'
     )) THEN
    RAISE EXCEPTION 'private_child_setting_invalid' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.children
   WHERE id = p_child_id AND therapist_id = auth.uid() AND organization_id IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'private_child_access_denied' USING ERRCODE = '42501';
  END IF;
  IF p_setting_type IS NULL THEN
    DELETE FROM public.private_child_educational_settings
     WHERE child_id = p_child_id AND school_year = trim(p_school_year);
    RETURN;
  END IF;
  RETURN QUERY
    INSERT INTO public.private_child_educational_settings(child_id, school_year, setting_type, updated_by)
    VALUES (p_child_id, trim(p_school_year), p_setting_type, auth.uid())
    ON CONFLICT (child_id, school_year) DO UPDATE
      SET setting_type = EXCLUDED.setting_type, updated_by = auth.uid(), updated_at = now()
    RETURNING *;
END;
$$;
REVOKE ALL ON FUNCTION public.set_private_child_educational_setting(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_private_child_educational_setting(UUID, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_private_child_plan_invitation(
  p_child_id UUID,
  p_collaborator_id UUID,
  p_permission TEXT,
  p_can_review BOOLEAN DEFAULT false
) RETURNS public.private_child_plan_access
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  saved public.private_child_plan_access%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR p_collaborator_id = auth.uid()
     OR p_permission NOT IN ('viewer', 'contributor')
     OR (p_can_review AND p_permission <> 'contributor') THEN
    RAISE EXCEPTION 'private_plan_invitation_invalid' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.children
   WHERE id = p_child_id AND therapist_id = auth.uid() AND organization_id IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'private_child_access_denied' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_collaborator_id) THEN
    RAISE EXCEPTION 'private_plan_collaborator_missing' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.private_child_plan_access(
    child_id, collaborator_id, permission, can_review, status, invited_by,
    accepted_at, revoked_at, updated_at
  ) VALUES (p_child_id, p_collaborator_id, p_permission, p_can_review, 'pending',
            auth.uid(), NULL, NULL, now())
  ON CONFLICT (child_id, collaborator_id) DO UPDATE SET
    permission = EXCLUDED.permission, can_review = EXCLUDED.can_review,
    status = 'pending', invited_by = auth.uid(), accepted_at = NULL,
    revoked_at = NULL, updated_at = now()
  RETURNING * INTO saved;
  RETURN saved;
END;
$$;
REVOKE ALL ON FUNCTION public.create_private_child_plan_invitation(UUID, UUID, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_private_child_plan_invitation(UUID, UUID, TEXT, BOOLEAN) TO authenticated;

CREATE OR REPLACE FUNCTION public.accept_private_child_plan_invitation(p_access_id UUID)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE target_child UUID;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  SELECT child_id INTO target_child FROM public.private_child_plan_access
   WHERE id = p_access_id AND collaborator_id = auth.uid() AND status = 'pending';
  IF target_child IS NULL THEN RETURN false; END IF;
  PERFORM 1 FROM public.children WHERE id = target_child AND organization_id IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.private_child_plan_access
     SET status = 'accepted', accepted_at = now(), updated_at = now()
   WHERE id = p_access_id AND collaborator_id = auth.uid() AND status = 'pending';
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.accept_private_child_plan_invitation(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_private_child_plan_invitation(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.revoke_private_child_plan_access(p_access_id UUID)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE target_child UUID;
BEGIN
  SELECT child_id INTO target_child FROM public.private_child_plan_access
   WHERE id = p_access_id AND invited_by = auth.uid();
  IF target_child IS NULL THEN RETURN false; END IF;
  PERFORM 1 FROM public.children
   WHERE id = target_child AND therapist_id = auth.uid() AND organization_id IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.private_child_plan_access
     SET status = 'revoked', revoked_at = now(), updated_at = now()
   WHERE id = p_access_id AND invited_by = auth.uid() AND status <> 'revoked';
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.revoke_private_child_plan_access(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_private_child_plan_access(UUID) TO authenticated;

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
      RAISE EXCEPTION 'private_plan_version_conflict' USING ERRCODE = '40001';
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
      RAISE EXCEPTION 'private_plan_version_conflict' USING ERRCODE = '40001';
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

CREATE OR REPLACE FUNCTION public.review_private_shared_plan(
  p_plan_id UUID,
  p_decision TEXT,
  p_note TEXT
) RETURNS SETOF public.private_shared_plans
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE plan_row public.private_shared_plans%ROWTYPE;
DECLARE child_owner UUID;
DECLARE contributor_count INTEGER;
BEGIN
  SELECT child_id INTO plan_row.child_id
    FROM public.private_shared_plans WHERE id = p_plan_id;
  IF plan_row.child_id IS NULL THEN RAISE EXCEPTION 'private_plan_not_found' USING ERRCODE = 'P0002'; END IF;
  PERFORM 1 FROM public.children
   WHERE id = plan_row.child_id AND organization_id IS NULL
   FOR UPDATE;
  SELECT * INTO plan_row FROM public.private_shared_plans WHERE id = p_plan_id FOR UPDATE;
  SELECT therapist_id INTO child_owner FROM public.children WHERE id = plan_row.child_id;
  IF auth.uid() IS NULL OR plan_row.status <> 'submitted'
     OR p_decision NOT IN ('approve', 'return')
     OR (p_decision = 'return' AND length(trim(coalesce(p_note, ''))) = 0)
     OR length(coalesce(p_note, '')) > 2000 THEN
    RAISE EXCEPTION 'private_plan_review_input_invalid' USING ERRCODE = '22023';
  END IF;
   IF NOT (
     (auth.uid() = child_owner AND public.private_plan_teacher_qualified(auth.uid()))
     OR EXISTS (
       SELECT 1 FROM public.private_child_plan_access
        WHERE child_id = plan_row.child_id AND collaborator_id = auth.uid()
          AND status = 'accepted' AND permission = 'contributor'
          AND (can_review = true OR public.private_plan_teacher_qualified(auth.uid()))
     )
   ) THEN RAISE EXCEPTION 'private_plan_review_denied' USING ERRCODE = '42501'; END IF;
  SELECT count(DISTINCT contributor.contributor_id)::INTEGER INTO contributor_count
    FROM public.private_shared_plan_contributions contributor
   WHERE contributor.plan_id = p_plan_id
     AND (contributor.contributor_id = child_owner OR EXISTS (
       SELECT 1 FROM public.private_child_plan_access access
        WHERE access.child_id = plan_row.child_id AND access.collaborator_id = contributor.contributor_id
          AND access.status = 'accepted' AND access.permission = 'contributor'
     ));
  IF contributor_count < 2 THEN
    RAISE EXCEPTION 'private_plan_two_contributors_required' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.private_shared_plan_versions(plan_id, version, status, content, changed_by, change_note)
  VALUES (plan_row.id, plan_row.version, plan_row.status, plan_row.content, auth.uid(), p_note);
  RETURN QUERY UPDATE public.private_shared_plans
    SET status = CASE p_decision WHEN 'approve' THEN 'approved' ELSE 'returned' END,
        version = version + 1, updated_by = auth.uid(), updated_at = now(),
        review_note = nullif(trim(coalesce(p_note, '')), ''),
        reviewed_by = auth.uid(), reviewed_at = now()
    WHERE id = p_plan_id RETURNING *;
END;
$$;
REVOKE ALL ON FUNCTION public.review_private_shared_plan(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_private_shared_plan(UUID, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.lock_private_shared_plan(p_plan_id UUID)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE target_child UUID;
BEGIN
  SELECT child_id INTO target_child FROM public.private_shared_plans WHERE id = p_plan_id;
  IF target_child IS NULL THEN RETURN false; END IF;
  PERFORM 1 FROM public.children WHERE id = target_child AND therapist_id = auth.uid()
    AND organization_id IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public.private_shared_plan_versions(plan_id, version, status, content, changed_by)
    SELECT id, version, status, content, auth.uid()
      FROM public.private_shared_plans
     WHERE id = p_plan_id AND child_id = target_child AND status <> 'locked';
  UPDATE public.private_shared_plans
     SET status = 'locked', version = version + 1, locked_at = now(),
         updated_by = auth.uid(), updated_at = now()
   WHERE id = p_plan_id AND child_id = target_child AND status <> 'locked';
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.lock_private_shared_plan(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lock_private_shared_plan(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_private_shared_plan(p_plan_id UUID)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE target_child UUID;
BEGIN
  SELECT child_id INTO target_child FROM public.private_shared_plans WHERE id = p_plan_id;
  IF target_child IS NULL THEN RETURN false; END IF;
  PERFORM 1 FROM public.children WHERE id = target_child AND therapist_id = auth.uid()
    AND organization_id IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  DELETE FROM public.private_shared_plans WHERE id = p_plan_id AND child_id = target_child;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.delete_private_shared_plan(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_private_shared_plan(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_private_child_with_setting(
  p_child_id UUID,
  p_name TEXT,
  p_age INTEGER,
  p_gender TEXT DEFAULT 'זכר',
  p_school_year TEXT DEFAULT NULL,
  p_setting_type TEXT DEFAULT NULL
) RETURNS SETOF public.children
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE created_child public.children%ROWTYPE;
BEGIN
  IF p_setting_type IS NOT NULL AND (
    p_school_year IS NULL OR length(trim(p_school_year)) NOT BETWEEN 1 AND 30
    OR p_setting_type NOT IN (
      'rehabilitative_daycare', 'special_ed_kindergarten',
      'special_ed_class_in_regular_school', 'special_ed_school',
      'mainstream_personal_eligibility', 'mainstream_institutional_inclusion'
    )
  ) THEN RAISE EXCEPTION 'private_child_setting_invalid' USING ERRCODE = '22023'; END IF;
  SELECT * INTO created_child
    FROM public.create_child_for_current_user(p_child_id, p_name, p_age, p_gender, NULL);
  IF p_setting_type IS NOT NULL THEN
    INSERT INTO public.private_child_educational_settings(child_id, school_year, setting_type, updated_by)
    VALUES (created_child.id, trim(p_school_year), p_setting_type, auth.uid());
  END IF;
  RETURN NEXT created_child;
END;
$$;
REVOKE ALL ON FUNCTION public.create_private_child_with_setting(UUID, TEXT, INTEGER, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_private_child_with_setting(UUID, TEXT, INTEGER, TEXT, TEXT, TEXT) TO authenticated;
