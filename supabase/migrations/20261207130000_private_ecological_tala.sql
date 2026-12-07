-- Private ecological TALA is isolated from organization-owned ecological work.
-- Apply only after 20261207120000_instant_share_codes.sql.

CREATE TABLE public.private_ecological_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('viewer', 'contributor')),
  status TEXT NOT NULL DEFAULT 'accepted' CHECK (status IN ('accepted', 'revoked')),
  granted_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  UNIQUE (child_id, user_id),
  CHECK ((status = 'accepted' AND revoked_at IS NULL) OR (status = 'revoked' AND revoked_at IS NOT NULL))
);

CREATE TABLE public.private_ecological_contributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  school_year TEXT NOT NULL CHECK (length(trim(school_year)) BETWEEN 1 AND 30),
  period TEXT NOT NULL CHECK (period IN ('beginning', 'mid', 'end')),
  author_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  profession TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  content JSONB NOT NULL CHECK (jsonb_typeof(content) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (child_id, school_year, period, author_id, profession, version)
);
CREATE INDEX private_ecological_contributions_latest_idx
  ON public.private_ecological_contributions(child_id, school_year, period, author_id, profession, version DESC);

CREATE TABLE public.private_ecological_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  school_year TEXT NOT NULL CHECK (length(trim(school_year)) BETWEEN 1 AND 30),
  period TEXT NOT NULL CHECK (period IN ('beginning', 'mid', 'end')),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('draft', 'final')),
  version INTEGER NOT NULL CHECK (version > 0),
  selected_contribution_ids UUID[] NOT NULL CHECK (cardinality(selected_contribution_ids) > 0),
  content JSONB NOT NULL CHECK (jsonb_typeof(content) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (child_id, school_year, period, version)
);
CREATE INDEX private_ecological_plans_visible_idx
  ON public.private_ecological_plans(child_id, school_year, period, status, version DESC);

CREATE TABLE public.private_ecological_audit (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  actor_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('contribution', 'plan', 'revoke_access')),
  record_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.private_ecological_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.private_ecological_contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.private_ecological_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.private_ecological_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.private_ecological_access, public.private_ecological_contributions,
  public.private_ecological_plans, public.private_ecological_audit FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.private_ecological_access, public.private_ecological_contributions,
  public.private_ecological_plans, public.private_ecological_audit TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.private_ecological_audit_id_seq TO service_role;

CREATE OR REPLACE FUNCTION public.private_ecological_profession(p_label TEXT)
RETURNS TEXT
LANGUAGE SQL
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN lower(trim(p_label)) IN ('kindergarten_teacher', 'kindergarten', 'גננת', 'גנן') THEN 'kindergarten_teacher'
    WHEN p_label ~* 'speech[_ -]language|קלינ|שפה ותקשורת' THEN 'speech_language_pathologist'
    WHEN p_label ~* 'occupational[_ -]therap|ריפוי בעיסוק|מרפא' THEN 'occupational_therapist'
    WHEN p_label ~* 'physical[_ -]therap|physiotherap|פיזיותרפ' THEN 'physical_therapist'
    WHEN p_label ~* 'special[_ -]ed|class_teacher|חינוך מיוחד|הוראה מותאמת|מחנכ' THEN 'class_teacher'
    WHEN p_label ~* 'behavior(al)?[_ -]analyst|aba|ניתוח התנהגות|מנתח.*התנהגות' THEN 'behavior_analyst'
    WHEN p_label ~* 'emotional[_ -]therap|psycholog|טיפול רגשי|מטפל.*רגשי' THEN 'emotional_therapist'
    ELSE NULL
  END
$$;
REVOKE ALL ON FUNCTION public.private_ecological_profession(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.private_ecological_profession(TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.private_ecological_work(
  p_actor UUID,
  p_child UUID,
  p_year TEXT,
  p_period TEXT,
  p_action TEXT DEFAULT 'read',
  p_payload JSONB DEFAULT '{}'::JSONB
) RETURNS JSONB
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_child JSONB;
  v_owner UUID;
  v_organization UUID;
  v_access public.private_ecological_access%ROWTYPE;
  v_is_owner BOOLEAN := false;
  v_role TEXT;
  v_profession TEXT;
  v_author_name TEXT;
  v_age INTEGER;
  v_contributions JSONB := '[]'::JSONB;
  v_plans JSONB := '[]'::JSONB;
  v_sources JSONB := '[]'::JSONB;
  v_content JSONB;
  v_selected INTEGER;
  v_source_ids UUID[];
  v_version INTEGER;
  v_expected INTEGER;
  v_id UUID;
  v_target UUID;
BEGIN
  IF auth.role() <> 'service_role'
     OR p_actor IS NULL
     OR p_action NOT IN ('read', 'contribution', 'plan', 'access_list', 'revoke_access', 'shared_list') THEN
    RAISE EXCEPTION 'private_ecological_forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_action = 'shared_list' THEN
    RETURN jsonb_build_object(
      'shares',
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'accessId', a.id,
          'childId', c.id,
          'childName', COALESCE(to_jsonb(c)->>'name', 'ילד/ה'),
          'ownerName', COALESCE(owner_profile.full_name, 'בעל/ת התיק'),
          'role', a.role,
          'createdAt', a.created_at
        ) ORDER BY a.created_at DESC)
        FROM public.private_ecological_access a
        JOIN public.children c ON c.id = a.child_id AND c.organization_id IS NULL
        LEFT JOIN public.profiles owner_profile ON owner_profile.id = c.therapist_id
        WHERE a.user_id = p_actor AND a.status = 'accepted'
      ), '[]'::JSONB)
    );
  END IF;

  IF p_child IS NULL
     OR (p_action NOT IN ('access_list', 'revoke_access')
       AND (p_year IS NULL OR length(trim(p_year)) NOT BETWEEN 1 AND 30
         OR p_period NOT IN ('beginning', 'mid', 'end'))) THEN
    RAISE EXCEPTION 'private_ecological_invalid_scope' USING ERRCODE = '22023';
  END IF;

  -- Serialize every operation child-first, matching private sharing RPC lock order.
  SELECT to_jsonb(c) INTO v_child
    FROM public.children c
   WHERE c.id = p_child
   FOR UPDATE;
  IF v_child IS NULL THEN
    RAISE EXCEPTION 'private_ecological_forbidden' USING ERRCODE = '42501';
  END IF;
  v_owner := NULLIF(v_child->>'therapist_id', '')::UUID;
  v_organization := NULLIF(v_child->>'organization_id', '')::UUID;
  IF v_owner IS NULL OR v_organization IS NOT NULL THEN
    RAISE EXCEPTION 'private_ecological_forbidden' USING ERRCODE = '42501';
  END IF;
  v_is_owner := v_owner = p_actor;

  SELECT * INTO v_access
    FROM public.private_ecological_access
   WHERE child_id = p_child AND user_id = p_actor
   FOR UPDATE;
  IF v_is_owner THEN
    v_role := 'owner';
  ELSIF v_access.status = 'accepted' THEN
    v_role := v_access.role;
  ELSE
    RAISE EXCEPTION 'private_ecological_forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT public.private_ecological_profession(profile.profession),
         COALESCE(profile.full_name, 'חבר/ת צוות')
    INTO v_profession, v_author_name
    FROM public.profiles profile
   WHERE profile.id = p_actor;
  IF v_profession IS NULL THEN
    v_profession := NULL;
  END IF;
  v_author_name := COALESCE(v_author_name, 'חבר/ת צוות');
  IF COALESCE(v_child->>'age', '') ~ '^[0-9]{1,2}$' THEN
    v_age := (v_child->>'age')::INTEGER;
  ELSIF COALESCE(v_child->>'age', '') ~ '^[0-9]{1,2}[^0-9]' THEN
    v_age := substring(v_child->>'age' FROM '^[0-9]{1,2}')::INTEGER;
  END IF;
  IF v_age NOT BETWEEN 3 AND 18 THEN
    v_age := NULL;
  END IF;

  IF p_action = 'access_list' OR p_action = 'revoke_access' THEN
    IF NOT v_is_owner THEN
      RAISE EXCEPTION 'private_ecological_owner_required' USING ERRCODE = '42501';
    END IF;
    IF p_action = 'access_list' THEN
      RETURN jsonb_build_object(
        'access',
        COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'id', a.id, 'userId', a.user_id, 'role', a.role, 'status', a.status,
            'createdAt', a.created_at, 'revokedAt', a.revoked_at,
            'fullName', COALESCE(profile.full_name, 'חבר/ת צוות'),
            'profession', profile.profession
          ) ORDER BY a.created_at DESC)
          FROM public.private_ecological_access a
          JOIN public.profiles profile ON profile.id = a.user_id
          WHERE a.child_id = p_child
        ), '[]'::JSONB)
      );
    END IF;
    v_target := NULLIF(p_payload->>'accessId', '')::UUID;
    UPDATE public.private_ecological_access
       SET status = 'revoked', revoked_at = now()
     WHERE id = v_target AND child_id = p_child AND status = 'accepted'
     RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'private_ecological_access_unavailable' USING ERRCODE = 'P0002';
    END IF;
    INSERT INTO public.private_ecological_audit(child_id, actor_id, action, record_id)
      VALUES (p_child, p_actor, 'revoke_access', v_id);
    RETURN jsonb_build_object('ok', true);
  END IF;

  IF p_action = 'contribution' THEN
    IF (NOT v_is_owner AND v_role <> 'contributor') OR v_profession IS NULL THEN
      RAISE EXCEPTION 'private_ecological_contributor_required' USING ERRCODE = '42501';
    END IF;
    SELECT COALESCE(MAX(version), 0) INTO v_version
      FROM public.private_ecological_contributions
     WHERE child_id = p_child AND school_year = p_year AND period = p_period
       AND author_id = p_actor AND profession = v_profession;
    v_expected := NULLIF(p_payload->>'expectedVersion', '')::INTEGER;
    IF v_expected IS DISTINCT FROM v_version THEN
      RAISE EXCEPTION 'private_ecological_stale' USING ERRCODE = '40001';
    END IF;
    INSERT INTO public.private_ecological_contributions(
      child_id, school_year, period, author_id, profession, version, content
    ) VALUES (
      p_child, p_year, p_period, p_actor, v_profession, v_version + 1, p_payload->'content'
    ) RETURNING id INTO v_id;
    INSERT INTO public.private_ecological_audit(child_id, actor_id, action, record_id)
      VALUES (p_child, p_actor, 'contribution', v_id);
  ELSIF p_action = 'plan' AND NOT v_is_owner THEN
    RAISE EXCEPTION 'private_ecological_owner_required' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(latest)), '[]'::JSONB) INTO v_contributions
    FROM (
      SELECT DISTINCT ON (contribution.author_id, contribution.profession)
             contribution.id, contribution.child_id, contribution.school_year,
             contribution.period, contribution.author_id,
             COALESCE(profile.full_name, 'חבר/ת צוות') AS author_name,
             contribution.profession, contribution.version, contribution.created_at,
             contribution.content
        FROM public.private_ecological_contributions contribution
        JOIN public.profiles profile ON profile.id = contribution.author_id
       WHERE contribution.child_id = p_child
         AND contribution.school_year = p_year
         AND contribution.period = p_period
         AND (v_is_owner OR contribution.author_id = p_actor)
         AND (
           contribution.author_id = v_owner
           OR EXISTS (
             SELECT 1 FROM public.private_ecological_access active_access
              WHERE active_access.child_id = p_child
                AND active_access.user_id = contribution.author_id
                AND active_access.status = 'accepted'
                AND active_access.role = 'contributor'
           )
         )
       ORDER BY contribution.author_id, contribution.profession, contribution.version DESC
    ) latest;

  IF p_action = 'plan' THEN
    SELECT COALESCE(MAX(version), 0) INTO v_version
      FROM public.private_ecological_plans
     WHERE child_id = p_child AND school_year = p_year AND period = p_period;
    v_expected := NULLIF(p_payload->>'expectedVersion', '')::INTEGER;
    IF v_expected IS DISTINCT FROM v_version
       OR NULLIF(p_payload->>'configVersion', '')::INTEGER IS DISTINCT FROM 1 THEN
      RAISE EXCEPTION 'private_ecological_stale' USING ERRCODE = '40001';
    END IF;
    IF p_payload->>'status' IS NULL OR p_payload->>'status' NOT IN ('draft', 'final')
       OR jsonb_typeof(p_payload->'sourceIds') <> 'array'
       OR jsonb_typeof(p_payload->'content') <> 'object' THEN
      RAISE EXCEPTION 'private_ecological_invalid_input' USING ERRCODE = '22023';
    END IF;
    SELECT count(DISTINCT value), COALESCE(array_agg(value::UUID), ARRAY[]::UUID[])
      INTO v_selected, v_source_ids
      FROM jsonb_array_elements_text(p_payload->'sourceIds') AS source(value);
    IF v_selected < 1 OR v_selected <> jsonb_array_length(p_payload->'sourceIds') THEN
      RAISE EXCEPTION 'private_ecological_sources_required' USING ERRCODE = '22023';
    END IF;
    SELECT COALESCE(jsonb_agg(item ORDER BY item->>'id'), '[]'::JSONB)
      INTO v_sources
      FROM jsonb_array_elements(v_contributions) AS current_item(item)
     WHERE p_payload->'sourceIds' ? (item->>'id');
    IF jsonb_array_length(v_sources) <> v_selected THEN
      RAISE EXCEPTION 'private_ecological_stale_sources' USING ERRCODE = '40001';
    END IF;
    -- Provenance comes from current rows, never client-submitted source text.
    v_content := jsonb_set(p_payload->'content', '{sources}', v_sources, true);
    INSERT INTO public.private_ecological_plans(
      child_id, school_year, period, owner_id, status, version,
      selected_contribution_ids, content
    ) VALUES (
      p_child, p_year, p_period, p_actor, p_payload->>'status', v_version + 1,
      v_source_ids, v_content
    ) RETURNING id INTO v_id;
    INSERT INTO public.private_ecological_audit(child_id, actor_id, action, record_id)
      VALUES (p_child, p_actor, 'plan', v_id);
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(plan) ORDER BY plan.version DESC), '[]'::JSONB)
    INTO v_plans
    FROM public.private_ecological_plans plan
   WHERE plan.child_id = p_child AND plan.school_year = p_year AND plan.period = p_period
     AND (v_is_owner OR plan.status = 'final');

  RETURN jsonb_build_object(
    'role', v_role,
    'isOwner', v_is_owner,
    'canContribute', v_is_owner OR v_role = 'contributor',
    'currentUserId', p_actor,
    'profession', v_profession,
    'authorName', v_author_name,
    'child', jsonb_build_object('id', p_child, 'name', COALESCE(v_child->>'name', 'ילד/ה'), 'age', v_age),
    'schoolYear', p_year,
    'period', p_period,
    'configVersion', 1,
    'contributions', CASE WHEN v_role = 'viewer' THEN '[]'::JSONB ELSE v_contributions END,
    'plans', v_plans
  );
END
$$;
REVOKE ALL ON FUNCTION public.private_ecological_work(UUID, UUID, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.private_ecological_work(UUID, UUID, TEXT, TEXT, TEXT, JSONB) TO service_role;

ALTER TABLE public.instant_share_codes
  DROP CONSTRAINT instant_share_codes_scope_type_check,
  ADD CONSTRAINT instant_share_codes_scope_type_check
    CHECK (scope_type IN ('report_view', 'private_shared_plan', 'private_ecological_tala'));
ALTER TABLE public.instant_share_codes
  DROP CONSTRAINT instant_share_code_role_scope_check,
  ADD CONSTRAINT instant_share_code_role_scope_check CHECK (
    (scope_type = 'report_view' AND role = 'viewer' AND can_review = false)
    OR (scope_type = 'private_shared_plan' AND role IN ('viewer', 'contributor')
        AND (can_review = false OR role = 'contributor'))
    OR (scope_type = 'private_ecological_tala' AND role IN ('viewer', 'contributor') AND can_review = false)
  );

CREATE OR REPLACE FUNCTION public.create_instant_share_code(
  p_code_hash TEXT, p_scope_type TEXT, p_resource_id UUID, p_child_id UUID,
  p_role TEXT, p_can_review BOOLEAN
) RETURNS TABLE(code_id UUID, expires_at TIMESTAMPTZ)
LANGUAGE PLPGSQL SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_child UUID;
  v_owner UUID;
  v_organization UUID;
BEGIN
  IF auth.uid() IS NULL OR NOT public.check_subscription_allowed()
     OR p_code_hash !~ '^[0-9a-f]{64}$'
     OR p_scope_type NOT IN ('report_view', 'private_shared_plan', 'private_ecological_tala')
     OR p_role NOT IN ('viewer', 'contributor')
     OR (p_can_review AND p_role <> 'contributor')
     OR (p_scope_type = 'report_view' AND (p_role <> 'viewer' OR p_can_review))
     OR (p_scope_type = 'private_ecological_tala' AND p_can_review) THEN
    RAISE EXCEPTION 'instant_share_code_invalid' USING ERRCODE = '22023';
  END IF;

  IF p_scope_type = 'report_view' THEN
    SELECT child_id INTO v_child FROM public.ai_reports
     WHERE id = p_resource_id AND therapist_id = auth.uid()
       AND type IN ('iep', 'iep_archive', 'progress', 'summary');
  ELSIF p_scope_type = 'private_shared_plan' THEN
    SELECT child_id INTO v_child FROM public.private_shared_plans
     WHERE id = p_resource_id AND status <> 'archived';
  ELSE
    v_child := p_resource_id;
    IF p_resource_id <> p_child_id THEN RETURN; END IF;
  END IF;
  IF v_child IS NULL OR v_child <> p_child_id THEN RETURN; END IF;

  SELECT therapist_id, organization_id INTO v_owner, v_organization
    FROM public.children WHERE id = v_child FOR UPDATE;
  IF NOT FOUND OR v_owner <> auth.uid() OR v_organization IS NOT NULL THEN RETURN; END IF;
  IF p_scope_type = 'private_shared_plan' AND NOT EXISTS (
    SELECT 1 FROM public.private_shared_plans
     WHERE id = p_resource_id AND child_id = v_child AND status <> 'archived'
  ) THEN RETURN; END IF;
  IF p_scope_type = 'report_view' AND NOT EXISTS (
    SELECT 1 FROM public.ai_reports
     WHERE id = p_resource_id AND child_id = v_child AND therapist_id = auth.uid()
       AND type IN ('iep', 'iep_archive', 'progress', 'summary')
  ) THEN RETURN; END IF;

  RETURN QUERY INSERT INTO public.instant_share_codes(
    code_hash, scope_type, resource_id, child_id, role, can_review, created_by
  ) VALUES (p_code_hash, p_scope_type, p_resource_id, v_child, p_role, p_can_review, auth.uid())
  RETURNING id, instant_share_codes.expires_at;
END
$$;
REVOKE ALL ON FUNCTION public.create_instant_share_code(TEXT, TEXT, UUID, UUID, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_instant_share_code(TEXT, TEXT, UUID, UUID, TEXT, BOOLEAN) TO authenticated;

CREATE OR REPLACE FUNCTION public.preview_instant_share_code(p_code_hash TEXT)
RETURNS TABLE(
  code_id UUID, scope_type TEXT, resource_id UUID, child_id UUID, role TEXT,
  can_review BOOLEAN, expires_at TIMESTAMPTZ, created_by UUID
)
LANGUAGE PLPGSQL SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_code public.instant_share_codes%ROWTYPE;
  v_owner UUID;
  v_organization UUID;
BEGIN
  IF auth.uid() IS NULL OR NOT public.check_subscription_allowed()
     OR p_code_hash !~ '^[0-9a-f]{64}$' THEN RETURN; END IF;
  SELECT * INTO v_code FROM public.instant_share_codes
   WHERE code_hash = p_code_hash AND redeemed_at IS NULL AND revoked_at IS NULL
     AND expires_at > now() AND created_by <> auth.uid();
  IF NOT FOUND THEN RETURN; END IF;
  SELECT therapist_id, organization_id INTO v_owner, v_organization
    FROM public.children WHERE id = v_code.child_id;
  IF NOT FOUND OR v_owner <> v_code.created_by OR v_organization IS NOT NULL THEN RETURN; END IF;
  IF v_code.scope_type = 'report_view' AND NOT EXISTS (
    SELECT 1 FROM public.ai_reports
     WHERE id = v_code.resource_id AND child_id = v_code.child_id
       AND therapist_id = v_code.created_by AND type IN ('iep', 'iep_archive', 'progress', 'summary')
  ) THEN RETURN; END IF;
  IF v_code.scope_type = 'private_shared_plan' AND NOT EXISTS (
    SELECT 1 FROM public.private_shared_plans
     WHERE id = v_code.resource_id AND child_id = v_code.child_id AND status <> 'archived'
  ) THEN RETURN; END IF;
  IF v_code.scope_type = 'private_ecological_tala' AND (
    v_code.resource_id <> v_code.child_id
    OR NOT EXISTS (SELECT 1 FROM public.children WHERE id = v_code.child_id AND therapist_id = v_code.created_by AND organization_id IS NULL)
  ) THEN RETURN; END IF;
  RETURN QUERY SELECT v_code.id, v_code.scope_type, v_code.resource_id, v_code.child_id,
    v_code.role, v_code.can_review, v_code.expires_at, v_code.created_by;
END
$$;
REVOKE ALL ON FUNCTION public.preview_instant_share_code(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_instant_share_code(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.redeem_instant_share_code(p_code_hash TEXT)
RETURNS TABLE(
  scope_type TEXT, resource_id UUID, child_id UUID, role TEXT, can_review BOOLEAN,
  access_id UUID, redeemed_at TIMESTAMPTZ
)
LANGUAGE PLPGSQL SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_child UUID;
  v_owner UUID;
  v_organization UUID;
  v_code public.instant_share_codes%ROWTYPE;
  v_access_id UUID;
  v_redeemed_at TIMESTAMPTZ;
BEGIN
  IF auth.uid() IS NULL OR NOT public.check_subscription_allowed()
     OR p_code_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'instant_share_unavailable' USING ERRCODE = '22023';
  END IF;
  SELECT child_id INTO v_child FROM public.instant_share_codes WHERE code_hash = p_code_hash;
  IF v_child IS NULL THEN RAISE EXCEPTION 'instant_share_unavailable' USING ERRCODE = 'P0002'; END IF;
  PERFORM id FROM public.children WHERE id = v_child FOR UPDATE;
  SELECT * INTO v_code FROM public.instant_share_codes
   WHERE code_hash = p_code_hash AND child_id = v_child FOR UPDATE;
  SELECT therapist_id, organization_id INTO v_owner, v_organization
    FROM public.children WHERE id = v_child;
  IF NOT FOUND OR v_code.id IS NULL OR v_code.redeemed_at IS NOT NULL
     OR v_code.revoked_at IS NOT NULL OR v_code.expires_at <= now()
     OR v_code.created_by = auth.uid() OR v_owner <> v_code.created_by
     OR v_organization IS NOT NULL THEN
    RAISE EXCEPTION 'instant_share_unavailable' USING ERRCODE = 'P0002';
  END IF;

  IF v_code.scope_type = 'report_view' THEN
    IF v_code.role <> 'viewer' OR v_code.can_review OR NOT EXISTS (
      SELECT 1 FROM public.ai_reports WHERE id = v_code.resource_id AND child_id = v_child
       AND therapist_id = v_code.created_by AND type IN ('iep', 'iep_archive', 'progress', 'summary')
    ) THEN RAISE EXCEPTION 'instant_share_unavailable' USING ERRCODE = 'P0002'; END IF;
    INSERT INTO public.report_share_invitations(
      id, report_id, child_id, invited_by, recipient_email, token_hash, share_source,
      status, expires_at, accepted_by, accepted_at, created_at, updated_at
    ) VALUES (
      gen_random_uuid(), v_code.resource_id, v_child, v_code.created_by, NULL, NULL,
      'instant_code', 'accepted', NULL, auth.uid(), now(), now(), now()
    ) RETURNING id INTO v_access_id;
  ELSIF v_code.scope_type = 'private_shared_plan' THEN
    IF NOT EXISTS (SELECT 1 FROM public.private_shared_plans
      WHERE id = v_code.resource_id AND child_id = v_child AND status <> 'archived') THEN
      RAISE EXCEPTION 'instant_share_unavailable' USING ERRCODE = 'P0002';
    END IF;
    INSERT INTO public.private_child_plan_access(
      child_id, collaborator_id, plan_id, permission, can_review, status, invited_by,
      accepted_at, declined_at, revoked_at, grant_source, updated_at
    ) VALUES (
      v_child, auth.uid(), v_code.resource_id, v_code.role, v_code.can_review,
      'accepted', v_code.created_by, now(), NULL, NULL, 'instant_code', now()
    )
    ON CONFLICT (child_id, collaborator_id, plan_id) WHERE plan_id IS NOT NULL
    DO UPDATE SET permission = EXCLUDED.permission, can_review = EXCLUDED.can_review,
      status = 'accepted', invited_by = EXCLUDED.invited_by, accepted_at = now(),
      declined_at = NULL, revoked_at = NULL, grant_source = 'instant_code', updated_at = now()
    RETURNING id INTO v_access_id;
  ELSIF v_code.scope_type = 'private_ecological_tala' THEN
    IF v_code.resource_id <> v_child OR v_code.can_review
       OR v_code.role NOT IN ('viewer', 'contributor') THEN
      RAISE EXCEPTION 'instant_share_unavailable' USING ERRCODE = 'P0002';
    END IF;
    INSERT INTO public.private_ecological_access(child_id, user_id, role, status, granted_by)
    VALUES (v_child, auth.uid(), v_code.role, 'accepted', v_code.created_by)
    ON CONFLICT (child_id, user_id)
    DO UPDATE SET role = EXCLUDED.role, status = 'accepted',
      granted_by = EXCLUDED.granted_by, created_at = now(), revoked_at = NULL
    RETURNING id INTO v_access_id;
  ELSE
    RAISE EXCEPTION 'instant_share_unavailable' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.instant_share_codes
     SET redeemed_at = now(), redeemed_by = auth.uid(), granted_access_id = v_access_id
   WHERE id = v_code.id
   RETURNING instant_share_codes.redeemed_at INTO v_redeemed_at;
  RETURN QUERY SELECT v_code.scope_type, v_code.resource_id, v_child,
    v_code.role, v_code.can_review, v_access_id, v_redeemed_at;
END
$$;
REVOKE ALL ON FUNCTION public.redeem_instant_share_code(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_instant_share_code(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_owner_instant_share_codes(p_scope_type TEXT, p_resource_id UUID)
RETURNS TABLE(
  id UUID, scope_type TEXT, resource_id UUID, child_id UUID, role TEXT, can_review BOOLEAN,
  expires_at TIMESTAMPTZ, redeemed_at TIMESTAMPTZ, redeemed_by UUID, revoked_at TIMESTAMPTZ,
  granted_access_id UUID, created_at TIMESTAMPTZ
)
LANGUAGE PLPGSQL SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_child UUID;
BEGIN
  IF auth.uid() IS NULL OR p_scope_type NOT IN ('report_view', 'private_shared_plan', 'private_ecological_tala') THEN RETURN; END IF;
  IF p_scope_type = 'report_view' THEN
    SELECT child_id INTO v_child FROM public.ai_reports
     WHERE id = p_resource_id AND therapist_id = auth.uid()
       AND type IN ('iep', 'iep_archive', 'progress', 'summary');
  ELSIF p_scope_type = 'private_shared_plan' THEN
    SELECT plan.child_id INTO v_child
      FROM public.private_shared_plans plan JOIN public.children child ON child.id = plan.child_id
     WHERE plan.id = p_resource_id AND plan.status <> 'archived'
       AND child.therapist_id = auth.uid() AND child.organization_id IS NULL;
  ELSE
    v_child := p_resource_id;
  END IF;
  IF v_child IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.children WHERE id = v_child
      AND therapist_id = auth.uid() AND organization_id IS NULL
  ) THEN RAISE EXCEPTION 'instant_share_owner_required' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT code.id, code.scope_type, code.resource_id, code.child_id, code.role,
      code.can_review, code.expires_at, code.redeemed_at, code.redeemed_by, code.revoked_at,
      code.granted_access_id, code.created_at
    FROM public.instant_share_codes code
   WHERE code.created_by = auth.uid() AND code.scope_type = p_scope_type
     AND code.resource_id = p_resource_id
   ORDER BY code.created_at DESC;
END
$$;
REVOKE ALL ON FUNCTION public.list_owner_instant_share_codes(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_owner_instant_share_codes(TEXT, UUID) TO authenticated;

COMMENT ON TABLE public.private_ecological_access IS
  'Exact private ecological TALA workspace access; never grants access to the child profile.';
COMMENT ON TABLE public.private_ecological_contributions IS
  'Append-only manual private ecological observations, versioned by author and profession.';
COMMENT ON TABLE public.private_ecological_plans IS
  'Append-only owner-managed private ecological TALA versions with explicit source IDs.';
COMMENT ON COLUMN public.instant_share_codes.scope_type IS
  'Each code grants one exact report, private shared plan, or private ecological TALA workspace; never the child dossier.';

NOTIFY pgrst, 'reload schema';
