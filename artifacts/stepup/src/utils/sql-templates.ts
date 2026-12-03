import { DEFAULT_FREE_CHILD_LIMIT } from "@workspace/stepup-catalog";

export const LEGACY_TRIAL_PROFILE_MIGRATION_SQL = `-- Existing trial profiles keep all clinical data and become permanent free
-- accounts. Their expiry and payment fields are cleared as entitlement data.
UPDATE public.profiles
SET subscription_status = 'free',
    subscription_expires_at = NULL,
    payment_method = NULL,
    payment_status = 'unpaid',
    payment_notes = NULL,
    updated_at = NOW()
WHERE lower(coalesce(subscription_status, '')) = 'trial';`;

const SQL_SETUP_BASE = `-- 1. Profiles Table
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  id_number TEXT,
  birth_date DATE,
  profession TEXT,
  license_number TEXT,
  institution TEXT,
  subscription_status TEXT DEFAULT 'free', -- 'free', 'small', 'pro', 'clinic'
  subscription_expires_at TIMESTAMP WITH TIME ZONE,
  payment_exempt BOOLEAN NOT NULL DEFAULT false,
  is_admin BOOLEAN NOT NULL DEFAULT false,
  organization_id UUID,
  organization_role TEXT,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  PRIMARY KEY (id)
);

-- Keep existing installations compatible with the entitlement routines below.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS organization_id UUID;
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS organization_role TEXT;

REVOKE INSERT, UPDATE, DELETE ON TABLE public.profiles FROM authenticated;
GRANT SELECT ON TABLE public.profiles TO authenticated;
GRANT UPDATE (full_name, id_number, birth_date, profession, license_number, institution)
ON TABLE public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO service_role;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_manage_policy" ON public.profiles;
CREATE POLICY "profiles_manage_policy" ON public.profiles
FOR ALL TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

CREATE OR REPLACE FUNCTION public.check_profile_subscription_allowed(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS \$\$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_user_id
      AND (
        p.payment_exempt = true
        OR p.is_admin = true
        OR lower(coalesce(p.subscription_status, '')) = 'free'
        OR (
          lower(coalesce(p.subscription_status, '')) = 'active'
          AND (
            p.subscription_expires_at IS NULL
            OR p.subscription_expires_at > now()
          )
        )
      )
  );
\$\$;
REVOKE ALL ON FUNCTION public.check_profile_subscription_allowed(UUID) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.check_subscription_allowed()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS \$\$
  SELECT public.check_profile_subscription_allowed(auth.uid());
\$\$;
REVOKE ALL ON FUNCTION public.check_subscription_allowed() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_subscription_allowed() TO authenticated;

-- 2. Children Table
CREATE TABLE IF NOT EXISTS public.children (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id UUID,
  name TEXT NOT NULL,
  gender TEXT DEFAULT 'זכר',
  age INTEGER,
  diagnosis TEXT,
  background TEXT,
  initial_observation TEXT,
  parent_conversation_date DATE,
  parent_conversation_method TEXT,
  parent_conversation_notes TEXT,
  sensory_status TEXT,
  sensory_notes TEXT,
  motor_gross_status TEXT,
  motor_gross_notes TEXT,
  motor_fine_status TEXT,
  motor_fine_notes TEXT,
  social_status TEXT,
  social_notes TEXT,
  cognitive_status TEXT,
  cognitive_notes TEXT,
  adl_status TEXT,
  adl_notes TEXT,
  strengths TEXT,
  adaptations TEXT,
  schedule JSONB DEFAULT '[]',
  yearly_goals JSONB DEFAULT '[]',
  is_locked BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
ALTER TABLE public.children
  ADD COLUMN IF NOT EXISTS organization_id UUID;
ALTER TABLE public.children
  ADD COLUMN IF NOT EXISTS parent_conversation_date DATE;
ALTER TABLE public.children
  ADD COLUMN IF NOT EXISTS parent_conversation_method TEXT;
ALTER TABLE public.children
  ADD COLUMN IF NOT EXISTS parent_conversation_notes TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'children_parent_conversation_method_check'
      AND conrelid = 'public.children'::regclass
  ) THEN
    ALTER TABLE public.children
      ADD CONSTRAINT children_parent_conversation_method_check
      CHECK (
        parent_conversation_method IS NULL
        OR parent_conversation_method IN ('in_person', 'phone')
      );
  END IF;
END
$$;

GRANT SELECT, UPDATE, DELETE ON TABLE public.children TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.children TO service_role;

ALTER TABLE public.children ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "children_manage_policy" ON public.children;
DROP POLICY IF EXISTS "children_select_policy" ON public.children;
DROP POLICY IF EXISTS "children_insert_policy" ON public.children;
DROP POLICY IF EXISTS "children_update_policy" ON public.children;
DROP POLICY IF EXISTS "children_delete_policy" ON public.children;

CREATE POLICY "children_select_policy" ON public.children FOR SELECT TO authenticated
USING (auth.uid() = therapist_id);

CREATE POLICY "children_insert_policy" ON public.children FOR INSERT TO authenticated
WITH CHECK (auth.uid() = therapist_id);

CREATE POLICY "children_update_policy" ON public.children FOR UPDATE TO authenticated
USING (auth.uid() = therapist_id)
WITH CHECK (auth.uid() = therapist_id);

CREATE POLICY "children_delete_policy" ON public.children FOR DELETE TO authenticated
USING (auth.uid() = therapist_id);

-- Child creation is server-mediated so the free-account limit cannot be bypassed by
-- sending a direct INSERT from a browser. The profile row lock makes the
-- count-and-insert operation atomic for concurrent requests.
REVOKE INSERT ON TABLE public.children FROM authenticated;
CREATE OR REPLACE FUNCTION public.create_child_for_current_user(
  p_child_id UUID,
  p_name TEXT,
  p_age INTEGER,
  p_gender TEXT DEFAULT 'זכר',
  p_organization_id UUID DEFAULT NULL
)
RETURNS SETOF public.children
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_limit INTEGER;
  v_count INTEGER;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = 'P0001';
  END IF;
  IF p_name IS NULL OR length(trim(p_name)) = 0 OR length(p_name) > 200
     OR p_age IS NULL OR p_age <= 0 OR p_age > 150 THEN
    RAISE EXCEPTION 'invalid_child' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'profile_not_found' USING ERRCODE = 'P0001';
  END IF;
  IF p_organization_id IS NOT NULL
     AND v_profile.organization_id IS DISTINCT FROM p_organization_id THEN
    RAISE EXCEPTION 'child_organization_not_allowed' USING ERRCODE = 'P0001';
  END IF;

  IF NOT v_profile.is_admin AND NOT v_profile.payment_exempt
     AND lower(coalesce(v_profile.subscription_status, '')) <> 'free'
     AND (
       lower(coalesce(v_profile.subscription_status, '')) IN ('expired', 'cancelled', 'canceled')
       OR (v_profile.subscription_expires_at IS NOT NULL
           AND v_profile.subscription_expires_at <= now())
     ) THEN
    RAISE EXCEPTION 'subscription_inactive' USING ERRCODE = 'P0001';
  END IF;

  v_limit := CASE lower(coalesce(v_profile.subscription_status, ''))
    WHEN 'small' THEN 10
    WHEN 'pro' THEN 25
    WHEN 'clinic' THEN 1000
    WHEN 'active' THEN 1000
  ELSE ${DEFAULT_FREE_CHILD_LIMIT}
  END;

  SELECT count(*) INTO v_count
  FROM public.children
  WHERE therapist_id = v_user_id;
  IF v_count >= v_limit THEN
    RAISE EXCEPTION 'child_limit_reached' USING ERRCODE = 'P0001';
  END IF;

  RETURN QUERY
  INSERT INTO public.children (id, therapist_id, organization_id, name, age, gender)
  VALUES (p_child_id, v_user_id, p_organization_id, trim(p_name), p_age, coalesce(nullif(trim(p_gender), ''), 'זכר'))
  RETURNING *;
END;
$$;
REVOKE ALL ON FUNCTION public.create_child_for_current_user(UUID, TEXT, INTEGER, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_child_for_current_user(UUID, TEXT, INTEGER, TEXT, UUID) TO authenticated;

-- 3. Child Collaborators Table
CREATE TABLE IF NOT EXISTS public.child_collaborators (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  collaborator_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT DEFAULT 'מטפל שותף',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(child_id, collaborator_id)
);

REVOKE INSERT, UPDATE, DELETE ON TABLE public.child_collaborators FROM authenticated;
GRANT SELECT ON TABLE public.child_collaborators TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.child_collaborators TO service_role;

ALTER TABLE public.child_collaborators ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "collaborators_manage_policy" ON public.child_collaborators;

-- Dated calendar treatment state is separate from clinical session notes.
CREATE TABLE IF NOT EXISTS public.calendar_treatment_occurrences (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  schedule_slot_id UUID NOT NULL,
  occurrence_date DATE NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT,
  attendance_status TEXT NOT NULL DEFAULT 'scheduled'
    CHECK (attendance_status IN ('scheduled', 'held', 'cancelled', 'no_show')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (therapist_id, child_id, schedule_slot_id, occurrence_date),
  UNIQUE (id, therapist_id, child_id)
);
UPDATE public.children AS child
SET schedule = (
  SELECT COALESCE(
    jsonb_agg(
      CASE
        WHEN jsonb_typeof(slot.value) = 'object'
          AND NULLIF(slot.value->>'occurrence_id', '') IS NULL
          THEN jsonb_set(slot.value, '{occurrence_id}', to_jsonb(gen_random_uuid()::text), true)
        ELSE slot.value
      END
      ORDER BY slot.ordinality
    ),
    '[]'::jsonb
  )
  FROM jsonb_array_elements(
    CASE WHEN jsonb_typeof(child.schedule) = 'array' THEN child.schedule ELSE '[]'::jsonb END
  ) WITH ORDINALITY AS slot(value, ordinality)
)
WHERE jsonb_typeof(child.schedule) = 'array'
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(child.schedule) = 'array' THEN child.schedule ELSE '[]'::jsonb END
    ) AS slot(value)
    WHERE jsonb_typeof(slot.value) = 'object'
      AND NULLIF(slot.value->>'occurrence_id', '') IS NULL
  );
GRANT SELECT, INSERT, UPDATE ON TABLE public.calendar_treatment_occurrences TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.calendar_treatment_occurrences TO service_role;
ALTER TABLE public.calendar_treatment_occurrences ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS calendar_treatment_occurrences_date_idx
  ON public.calendar_treatment_occurrences (therapist_id, occurrence_date);

-- 4. Sessions Table
CREATE TABLE IF NOT EXISTS public.sessions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  therapist_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  observations TEXT,
  worksheet_name TEXT,
  engagement_level INTEGER,
  goal_areas JSONB DEFAULT '[]',
  date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  calendar_occurrence_id UUID REFERENCES public.calendar_treatment_occurrences(id) ON DELETE SET NULL,
  is_locked BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS calendar_occurrence_id UUID
  REFERENCES public.calendar_treatment_occurrences(id) ON DELETE SET NULL;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'sessions_calendar_occurrence_id_fkey'
      AND conrelid = 'public.sessions'::regclass
  ) THEN
    ALTER TABLE public.sessions
      ADD CONSTRAINT sessions_calendar_occurrence_id_fkey
      FOREIGN KEY (calendar_occurrence_id)
      REFERENCES public.calendar_treatment_occurrences(id)
      ON DELETE SET NULL;
  END IF;
END;
$$;
CREATE UNIQUE INDEX IF NOT EXISTS sessions_calendar_occurrence_unique
  ON public.sessions (calendar_occurrence_id)
  WHERE calendar_occurrence_id IS NOT NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.sessions TO service_role;

ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sessions_manage_policy" ON public.sessions;
DROP POLICY IF EXISTS "sessions_select_policy" ON public.sessions;
DROP POLICY IF EXISTS "sessions_insert_policy" ON public.sessions;
DROP POLICY IF EXISTS "sessions_update_policy" ON public.sessions;
DROP POLICY IF EXISTS "sessions_delete_policy" ON public.sessions;

CREATE POLICY "sessions_select_policy" ON public.sessions FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.children WHERE children.id = sessions.child_id AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))));

CREATE POLICY "sessions_insert_policy" ON public.sessions FOR INSERT TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.children WHERE children.id = sessions.child_id AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))));

CREATE POLICY "sessions_update_policy" ON public.sessions FOR UPDATE TO authenticated
USING (EXISTS (SELECT 1 FROM public.children WHERE children.id = sessions.child_id AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))))
WITH CHECK (EXISTS (SELECT 1 FROM public.children WHERE children.id = sessions.child_id AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))));

-- Locked-session immutability is enforced by the narrow
-- prevent_locked_session_mutation trigger in the therapist workflow migration.

CREATE POLICY "sessions_delete_policy" ON public.sessions FOR DELETE TO authenticated
USING (EXISTS (SELECT 1 FROM public.children WHERE children.id = sessions.child_id AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))));

-- 5. Calendar Events Table
CREATE TABLE IF NOT EXISTS public.calendar_events (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  date TIMESTAMP WITH TIME ZONE NOT NULL,
  type TEXT DEFAULT 'general',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.calendar_events TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.calendar_events TO service_role;

ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "events_manage_policy" ON public.calendar_events;
CREATE POLICY "events_manage_policy" ON public.calendar_events
FOR ALL TO authenticated
USING (auth.uid() = therapist_id)
WITH CHECK (auth.uid() = therapist_id);

-- 6. Child Files Table
CREATE TABLE IF NOT EXISTS public.child_files (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_url TEXT NOT NULL,
  file_type TEXT,
  storage_path TEXT,
  extracted_text TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.child_files TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.child_files TO service_role;

ALTER TABLE public.child_files ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "files_manage_policy" ON public.child_files;
CREATE POLICY "files_manage_policy" ON public.child_files
FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.children
    WHERE children.id = child_files.child_id
    AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.children
    WHERE children.id = child_files.child_id
    AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))
  )
);

-- 7. Relational Yearly Goals Table
CREATE TABLE IF NOT EXISTS public.yearly_goals (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  status TEXT DEFAULT 'not_started', -- 'not_started', 'in_progress', 'achieved'
  category TEXT DEFAULT 'general',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.yearly_goals TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.yearly_goals TO service_role;

ALTER TABLE public.yearly_goals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "goals_select_policy" ON public.yearly_goals;
DROP POLICY IF EXISTS "goals_insert_policy" ON public.yearly_goals;
DROP POLICY IF EXISTS "goals_update_policy" ON public.yearly_goals;
DROP POLICY IF EXISTS "goals_delete_policy" ON public.yearly_goals;

CREATE POLICY "goals_select_policy" ON public.yearly_goals FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.children WHERE children.id = yearly_goals.child_id AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))));

CREATE POLICY "goals_insert_policy" ON public.yearly_goals FOR INSERT TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.children WHERE children.id = yearly_goals.child_id AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))));

CREATE POLICY "goals_update_policy" ON public.yearly_goals FOR UPDATE TO authenticated
USING (EXISTS (SELECT 1 FROM public.children WHERE children.id = yearly_goals.child_id AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))))
WITH CHECK (EXISTS (SELECT 1 FROM public.children WHERE children.id = yearly_goals.child_id AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))));

CREATE POLICY "goals_delete_policy" ON public.yearly_goals FOR DELETE TO authenticated
USING (EXISTS (SELECT 1 FROM public.children WHERE children.id = yearly_goals.child_id AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))));

-- 8. Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, id_number, subscription_status)
  VALUES (
    new.id,
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'id_number',
    'free'
  );
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 9. System Settings Table
CREATE TABLE IF NOT EXISTS public.system_settings (
  key TEXT PRIMARY KEY,
  value TEXT,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

GRANT SELECT ON TABLE public.system_settings TO authenticated;
GRANT ALL ON TABLE public.system_settings TO service_role;

-- 9b. Multi-patient upgrade requests
-- This is an admin-managed request queue only. It does not represent a
-- checkout, recurring billing agreement, invoice, refund, or webhook.
CREATE TABLE IF NOT EXISTS public.multi_patient_upgrade_requests (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL CHECK (plan IN ('monthly', 'annual')),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'resolved')),
  current_subscription_status TEXT NOT NULL DEFAULT 'free',
  current_subscription_expires_at TIMESTAMP WITH TIME ZONE,
  current_payment_exempt BOOLEAN NOT NULL DEFAULT false,
  current_is_admin BOOLEAN NOT NULL DEFAULT false,
  current_payment_status TEXT NOT NULL DEFAULT 'unpaid',
  admin_notes TEXT,
  reviewed_at TIMESTAMP WITH TIME ZONE,
  reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS one_pending_multi_patient_request_per_therapist
  ON public.multi_patient_upgrade_requests (therapist_id)
  WHERE status = 'pending';
GRANT SELECT, INSERT ON TABLE public.multi_patient_upgrade_requests TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.multi_patient_upgrade_requests TO service_role;
ALTER TABLE public.multi_patient_upgrade_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "multi_patient_requests_select_policy" ON public.multi_patient_upgrade_requests;
CREATE POLICY "multi_patient_requests_select_policy" ON public.multi_patient_upgrade_requests
  FOR SELECT TO authenticated
  USING (
    therapist_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.is_admin = true)
  );
DROP POLICY IF EXISTS "multi_patient_requests_insert_policy" ON public.multi_patient_upgrade_requests;
CREATE POLICY "multi_patient_requests_insert_policy" ON public.multi_patient_upgrade_requests
  FOR INSERT TO authenticated
  WITH CHECK (therapist_id = auth.uid());
DROP POLICY IF EXISTS "multi_patient_requests_update_policy" ON public.multi_patient_upgrade_requests;
CREATE POLICY "multi_patient_requests_update_policy" ON public.multi_patient_upgrade_requests
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.is_admin = true));

-- Each admin decision is immutable audit data. The API reads this table with
-- the service role after checking the caller is an admin; it is not exposed
-- to therapists or to direct client writes.
CREATE TABLE IF NOT EXISTS public.multi_patient_upgrade_request_decision_history (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  request_id UUID NOT NULL REFERENCES public.multi_patient_upgrade_requests(id) ON DELETE CASCADE,
  acted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  acted_by_name TEXT,
  acted_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  prior_status TEXT NOT NULL CHECK (prior_status IN ('pending', 'approved', 'rejected', 'resolved')),
  new_status TEXT NOT NULL CHECK (new_status IN ('pending', 'approved', 'rejected', 'resolved')),
  admin_notes TEXT
);
CREATE INDEX IF NOT EXISTS multi_patient_upgrade_request_decision_history_request_idx
  ON public.multi_patient_upgrade_request_decision_history (request_id, acted_at, id);
GRANT SELECT ON TABLE public.multi_patient_upgrade_request_decision_history TO service_role;
ALTER TABLE public.multi_patient_upgrade_request_decision_history ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.admin_update_multi_patient_upgrade_request(
  p_request_id UUID,
  p_expected_status TEXT,
  p_new_status TEXT,
  p_admin_notes TEXT,
  p_reviewed_by UUID
)
RETURNS TABLE (
  request_id UUID,
  outcome TEXT,
  prior_status TEXT,
  new_status TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS \$\$
DECLARE
  v_request public.multi_patient_upgrade_requests%ROWTYPE;
  v_actor_name TEXT;
BEGIN
  IF p_new_status NOT IN ('approved', 'rejected', 'resolved')
     OR p_expected_status NOT IN ('pending', 'approved', 'rejected') THEN
    RAISE EXCEPTION 'invalid multi-patient request transition'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_reviewed_by AND is_admin = true
  ) THEN
    RAISE EXCEPTION 'reviewer is not an admin'
      USING ERRCODE = '42501';
  END IF;

  IF NOT (
    (p_expected_status = 'pending' AND p_new_status IN ('approved', 'rejected'))
    OR (p_expected_status IN ('approved', 'rejected') AND p_new_status = 'resolved')
  ) THEN
    RAISE EXCEPTION 'invalid multi-patient request transition'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_request
  FROM public.multi_patient_upgrade_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT p_request_id, 'not_found', NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  IF v_request.status <> p_expected_status THEN
    RETURN QUERY SELECT v_request.id, 'conflict', v_request.status, v_request.status;
    RETURN;
  END IF;

  SELECT full_name INTO v_actor_name
  FROM public.profiles
  WHERE id = p_reviewed_by;

  UPDATE public.multi_patient_upgrade_requests
  SET status = p_new_status,
      admin_notes = p_admin_notes,
      reviewed_at = NOW(),
      reviewed_by = p_reviewed_by,
      updated_at = NOW()
  WHERE id = v_request.id;

  INSERT INTO public.multi_patient_upgrade_request_decision_history (
    request_id, acted_by, acted_by_name, prior_status, new_status, admin_notes
  )
  VALUES (
    v_request.id, p_reviewed_by, v_actor_name,
    p_expected_status, p_new_status, p_admin_notes
  );

  RETURN QUERY SELECT v_request.id, 'updated', p_expected_status, p_new_status;
END;
\$\$;
REVOKE ALL ON FUNCTION public.admin_update_multi_patient_upgrade_request(UUID, TEXT, TEXT, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_multi_patient_upgrade_request(UUID, TEXT, TEXT, TEXT, UUID) TO service_role;

-- 10. Goal Bank Table
CREATE TABLE IF NOT EXISTS public.goal_bank (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  profession TEXT NOT NULL,
  category TEXT NOT NULL,
  category_he TEXT,
  base_goal TEXT NOT NULL,
  goal_he TEXT,
  short_term_objectives JSONB NOT NULL DEFAULT '[]'::jsonb,
  indicators JSONB DEFAULT '[]',
  strategies JSONB DEFAULT '[]',
  age_min INTEGER,
  age_max INTEGER,
  approved_source_json JSONB,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

GRANT SELECT ON TABLE public.goal_bank TO authenticated;
GRANT ALL ON TABLE public.goal_bank TO service_role;

-- 11. AI Reports Table
CREATE TABLE IF NOT EXISTS public.ai_reports (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  child_id UUID REFERENCES public.children(id) ON DELETE CASCADE,
  therapist_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  type TEXT NOT NULL, -- 'iep' (active annual תל"א), 'iep_archive' (prior years), 'progress', 'alert', 'summary'
  title TEXT NOT NULL,
  content JSONB NOT NULL,
  ai_model TEXT,
  therapist_profession TEXT,
  school_year TEXT, -- e.g. '2025-2026' (also mirrored inside content.school_year)
  is_read BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ai_reports TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ai_reports TO service_role;

ALTER TABLE public.ai_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "reports_select_policy" ON public.ai_reports;
DROP POLICY IF EXISTS "reports_insert_policy" ON public.ai_reports;
DROP POLICY IF EXISTS "reports_update_policy" ON public.ai_reports;
DROP POLICY IF EXISTS "reports_delete_policy" ON public.ai_reports;

CREATE POLICY "reports_select_policy" ON public.ai_reports FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.children WHERE children.id = ai_reports.child_id AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))));

CREATE POLICY "reports_insert_policy" ON public.ai_reports FOR INSERT TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.children WHERE children.id = ai_reports.child_id AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))));

CREATE POLICY "reports_update_policy" ON public.ai_reports FOR UPDATE TO authenticated
USING (EXISTS (SELECT 1 FROM public.children WHERE children.id = ai_reports.child_id AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))))
WITH CHECK (EXISTS (SELECT 1 FROM public.children WHERE children.id = ai_reports.child_id AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))));

CREATE POLICY "reports_delete_policy" ON public.ai_reports FOR DELETE TO authenticated
USING (EXISTS (SELECT 1 FROM public.children WHERE children.id = ai_reports.child_id AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))));

-- Migration: add school_year column for yearly תל"א versioning if missing
ALTER TABLE public.ai_reports ADD COLUMN IF NOT EXISTS school_year TEXT;

-- Migration: drop the legacy type CHECK constraint. Older databases were created
-- with a constraint that only permitted the original report types and therefore
-- rejected newer ones such as 'iep_archive' (used to archive a prior year's תל"א).
-- That rejection caused the yearly-versioning archive step to fail silently. The
-- template models the type column as free TEXT and relies on unique_iep_per_child
-- below to enforce the single-active-IEP invariant, so the constraint is removed.
ALTER TABLE public.ai_reports DROP CONSTRAINT IF EXISTS ai_reports_type_check;

-- Unique index to prevent duplicate ACTIVE IEPs per child.
-- Only one row of type='iep' is allowed; prior years are stored as type='iep_archive'.
CREATE UNIQUE INDEX IF NOT EXISTS unique_iep_per_child ON public.ai_reports (child_id) WHERE type = 'iep';

-- 11b. AI session preparation sheets
-- Every regeneration creates a new immutable history row. The newest row for a
-- child/session date is the current preparation; automatic jobs are deduped by
-- their durable generation-job key before they reach this table.
CREATE TABLE IF NOT EXISTS public.session_preparations (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  session_id UUID REFERENCES public.sessions(id) ON DELETE SET NULL,
  session_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'ready',
  therapist_instruction TEXT NOT NULL DEFAULT '',
  therapist_plan JSONB NOT NULL DEFAULT '{}'::jsonb,
  activities JSONB NOT NULL DEFAULT '[]'::jsonb,
  materials JSONB NOT NULL DEFAULT '[]'::jsonb,
  goal_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  worksheet JSONB NOT NULL DEFAULT '{}'::jsonb,
  generation_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
ALTER TABLE public.session_preparations ADD COLUMN IF NOT EXISTS therapist_id UUID;
ALTER TABLE public.session_preparations ADD COLUMN IF NOT EXISTS child_id UUID;
ALTER TABLE public.session_preparations ADD COLUMN IF NOT EXISTS session_id UUID;
ALTER TABLE public.session_preparations ADD COLUMN IF NOT EXISTS session_date DATE;
ALTER TABLE public.session_preparations ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ready';
ALTER TABLE public.session_preparations ADD COLUMN IF NOT EXISTS therapist_instruction TEXT NOT NULL DEFAULT '';
ALTER TABLE public.session_preparations ADD COLUMN IF NOT EXISTS therapist_plan JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.session_preparations ADD COLUMN IF NOT EXISTS activities JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.session_preparations ADD COLUMN IF NOT EXISTS materials JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.session_preparations ADD COLUMN IF NOT EXISTS goal_links JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.session_preparations ADD COLUMN IF NOT EXISTS worksheet JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.session_preparations ADD COLUMN IF NOT EXISTS generation_metadata JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.session_preparations ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();
ALTER TABLE public.session_preparations ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();
CREATE INDEX IF NOT EXISTS session_preparations_child_date_idx
  ON public.session_preparations (child_id, session_date DESC, created_at DESC);
GRANT SELECT, INSERT, UPDATE ON TABLE public.session_preparations TO authenticated;
GRANT ALL ON TABLE public.session_preparations TO service_role;
ALTER TABLE public.session_preparations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "session_preparations_select_policy" ON public.session_preparations;
DROP POLICY IF EXISTS "session_preparations_insert_policy" ON public.session_preparations;
DROP POLICY IF EXISTS "session_preparations_update_policy" ON public.session_preparations;
CREATE POLICY "session_preparations_select_policy" ON public.session_preparations FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.children
  WHERE children.id = session_preparations.child_id
    AND (children.therapist_id = auth.uid()
      OR EXISTS (SELECT 1 FROM public.child_collaborators
        WHERE child_id = children.id AND collaborator_id = auth.uid()))
));
CREATE POLICY "session_preparations_insert_policy" ON public.session_preparations FOR INSERT TO authenticated
WITH CHECK (EXISTS (
  SELECT 1 FROM public.children
  WHERE children.id = session_preparations.child_id
    AND (children.therapist_id = auth.uid()
      OR EXISTS (SELECT 1 FROM public.child_collaborators
        WHERE child_id = children.id AND collaborator_id = auth.uid()))
));
CREATE POLICY "session_preparations_update_policy" ON public.session_preparations FOR UPDATE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.children
  WHERE children.id = session_preparations.child_id
    AND (children.therapist_id = auth.uid()
      OR EXISTS (SELECT 1 FROM public.child_collaborators
        WHERE child_id = children.id AND collaborator_id = auth.uid()))
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.children
  WHERE children.id = session_preparations.child_id
    AND (children.therapist_id = auth.uid()
      OR EXISTS (SELECT 1 FROM public.child_collaborators
        WHERE child_id = children.id AND collaborator_id = auth.uid()))
));

-- 12. AI Insights Table
CREATE TABLE IF NOT EXISTS public.ai_insights (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  insight_type TEXT NOT NULL,
  message TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  related_goal_id UUID REFERENCES public.yearly_goals(id) ON DELETE SET NULL,
  is_read BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ai_insights TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ai_insights TO service_role;

ALTER TABLE public.ai_insights ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "insights_select_policy" ON public.ai_insights;
DROP POLICY IF EXISTS "insights_insert_policy" ON public.ai_insights;
DROP POLICY IF EXISTS "insights_update_policy" ON public.ai_insights;
DROP POLICY IF EXISTS "insights_delete_policy" ON public.ai_insights;

CREATE POLICY "insights_select_policy" ON public.ai_insights FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.children WHERE children.id = ai_insights.child_id AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))));

CREATE POLICY "insights_insert_policy" ON public.ai_insights FOR INSERT TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.children WHERE children.id = ai_insights.child_id AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))));

CREATE POLICY "insights_update_policy" ON public.ai_insights FOR UPDATE TO authenticated
USING (EXISTS (SELECT 1 FROM public.children WHERE children.id = ai_insights.child_id AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))))
WITH CHECK (EXISTS (SELECT 1 FROM public.children WHERE children.id = ai_insights.child_id AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))));

CREATE POLICY "insights_delete_policy" ON public.ai_insights FOR DELETE TO authenticated
USING (EXISTS (SELECT 1 FROM public.children WHERE children.id = ai_insights.child_id AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))));

-- Ensure migrations are applied to existing tables
ALTER TABLE public.child_files ADD COLUMN IF NOT EXISTS extracted_text TEXT;
ALTER TABLE public.ai_reports ADD COLUMN IF NOT EXISTS therapist_profession TEXT;

-- Enable RLS on system_settings and goal_bank
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goal_bank ENABLE ROW LEVEL SECURITY;

-- Allow all authenticated users to read settings and goals
DROP POLICY IF EXISTS "Allow authenticated select system_settings" ON public.system_settings;
CREATE POLICY "Allow authenticated select system_settings" ON public.system_settings
FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Allow authenticated select goal_bank" ON public.goal_bank;
CREATE POLICY "Allow authenticated select goal_bank" ON public.goal_bank
FOR SELECT TO authenticated USING (true);

-- Allow admins to manage settings and goals
DROP POLICY IF EXISTS "Allow admin manage system_settings" ON public.system_settings;
CREATE POLICY "Allow admin manage system_settings" ON public.system_settings
FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.is_admin = true))
WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.is_admin = true));

DROP POLICY IF EXISTS "Allow admin manage goal_bank" ON public.goal_bank;
CREATE POLICY "Allow admin manage goal_bank" ON public.goal_bank
FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.is_admin = true))
WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.is_admin = true));

-- 13. Therapist Templates Table
CREATE TABLE IF NOT EXISTS public.therapist_templates (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  child_id UUID REFERENCES public.children(id) ON DELETE CASCADE, -- NULL = therapist-wide, set = child-specific
  name TEXT NOT NULL,
  -- 'iep' / 'summary' = named child or therapist templates.
  -- 'iep_default' / 'summary_default' (child_id NULL) = the therapist's own
  --   default תל"א / סיכום template; content is JSON {template, instructions}.
  type TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.therapist_templates TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.therapist_templates TO service_role;

ALTER TABLE public.therapist_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "templates_select_policy" ON public.therapist_templates;
DROP POLICY IF EXISTS "templates_insert_policy" ON public.therapist_templates;
DROP POLICY IF EXISTS "templates_update_policy" ON public.therapist_templates;
DROP POLICY IF EXISTS "templates_delete_policy" ON public.therapist_templates;

CREATE POLICY "templates_select_policy" ON public.therapist_templates FOR SELECT TO authenticated
USING (auth.uid() = therapist_id);

CREATE POLICY "templates_insert_policy" ON public.therapist_templates FOR INSERT TO authenticated
WITH CHECK (auth.uid() = therapist_id);

CREATE POLICY "templates_update_policy" ON public.therapist_templates FOR UPDATE TO authenticated
USING (auth.uid() = therapist_id)
WITH CHECK (auth.uid() = therapist_id);

CREATE POLICY "templates_delete_policy" ON public.therapist_templates FOR DELETE TO authenticated
USING (auth.uid() = therapist_id);

-- Migration: add child_id column if it doesn't exist yet
ALTER TABLE public.therapist_templates ADD COLUMN IF NOT EXISTS child_id UUID REFERENCES public.children(id) ON DELETE CASCADE;

-- 15. Durable AI generation jobs + in-app notifications
CREATE TABLE IF NOT EXISTS public.ai_generation_jobs (
  id UUID PRIMARY KEY,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  child_id UUID REFERENCES public.children(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  dedupe_key TEXT NOT NULL,
  request JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  stage TEXT NOT NULL DEFAULT 'queued',
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  error_code TEXT,
  error_message TEXT,
  result JSONB,
  report_id UUID,
  used_fallback BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  started_at TIMESTAMP WITH TIME ZONE,
  finished_at TIMESTAMP WITH TIME ZONE
);
CREATE INDEX IF NOT EXISTS ai_generation_jobs_therapist_idx ON public.ai_generation_jobs (therapist_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_generation_jobs_dedupe_idx ON public.ai_generation_jobs (dedupe_key, status);
GRANT SELECT, UPDATE ON TABLE public.ai_generation_jobs TO authenticated;
GRANT ALL ON TABLE public.ai_generation_jobs TO service_role;
ALTER TABLE public.ai_generation_jobs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "generation_jobs_select_own" ON public.ai_generation_jobs;
CREATE POLICY "generation_jobs_select_own" ON public.ai_generation_jobs FOR SELECT TO authenticated USING (therapist_id = auth.uid());

-- 15b. Provider usage events for admin cost reporting. No prompt or PHI is stored.
CREATE TABLE IF NOT EXISTS public.ai_usage_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  therapist_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  child_id UUID REFERENCES public.children(id) ON DELETE SET NULL,
  job_id UUID REFERENCES public.ai_generation_jobs(id) ON DELETE SET NULL,
  task_type TEXT NOT NULL,
  model TEXT NOT NULL,
  attempt INTEGER NOT NULL DEFAULT 1 CHECK (attempt > 0),
  input_tokens INTEGER NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens INTEGER NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  total_tokens INTEGER NOT NULL DEFAULT 0 CHECK (total_tokens >= 0),
  estimated_cost_usd NUMERIC(14, 8),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ai_usage_events_created_at_idx ON public.ai_usage_events (created_at DESC);
CREATE INDEX IF NOT EXISTS ai_usage_events_job_idx ON public.ai_usage_events (job_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_usage_events_therapist_idx ON public.ai_usage_events (therapist_id, created_at DESC);
REVOKE ALL ON TABLE public.ai_usage_events FROM anon, authenticated;
GRANT ALL ON TABLE public.ai_usage_events TO service_role;
ALTER TABLE public.ai_usage_events ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ai_usage_cap_overrides (
  therapist_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  daily_token_cap INTEGER CHECK (daily_token_cap IS NULL OR daily_token_cap BETWEEN 0 AND 100000000),
  monthly_token_cap INTEGER CHECK (monthly_token_cap IS NULL OR monthly_token_cap BETWEEN 0 AND 100000000),
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  CONSTRAINT ai_usage_cap_overrides_has_limit
    CHECK (daily_token_cap IS NOT NULL OR monthly_token_cap IS NOT NULL)
);
REVOKE ALL ON TABLE public.ai_usage_cap_overrides FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.ai_usage_cap_overrides TO service_role;
ALTER TABLE public.ai_usage_cap_overrides ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.generation_notifications (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  job_id UUID REFERENCES public.ai_generation_jobs(id) ON DELETE CASCADE,
  child_id UUID REFERENCES public.children(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  href TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
GRANT SELECT, UPDATE ON TABLE public.generation_notifications TO authenticated;
GRANT ALL ON TABLE public.generation_notifications TO service_role;
ALTER TABLE public.generation_notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "generation_notifications_select_own" ON public.generation_notifications;
CREATE POLICY "generation_notifications_select_own" ON public.generation_notifications FOR SELECT TO authenticated USING (therapist_id = auth.uid());
DROP POLICY IF EXISTS "generation_notifications_update_own" ON public.generation_notifications;
CREATE POLICY "generation_notifications_update_own" ON public.generation_notifications FOR UPDATE TO authenticated USING (therapist_id = auth.uid()) WITH CHECK (therapist_id = auth.uid());

-- 16. Secure document delivery outbox
CREATE TABLE IF NOT EXISTS public.document_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), report_id UUID NOT NULL REFERENCES public.ai_reports(id) ON DELETE CASCADE,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE, therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_email TEXT NOT NULL, storage_path TEXT NOT NULL, file_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','sent','failed','expired','revoked')),
  token_hash TEXT NOT NULL, token_version INTEGER NOT NULL DEFAULT 1, token_expires_at TIMESTAMPTZ NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  provider_message_id TEXT, last_error TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), sent_at TIMESTAMPTZ, redeemed_at TIMESTAMPTZ,
  UNIQUE(report_id, therapist_id)
);
CREATE INDEX IF NOT EXISTS document_deliveries_due_idx ON public.document_deliveries(status, next_attempt_at);
REVOKE ALL ON public.document_deliveries FROM authenticated;
GRANT SELECT (id, report_id, child_id, therapist_id, status, token_expires_at, attempts, sent_at, created_at) ON public.document_deliveries TO authenticated;
GRANT ALL ON public.document_deliveries TO service_role;
ALTER TABLE public.document_deliveries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "document_deliveries_select_own" ON public.document_deliveries;
CREATE POLICY "document_deliveries_select_own" ON public.document_deliveries FOR SELECT TO authenticated USING (therapist_id = auth.uid());

-- 14. Admin policy + join requests (2026-08-22)
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS payment_method TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS payment_status TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS payment_notes TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS service_updates_consent BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS service_updates_consent_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS service_updates_consent_withdrawn_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_service_updates_consent_timestamp_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_service_updates_consent_timestamp_check
  CHECK (
    (service_updates_consent = FALSE OR service_updates_consent_at IS NOT NULL)
    AND (
      service_updates_consent_withdrawn_at IS NULL
      OR service_updates_consent_at IS NOT NULL
    )
  );

CREATE OR REPLACE FUNCTION public.record_service_updates_consent_events()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.service_updates_consent_at := NULL;
    NEW.service_updates_consent_withdrawn_at := NULL;
    IF NEW.service_updates_consent THEN
      NEW.service_updates_consent_at := clock_timestamp();
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.service_updates_consent IS DISTINCT FROM NEW.service_updates_consent THEN
    IF NEW.service_updates_consent THEN
      NEW.service_updates_consent_at := clock_timestamp();
      NEW.service_updates_consent_withdrawn_at := OLD.service_updates_consent_withdrawn_at;
    ELSE
      NEW.service_updates_consent_at := OLD.service_updates_consent_at;
      NEW.service_updates_consent_withdrawn_at := clock_timestamp();
    END IF;
  ELSE
    NEW.service_updates_consent_at := OLD.service_updates_consent_at;
    NEW.service_updates_consent_withdrawn_at := OLD.service_updates_consent_withdrawn_at;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_record_service_updates_consent_events ON public.profiles;
CREATE TRIGGER profiles_record_service_updates_consent_events
  BEFORE INSERT OR UPDATE OF service_updates_consent,
    service_updates_consent_at,
    service_updates_consent_withdrawn_at
  ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.record_service_updates_consent_events();

CREATE TABLE IF NOT EXISTS public.join_requests (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  profession TEXT NOT NULL,
  institution TEXT,
  license_number TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  reviewed_at TIMESTAMP WITH TIME ZONE,
  reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

ALTER TABLE public.join_requests ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.join_requests ADD COLUMN IF NOT EXISTS organization_id UUID;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.join_requests TO service_role;
GRANT SELECT ON TABLE public.join_requests TO authenticated;

ALTER TABLE public.join_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "join_requests_admin_select" ON public.join_requests;
CREATE POLICY "join_requests_admin_select" ON public.join_requests
FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.is_admin = true));

INSERT INTO public.system_settings (key, value, updated_at)
VALUES
  ('free_child_limit', '${DEFAULT_FREE_CHILD_LIMIT}', NOW()),
  ('monthly_price_per_therapist', '49', NOW()),
  ('yearly_price_per_therapist', '490', NOW()),
  ('payment_instructions', 'העברה בנקאית או תשלום ב-BIT לפי הפרטים שתקבלו מהמנהל. הגישה נפתחת רק לאחר קבלת התשלום.', NOW())
ON CONFLICT (key) DO NOTHING;

${LEGACY_TRIAL_PROFILE_MIGRATION_SQL}

-- 17. Secure therapist-to-therapist child sharing
CREATE TABLE IF NOT EXISTS public.child_share_invitations (
  id UUID PRIMARY KEY,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  invited_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'expired', 'cancelled', 'revoked')),
  token_hash TEXT NOT NULL UNIQUE,
  token_version INTEGER NOT NULL DEFAULT 1,
  expires_at TIMESTAMPTZ NOT NULL,
  sent_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  accepted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  cancelled_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS child_share_invitations_owner_idx
  ON public.child_share_invitations(child_id, invited_by, created_at DESC);
CREATE INDEX IF NOT EXISTS child_share_invitations_recipient_idx
  ON public.child_share_invitations(lower(recipient_email), status);
CREATE UNIQUE INDEX IF NOT EXISTS child_share_invitations_pending_unique
  ON public.child_share_invitations(child_id, lower(recipient_email))
  WHERE status = 'pending';
REVOKE ALL ON public.child_share_invitations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.child_share_invitations TO service_role;

CREATE OR REPLACE FUNCTION public.create_child_share_invitation(
  p_invitation_id UUID, p_child_id UUID, p_owner_id UUID,
  p_recipient_email TEXT, p_token_hash TEXT, p_expires_at TIMESTAMPTZ
)
RETURNS SETOF public.child_share_invitations
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_invitation public.child_share_invitations%ROWTYPE;
BEGIN
  PERFORM id FROM public.children WHERE id = p_child_id FOR UPDATE;
  IF NOT EXISTS (
    SELECT 1 FROM public.children WHERE id = p_child_id AND therapist_id = p_owner_id
  ) OR NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = p_owner_id
      AND public.check_profile_subscription_allowed(p_owner_id)
  ) THEN RETURN; END IF;
  SELECT * INTO v_invitation FROM public.child_share_invitations
  WHERE child_id = p_child_id
    AND lower(recipient_email) = lower(p_recipient_email)
    AND status = 'pending'
  FOR UPDATE;
  IF FOUND THEN
    UPDATE public.child_share_invitations
    SET token_hash = p_token_hash, token_version = token_version + 1,
        expires_at = p_expires_at, sent_at = NULL, updated_at = now()
    WHERE id = v_invitation.id RETURNING * INTO v_invitation;
  ELSE
    INSERT INTO public.child_share_invitations(
      id, child_id, invited_by, recipient_email, token_hash, expires_at
    ) VALUES (
      p_invitation_id, p_child_id, p_owner_id, lower(p_recipient_email), p_token_hash, p_expires_at
    ) RETURNING * INTO v_invitation;
  END IF;
  RETURN NEXT v_invitation;
END;
$$;
REVOKE ALL ON FUNCTION public.create_child_share_invitation(
  UUID, UUID, UUID, TEXT, TEXT, TIMESTAMPTZ
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_child_share_invitation(
  UUID, UUID, UUID, TEXT, TEXT, TIMESTAMPTZ
) TO service_role;

CREATE OR REPLACE FUNCTION public.resend_child_share_invitation(
  p_invitation_id UUID, p_owner_id UUID, p_token_hash TEXT, p_expires_at TIMESTAMPTZ
)
RETURNS SETOF public.child_share_invitations
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_child_id UUID;
  v_invitation public.child_share_invitations%ROWTYPE;
BEGIN
  SELECT child_id INTO v_child_id FROM public.child_share_invitations
  WHERE id = p_invitation_id;
  IF v_child_id IS NULL THEN RETURN; END IF;
  PERFORM id FROM public.children WHERE id = v_child_id FOR UPDATE;
  IF NOT EXISTS (
    SELECT 1 FROM public.children WHERE id = v_child_id AND therapist_id = p_owner_id
  ) OR NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = p_owner_id
      AND public.check_profile_subscription_allowed(p_owner_id)
  ) THEN RETURN; END IF;
  UPDATE public.child_share_invitations
  SET status = 'pending', token_hash = p_token_hash,
      token_version = token_version + 1, expires_at = p_expires_at,
      sent_at = NULL, cancelled_at = NULL, updated_at = now()
  WHERE id = p_invitation_id
    AND child_id = v_child_id
    AND invited_by = p_owner_id
    AND status IN ('pending', 'expired')
  RETURNING * INTO v_invitation;
  IF FOUND THEN RETURN NEXT v_invitation; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.resend_child_share_invitation(
  UUID, UUID, TEXT, TIMESTAMPTZ
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resend_child_share_invitation(
  UUID, UUID, TEXT, TIMESTAMPTZ
) TO service_role;

CREATE OR REPLACE FUNCTION public.cancel_child_share_invitation(
  p_invitation_id UUID, p_owner_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_child_id UUID;
  v_updated INTEGER;
BEGIN
  SELECT child_id INTO v_child_id FROM public.child_share_invitations
  WHERE id = p_invitation_id;
  IF v_child_id IS NULL THEN RETURN false; END IF;
  PERFORM id FROM public.children WHERE id = v_child_id FOR UPDATE;
  IF NOT EXISTS (
    SELECT 1 FROM public.children
    WHERE id = v_child_id AND therapist_id = p_owner_id
  ) OR NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_owner_id
      AND public.check_profile_subscription_allowed(p_owner_id)
  ) THEN RETURN false; END IF;
  UPDATE public.child_share_invitations
  SET status = 'cancelled', cancelled_at = now(), updated_at = now()
  WHERE id = p_invitation_id
    AND child_id = v_child_id
    AND invited_by = p_owner_id
    AND status = 'pending';
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated = 1;
END;
$$;
REVOKE ALL ON FUNCTION public.cancel_child_share_invitation(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_child_share_invitation(UUID, UUID) TO service_role;
ALTER TABLE public.child_share_invitations ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_child_owner(p_child_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS \$\$
  SELECT EXISTS (
    SELECT 1 FROM public.children
    WHERE id = p_child_id AND therapist_id = auth.uid()
  );
\$\$;

CREATE OR REPLACE FUNCTION public.can_access_child(
  p_child_id UUID,
  p_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS \$\$
  SELECT EXISTS (
    SELECT 1 FROM public.children c
    WHERE c.id = p_child_id
      AND (
        c.therapist_id = p_user_id
        OR EXISTS (
          SELECT 1 FROM public.child_collaborators cc
          WHERE cc.child_id = c.id AND cc.collaborator_id = p_user_id
        )
      )
  );
\$\$;
REVOKE ALL ON FUNCTION public.is_child_owner(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_access_child(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_child_owner(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_access_child(UUID, UUID) TO authenticated, service_role;

DROP POLICY IF EXISTS "collaborators_manage_policy" ON public.child_collaborators;
DROP POLICY IF EXISTS "subscription_gate_child_collaborators" ON public.child_collaborators;
DROP POLICY IF EXISTS "child_collaborators_select_policy" ON public.child_collaborators;
DROP POLICY IF EXISTS "child_collaborators_insert_policy" ON public.child_collaborators;
DROP POLICY IF EXISTS "child_collaborators_delete_policy" ON public.child_collaborators;
CREATE POLICY "child_collaborators_select_policy" ON public.child_collaborators
  FOR SELECT TO authenticated
  USING (collaborator_id = auth.uid() OR public.is_child_owner(child_id));
CREATE POLICY "subscription_gate_child_collaborators" ON public.child_collaborators
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.check_subscription_allowed())
  WITH CHECK (public.check_subscription_allowed());

DROP POLICY IF EXISTS "children_select_policy" ON public.children;
DROP POLICY IF EXISTS "children_update_policy" ON public.children;
CREATE POLICY "children_select_policy" ON public.children
  FOR SELECT TO authenticated USING (public.can_access_child(id));
CREATE POLICY "children_update_policy" ON public.children
  FOR UPDATE TO authenticated
  USING (public.can_access_child(id)) WITH CHECK (public.can_access_child(id));

CREATE OR REPLACE FUNCTION public.prevent_non_owner_child_transfer()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS \$\$
BEGIN
  IF NEW.therapist_id IS DISTINCT FROM OLD.therapist_id
     AND auth.uid() IS DISTINCT FROM OLD.therapist_id THEN
    RAISE EXCEPTION 'Only the child owner may transfer ownership';
  END IF;
  RETURN NEW;
END;
\$\$;
DROP TRIGGER IF EXISTS children_prevent_non_owner_transfer ON public.children;
CREATE TRIGGER children_prevent_non_owner_transfer
  BEFORE UPDATE OF therapist_id ON public.children
  FOR EACH ROW EXECUTE FUNCTION public.prevent_non_owner_child_transfer();

DROP FUNCTION IF EXISTS public.accept_child_share(TEXT);
CREATE FUNCTION public.accept_child_share(p_token_hash TEXT)
RETURNS TABLE(accepted_child_id UUID, already_accepted BOOLEAN)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS \$\$
DECLARE
  v_invitation public.child_share_invitations%ROWTYPE;
  v_user_id UUID := auth.uid();
  v_email TEXT;
  v_child_id UUID;
BEGIN
  IF v_user_id IS NULL THEN RETURN; END IF;
  SELECT child_id INTO v_child_id
  FROM public.child_share_invitations
  WHERE token_hash = p_token_hash;
  IF v_child_id IS NULL THEN RETURN; END IF;
  PERFORM id FROM public.children WHERE id = v_child_id FOR UPDATE;
  IF NOT public.check_subscription_allowed() THEN RETURN; END IF;
  SELECT lower(email) INTO v_email FROM auth.users WHERE id = v_user_id;
  IF coalesce(v_email, '') = '' THEN RETURN; END IF;
  SELECT * INTO v_invitation
  FROM public.child_share_invitations
  WHERE token_hash = p_token_hash AND child_id = v_child_id FOR UPDATE;
  IF NOT FOUND OR lower(v_invitation.recipient_email) <> v_email THEN RETURN; END IF;
  IF v_invitation.status = 'accepted' AND v_invitation.accepted_by = v_user_id THEN
    RETURN QUERY SELECT v_invitation.child_id, true;
    RETURN;
  END IF;
  IF v_invitation.status <> 'pending' OR v_invitation.expires_at <= now() THEN
    IF v_invitation.status = 'pending' AND v_invitation.expires_at <= now() THEN
      UPDATE public.child_share_invitations
      SET status = 'expired', updated_at = now()
      WHERE id = v_invitation.id;
    END IF;
    RETURN;
  END IF;
  INSERT INTO public.child_collaborators(child_id, collaborator_id)
  VALUES (v_invitation.child_id, v_user_id)
  ON CONFLICT (child_id, collaborator_id) DO NOTHING;
  UPDATE public.child_share_invitations
  SET status = 'accepted', accepted_at = now(),
      accepted_by = v_user_id, updated_at = now()
  WHERE id = v_invitation.id;
  RETURN QUERY SELECT v_invitation.child_id, false;
END;
\$\$;
REVOKE ALL ON FUNCTION public.accept_child_share(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_child_share(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.decline_child_share(p_token_hash TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS \$\$
DECLARE
  v_invitation public.child_share_invitations%ROWTYPE;
  v_user_id UUID := auth.uid();
  v_email TEXT;
BEGIN
  IF v_user_id IS NULL THEN RETURN false; END IF;
  SELECT lower(email) INTO v_email FROM auth.users WHERE id = v_user_id;
  IF coalesce(v_email, '') = '' THEN RETURN false; END IF;
  SELECT * INTO v_invitation
  FROM public.child_share_invitations
  WHERE token_hash = p_token_hash FOR UPDATE;
  IF NOT FOUND OR lower(v_invitation.recipient_email) <> v_email
     OR v_invitation.status <> 'pending' THEN
    RETURN false;
  END IF;
  UPDATE public.child_share_invitations
  SET status = 'cancelled', cancelled_at = now(), updated_at = now()
  WHERE id = v_invitation.id;
  RETURN true;
END;
\$\$;
REVOKE ALL ON FUNCTION public.decline_child_share(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.decline_child_share(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.revoke_child_share(
  p_child_id UUID, p_collaborator_id UUID
)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS \$\$
DECLARE
  v_email TEXT;
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  PERFORM id FROM public.children WHERE id = p_child_id FOR UPDATE;
  IF NOT public.check_subscription_allowed()
     OR NOT public.is_child_owner(p_child_id) THEN RETURN false; END IF;
  SELECT lower(email) INTO v_email FROM auth.users WHERE id = p_collaborator_id;
  IF coalesce(v_email, '') = '' THEN RETURN false; END IF;
  PERFORM id FROM public.child_share_invitations
  WHERE child_id = p_child_id
    AND (accepted_by = p_collaborator_id OR lower(recipient_email) = v_email)
    AND status IN ('pending', 'accepted')
  FOR UPDATE;
  UPDATE public.child_share_invitations
  SET status = 'revoked', revoked_at = now(), updated_at = now()
  WHERE child_id = p_child_id
    AND (accepted_by = p_collaborator_id OR lower(recipient_email) = v_email)
    AND status IN ('pending', 'accepted');
  DELETE FROM public.child_collaborators
  WHERE child_id = p_child_id AND collaborator_id = p_collaborator_id;
  RETURN true;
END;
\$\$;
REVOKE ALL ON FUNCTION public.revoke_child_share(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.revoke_child_share(UUID, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.transfer_child_ownership(
  p_child_id UUID, p_new_owner_id UUID
)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS \$\$
DECLARE
  v_old_owner_id UUID := auth.uid();
BEGIN
  IF v_old_owner_id IS NULL THEN RETURN false; END IF;
  PERFORM id FROM public.children WHERE id = p_child_id FOR UPDATE;
  IF NOT public.check_subscription_allowed()
     OR NOT public.is_child_owner(p_child_id) THEN RETURN false; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.child_collaborators
    WHERE child_id = p_child_id AND collaborator_id = p_new_owner_id
  ) THEN RETURN false; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_new_owner_id
      AND public.check_profile_subscription_allowed(p_new_owner_id)
  ) THEN RETURN false; END IF;
  PERFORM id FROM public.child_share_invitations
  WHERE child_id = p_child_id AND status = 'pending'
  FOR UPDATE;
  UPDATE public.child_share_invitations
  SET status = 'revoked', revoked_at = now(), updated_at = now()
  WHERE child_id = p_child_id AND status = 'pending';
  PERFORM set_config('stepup.owner_transfer_rpc', 'allowed', true);
  UPDATE public.children SET therapist_id = p_new_owner_id WHERE id = p_child_id;
  PERFORM set_config('stepup.owner_transfer_rpc', '', true);
  DELETE FROM public.child_collaborators
  WHERE child_id = p_child_id AND collaborator_id = p_new_owner_id;
  INSERT INTO public.child_collaborators(child_id, collaborator_id)
  VALUES (p_child_id, v_old_owner_id)
  ON CONFLICT (child_id, collaborator_id) DO NOTHING;
  RETURN true;
END;
\$\$;
REVOKE ALL ON FUNCTION public.transfer_child_ownership(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.transfer_child_ownership(UUID, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_child_owner_transfer()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS \$\$
BEGIN
  IF NEW.therapist_id IS DISTINCT FROM OLD.therapist_id
     AND coalesce(current_setting('stepup.owner_transfer_rpc', true), '') <> 'allowed' THEN
    RAISE EXCEPTION 'Ownership changes require transfer_child_ownership';
  END IF;
  RETURN NEW;
END;
\$\$;
DROP TRIGGER IF EXISTS guard_child_owner_transfer_trigger ON public.children;
CREATE TRIGGER guard_child_owner_transfer_trigger
BEFORE UPDATE ON public.children
FOR EACH ROW EXECUTE FUNCTION public.guard_child_owner_transfer();

-- 18. Selected ai_report sharing (see migration 20260825120000_report_sharing.sql
-- for the SECURITY DEFINER RPC definitions; keep this schema in sync with it).
CREATE TABLE IF NOT EXISTS public.report_share_invitations (
  id UUID PRIMARY KEY,
  report_id UUID NOT NULL REFERENCES public.ai_reports(id) ON DELETE CASCADE,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  invited_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  token_version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'expired', 'cancelled', 'revoked')),
  expires_at TIMESTAMPTZ NOT NULL, sent_at TIMESTAMPTZ, accepted_at TIMESTAMPTZ,
  accepted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  cancelled_at TIMESTAMPTZ, revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS report_share_active_unique
  ON public.report_share_invitations(report_id, lower(recipient_email)) WHERE status IN ('pending', 'accepted');
CREATE INDEX IF NOT EXISTS report_share_owner_idx
  ON public.report_share_invitations(report_id, invited_by, created_at DESC);
CREATE INDEX IF NOT EXISTS report_share_recipient_idx
  ON public.report_share_invitations(accepted_by, status);
ALTER TABLE public.report_share_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.report_share_invitations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.report_share_invitations TO service_role;

-- 19. Read-only patient-file sharing
-- Legacy child_collaborators rows are retained for compatibility, but they no
-- longer grant access to any child resource. The report-share RPCs above are
-- the only recipient access path.
CREATE OR REPLACE FUNCTION public.can_access_child(
  p_child_id UUID,
  p_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS \$\$
  SELECT EXISTS (
    SELECT 1 FROM public.children
    WHERE id = p_child_id AND therapist_id = p_user_id
  );
\$\$;

DROP POLICY IF EXISTS collaborators_manage_policy ON public.child_collaborators;
DROP POLICY IF EXISTS child_collaborators_select_policy ON public.child_collaborators;
DROP POLICY IF EXISTS child_collaborators_insert_policy ON public.child_collaborators;
DROP POLICY IF EXISTS child_collaborators_update_policy ON public.child_collaborators;
DROP POLICY IF EXISTS child_collaborators_delete_policy ON public.child_collaborators;
CREATE POLICY child_collaborators_select_policy ON public.child_collaborators
  FOR SELECT TO authenticated USING (public.is_child_owner(child_id));

DROP POLICY IF EXISTS children_select_policy ON public.children;
DROP POLICY IF EXISTS children_update_policy ON public.children;
DROP POLICY IF EXISTS children_insert_policy ON public.children;
DROP POLICY IF EXISTS children_delete_policy ON public.children;
DROP POLICY IF EXISTS children_manage_policy ON public.children;
CREATE POLICY children_select_policy ON public.children
  FOR SELECT TO authenticated USING (public.is_child_owner(id));
CREATE POLICY children_insert_policy ON public.children
  FOR INSERT TO authenticated WITH CHECK (therapist_id = auth.uid());
CREATE POLICY children_update_policy ON public.children
  FOR UPDATE TO authenticated
  USING (public.is_child_owner(id)) WITH CHECK (public.is_child_owner(id));
CREATE POLICY children_delete_policy ON public.children
  FOR DELETE TO authenticated USING (public.is_child_owner(id));

DROP POLICY IF EXISTS sessions_select_policy ON public.sessions;
DROP POLICY IF EXISTS sessions_insert_policy ON public.sessions;
DROP POLICY IF EXISTS sessions_update_policy ON public.sessions;
DROP POLICY IF EXISTS sessions_delete_policy ON public.sessions;
CREATE POLICY sessions_select_policy ON public.sessions
  FOR SELECT TO authenticated USING (
    public.is_child_owner(child_id)
    OR (
      is_locked = true
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid() AND p.is_admin = true
      )
    )
  );
CREATE POLICY sessions_insert_policy ON public.sessions
  FOR INSERT TO authenticated WITH CHECK (public.is_child_owner(child_id));
CREATE POLICY sessions_update_policy ON public.sessions
  FOR UPDATE TO authenticated USING (public.is_child_owner(child_id))
  WITH CHECK (public.is_child_owner(child_id));
CREATE POLICY sessions_delete_policy ON public.sessions
  FOR DELETE TO authenticated USING (public.is_child_owner(child_id));

DROP POLICY IF EXISTS ai_reports_select_policy ON public.ai_reports;
DROP POLICY IF EXISTS ai_reports_insert_policy ON public.ai_reports;
DROP POLICY IF EXISTS ai_reports_update_policy ON public.ai_reports;
DROP POLICY IF EXISTS ai_reports_delete_policy ON public.ai_reports;
DROP POLICY IF EXISTS reports_select_policy ON public.ai_reports;
DROP POLICY IF EXISTS reports_insert_policy ON public.ai_reports;
DROP POLICY IF EXISTS reports_update_policy ON public.ai_reports;
DROP POLICY IF EXISTS reports_delete_policy ON public.ai_reports;
CREATE POLICY ai_reports_select_policy ON public.ai_reports
  FOR SELECT TO authenticated USING (public.is_child_owner(child_id));
CREATE POLICY ai_reports_insert_policy ON public.ai_reports
  FOR INSERT TO authenticated
  WITH CHECK (public.is_child_owner(child_id) AND therapist_id = auth.uid());
CREATE POLICY ai_reports_update_policy ON public.ai_reports
  FOR UPDATE TO authenticated USING (public.is_child_owner(child_id))
  WITH CHECK (public.is_child_owner(child_id));
CREATE POLICY ai_reports_delete_policy ON public.ai_reports
  FOR DELETE TO authenticated USING (public.is_child_owner(child_id));

DROP POLICY IF EXISTS child_files_select_policy ON public.child_files;
DROP POLICY IF EXISTS child_files_insert_policy ON public.child_files;
DROP POLICY IF EXISTS child_files_update_policy ON public.child_files;
DROP POLICY IF EXISTS child_files_delete_policy ON public.child_files;
DROP POLICY IF EXISTS files_manage_policy ON public.child_files;
CREATE POLICY child_files_select_policy ON public.child_files
  FOR SELECT TO authenticated USING (public.is_child_owner(child_id));
CREATE POLICY child_files_insert_policy ON public.child_files
  FOR INSERT TO authenticated WITH CHECK (public.is_child_owner(child_id));
CREATE POLICY child_files_update_policy ON public.child_files
  FOR UPDATE TO authenticated USING (public.is_child_owner(child_id))
  WITH CHECK (public.is_child_owner(child_id));
CREATE POLICY child_files_delete_policy ON public.child_files
  FOR DELETE TO authenticated USING (public.is_child_owner(child_id));

DROP POLICY IF EXISTS yearly_goals_select_policy ON public.yearly_goals;
DROP POLICY IF EXISTS yearly_goals_insert_policy ON public.yearly_goals;
DROP POLICY IF EXISTS yearly_goals_update_policy ON public.yearly_goals;
DROP POLICY IF EXISTS yearly_goals_delete_policy ON public.yearly_goals;
DROP POLICY IF EXISTS goals_select_policy ON public.yearly_goals;
DROP POLICY IF EXISTS goals_insert_policy ON public.yearly_goals;
DROP POLICY IF EXISTS goals_update_policy ON public.yearly_goals;
DROP POLICY IF EXISTS goals_delete_policy ON public.yearly_goals;
CREATE POLICY yearly_goals_select_policy ON public.yearly_goals
  FOR SELECT TO authenticated USING (public.is_child_owner(child_id));
CREATE POLICY yearly_goals_insert_policy ON public.yearly_goals
  FOR INSERT TO authenticated WITH CHECK (public.is_child_owner(child_id));
CREATE POLICY yearly_goals_update_policy ON public.yearly_goals
  FOR UPDATE TO authenticated USING (public.is_child_owner(child_id))
  WITH CHECK (public.is_child_owner(child_id));
CREATE POLICY yearly_goals_delete_policy ON public.yearly_goals
  FOR DELETE TO authenticated USING (public.is_child_owner(child_id));

DROP POLICY IF EXISTS ai_insights_select_policy ON public.ai_insights;
DROP POLICY IF EXISTS ai_insights_insert_policy ON public.ai_insights;
DROP POLICY IF EXISTS ai_insights_update_policy ON public.ai_insights;
DROP POLICY IF EXISTS ai_insights_delete_policy ON public.ai_insights;
DROP POLICY IF EXISTS insights_select_policy ON public.ai_insights;
DROP POLICY IF EXISTS insights_insert_policy ON public.ai_insights;
DROP POLICY IF EXISTS insights_update_policy ON public.ai_insights;
DROP POLICY IF EXISTS insights_delete_policy ON public.ai_insights;
CREATE POLICY ai_insights_select_policy ON public.ai_insights
  FOR SELECT TO authenticated USING (public.is_child_owner(child_id));
CREATE POLICY ai_insights_insert_policy ON public.ai_insights
  FOR INSERT TO authenticated WITH CHECK (public.is_child_owner(child_id));
CREATE POLICY ai_insights_update_policy ON public.ai_insights
  FOR UPDATE TO authenticated USING (public.is_child_owner(child_id))
  WITH CHECK (public.is_child_owner(child_id));
CREATE POLICY ai_insights_delete_policy ON public.ai_insights
  FOR DELETE TO authenticated USING (public.is_child_owner(child_id));

DROP POLICY IF EXISTS session_preparations_select_policy ON public.session_preparations;
DROP POLICY IF EXISTS session_preparations_insert_policy ON public.session_preparations;
DROP POLICY IF EXISTS session_preparations_update_policy ON public.session_preparations;
CREATE POLICY session_preparations_select_policy ON public.session_preparations
  FOR SELECT TO authenticated USING (public.is_child_owner(child_id));
CREATE POLICY session_preparations_insert_policy ON public.session_preparations
  FOR INSERT TO authenticated WITH CHECK (public.is_child_owner(child_id));
CREATE POLICY session_preparations_update_policy ON public.session_preparations
  FOR UPDATE TO authenticated USING (public.is_child_owner(child_id))
  WITH CHECK (public.is_child_owner(child_id));

-- Legacy child-share acceptance must not create a whole-file collaborator.
CREATE OR REPLACE FUNCTION public.accept_child_share(p_token_hash TEXT)
RETURNS TABLE(accepted_child_id UUID, already_accepted BOOLEAN)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS \$\$
DECLARE
  v_invitation public.child_share_invitations%ROWTYPE;
  v_user_id UUID := auth.uid();
  v_email TEXT;
  v_child_id UUID;
BEGIN
  IF v_user_id IS NULL THEN RETURN; END IF;
  SELECT child_id INTO v_child_id FROM public.child_share_invitations
  WHERE token_hash = p_token_hash;
  IF v_child_id IS NULL THEN RETURN; END IF;
  PERFORM id FROM public.children WHERE id = v_child_id FOR UPDATE;
  IF NOT public.check_subscription_allowed() THEN RETURN; END IF;
  SELECT lower(email) INTO v_email FROM auth.users WHERE id = v_user_id;
  IF coalesce(v_email, '') = '' THEN RETURN; END IF;
  SELECT * INTO v_invitation FROM public.child_share_invitations
  WHERE token_hash = p_token_hash AND child_id = v_child_id FOR UPDATE;
  IF NOT FOUND OR lower(v_invitation.recipient_email) <> v_email THEN RETURN; END IF;
  IF v_invitation.status = 'accepted' AND v_invitation.accepted_by = v_user_id THEN
    RETURN QUERY SELECT v_invitation.child_id, true;
    RETURN;
  END IF;
  IF v_invitation.status <> 'pending' OR v_invitation.expires_at <= now() THEN
    IF v_invitation.status = 'pending' AND v_invitation.expires_at <= now() THEN
      UPDATE public.child_share_invitations SET status = 'expired', updated_at = now()
      WHERE id = v_invitation.id;
    END IF;
    RETURN;
  END IF;
  UPDATE public.child_share_invitations
  SET status = 'accepted', accepted_at = now(),
      accepted_by = v_user_id, updated_at = now()
  WHERE id = v_invitation.id;
  RETURN QUERY SELECT v_invitation.child_id, false;
END;
\$\$;
REVOKE ALL ON FUNCTION public.accept_child_share(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_child_share(TEXT) TO authenticated;
`;

// Keep this fresh-install companion aligned with
// 20260825120000_report_sharing.sql. The functions intentionally lock the
// child before the invitation row and never grant table access to recipients.
const REPORT_SHARE_RPC_SETUP = String.raw`
CREATE OR REPLACE FUNCTION public.create_report_share_invitation(p_invitation_id UUID,p_report_id UUID,p_owner_id UUID,p_recipient_email TEXT,p_token_hash TEXT,p_expires_at TIMESTAMPTZ) RETURNS SETOF public.report_share_invitations LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c UUID; x public.report_share_invitations%ROWTYPE; BEGIN
 SELECT child_id INTO c FROM public.ai_reports WHERE id=p_report_id; IF c IS NULL THEN RETURN; END IF; PERFORM id FROM public.children WHERE id=c FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM public.ai_reports r WHERE r.id=p_report_id AND r.child_id=c AND r.therapist_id=p_owner_id AND r.type IN ('iep','iep_archive','progress','summary') AND public.can_access_child(c,p_owner_id) AND public.check_profile_subscription_allowed(p_owner_id)) THEN RETURN; END IF;
 SELECT * INTO x FROM public.report_share_invitations WHERE report_id=p_report_id AND lower(recipient_email)=lower(p_recipient_email) AND status='pending' FOR UPDATE;
 IF FOUND THEN UPDATE public.report_share_invitations SET token_hash=p_token_hash,token_version=token_version+1,expires_at=p_expires_at,sent_at=NULL,updated_at=now() WHERE id=x.id RETURNING * INTO x;
 ELSE BEGIN INSERT INTO public.report_share_invitations(id,report_id,child_id,invited_by,recipient_email,token_hash,expires_at) VALUES(p_invitation_id,p_report_id,c,p_owner_id,lower(p_recipient_email),p_token_hash,p_expires_at) RETURNING * INTO x; EXCEPTION WHEN unique_violation THEN RETURN; END; END IF; RETURN NEXT x; END $$;
CREATE OR REPLACE FUNCTION public.resend_report_share_invitation(p_invitation_id UUID,p_owner_id UUID,p_token_hash TEXT,p_expires_at TIMESTAMPTZ) RETURNS SETOF public.report_share_invitations LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c UUID; x public.report_share_invitations%ROWTYPE; BEGIN SELECT child_id INTO c FROM public.report_share_invitations WHERE id=p_invitation_id; IF c IS NULL THEN RETURN; END IF; PERFORM id FROM public.children WHERE id=c FOR UPDATE; SELECT * INTO x FROM public.report_share_invitations WHERE id=p_invitation_id AND child_id=c FOR UPDATE;
 IF NOT FOUND OR x.invited_by<>p_owner_id OR x.status NOT IN ('pending','expired') OR NOT EXISTS(SELECT 1 FROM public.ai_reports r WHERE r.id=x.report_id AND r.child_id=c AND r.therapist_id=p_owner_id AND r.type IN ('iep','iep_archive','progress','summary') AND public.can_access_child(c,p_owner_id) AND public.check_profile_subscription_allowed(p_owner_id)) THEN RETURN; END IF; UPDATE public.report_share_invitations SET status='pending',token_hash=p_token_hash,token_version=token_version+1,expires_at=p_expires_at,sent_at=NULL,cancelled_at=NULL,updated_at=now() WHERE id=x.id RETURNING * INTO x; RETURN NEXT x; END $$;
CREATE OR REPLACE FUNCTION public.change_report_share_status(p_invitation_id UUID,p_owner_id UUID,p_from TEXT[],p_to TEXT) RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c UUID; x public.report_share_invitations%ROWTYPE; BEGIN SELECT child_id INTO c FROM public.report_share_invitations WHERE id=p_invitation_id; IF c IS NULL THEN RETURN false; END IF; PERFORM id FROM public.children WHERE id=c FOR UPDATE; SELECT * INTO x FROM public.report_share_invitations WHERE id=p_invitation_id AND child_id=c FOR UPDATE;
 IF NOT FOUND OR x.invited_by<>p_owner_id OR x.status<>ALL(p_from) OR NOT EXISTS(SELECT 1 FROM public.ai_reports r WHERE r.id=x.report_id AND r.child_id=c AND r.therapist_id=p_owner_id AND public.can_access_child(c,p_owner_id)) THEN RETURN false; END IF; UPDATE public.report_share_invitations SET status=p_to,cancelled_at=CASE WHEN p_to='cancelled' THEN now() ELSE cancelled_at END,revoked_at=CASE WHEN p_to='revoked' THEN now() ELSE revoked_at END,updated_at=now() WHERE id=x.id; RETURN true; END $$;
CREATE OR REPLACE FUNCTION public.cancel_report_share_invitation(p_invitation_id UUID,p_owner_id UUID) RETURNS BOOLEAN LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$ SELECT public.change_report_share_status(p_invitation_id,p_owner_id,ARRAY['pending'],'cancelled') $$;
CREATE OR REPLACE FUNCTION public.revoke_report_share_invitation(p_invitation_id UUID,p_owner_id UUID) RETURNS BOOLEAN LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$ SELECT public.change_report_share_status(p_invitation_id,p_owner_id,ARRAY['pending','accepted'],'revoked') $$;
CREATE OR REPLACE FUNCTION public.accept_report_share(p_token_hash TEXT) RETURNS TABLE(share_id UUID,shared_report_id UUID,already_accepted BOOLEAN) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c UUID; x public.report_share_invitations%ROWTYPE; e TEXT:=lower(coalesce((SELECT email FROM auth.users WHERE id=auth.uid()),'')); BEGIN IF auth.uid() IS NULL OR e='' THEN RETURN; END IF; SELECT child_id INTO c FROM public.report_share_invitations WHERE token_hash=p_token_hash; IF c IS NULL THEN RETURN; END IF; PERFORM id FROM public.children WHERE id=c FOR UPDATE; SELECT * INTO x FROM public.report_share_invitations WHERE token_hash=p_token_hash AND child_id=c FOR UPDATE;
 IF NOT FOUND OR lower(x.recipient_email)<>e OR NOT public.check_subscription_allowed() OR NOT EXISTS(SELECT 1 FROM public.ai_reports WHERE id=x.report_id AND child_id=c AND therapist_id=x.invited_by AND type IN ('iep','iep_archive','progress','summary')) OR NOT public.can_access_child(c,x.invited_by) THEN RETURN; END IF; IF x.status='accepted' AND x.accepted_by=auth.uid() THEN RETURN QUERY SELECT x.id,x.report_id,true; RETURN; END IF; IF x.status<>'pending' OR x.expires_at<=now() THEN IF x.status='pending' THEN UPDATE public.report_share_invitations SET status='expired',updated_at=now() WHERE id=x.id; END IF; RETURN; END IF; UPDATE public.report_share_invitations SET status='accepted',accepted_by=auth.uid(),accepted_at=now(),updated_at=now() WHERE id=x.id; RETURN QUERY SELECT x.id,x.report_id,false; END $$;
CREATE OR REPLACE FUNCTION public.decline_report_share(p_token_hash TEXT) RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c UUID; x public.report_share_invitations%ROWTYPE; e TEXT:=lower(coalesce((SELECT email FROM auth.users WHERE id=auth.uid()),'')); BEGIN IF auth.uid() IS NULL OR e='' THEN RETURN false; END IF; SELECT child_id INTO c FROM public.report_share_invitations WHERE token_hash=p_token_hash; IF c IS NULL THEN RETURN false; END IF; PERFORM id FROM public.children WHERE id=c FOR UPDATE; SELECT * INTO x FROM public.report_share_invitations WHERE token_hash=p_token_hash AND child_id=c FOR UPDATE; IF NOT FOUND OR x.status<>'pending' OR lower(x.recipient_email)<>e THEN RETURN false; END IF; UPDATE public.report_share_invitations SET status='cancelled',cancelled_at=now(),updated_at=now() WHERE id=x.id; RETURN true; END $$;
REVOKE ALL ON FUNCTION public.create_report_share_invitation(UUID,UUID,UUID,TEXT,TEXT,TIMESTAMPTZ),public.resend_report_share_invitation(UUID,UUID,TEXT,TIMESTAMPTZ),public.change_report_share_status(UUID,UUID,TEXT[],TEXT),public.cancel_report_share_invitation(UUID,UUID),public.revoke_report_share_invitation(UUID,UUID),public.accept_report_share(TEXT),public.decline_report_share(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_report_share_invitation(UUID,UUID,UUID,TEXT,TEXT,TIMESTAMPTZ),public.resend_report_share_invitation(UUID,UUID,TEXT,TIMESTAMPTZ),public.cancel_report_share_invitation(UUID,UUID),public.revoke_report_share_invitation(UUID,UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.accept_report_share(TEXT),public.decline_report_share(TEXT) TO authenticated;
`;
const CALENDAR_TREATMENT_OCCURRENCE_SETUP = String.raw`
-- Apply the owner-only policy after is_child_owner() is defined above.
DROP POLICY IF EXISTS calendar_treatment_occurrences_select ON public.calendar_treatment_occurrences;
DROP POLICY IF EXISTS calendar_treatment_occurrences_insert ON public.calendar_treatment_occurrences;
DROP POLICY IF EXISTS calendar_treatment_occurrences_update ON public.calendar_treatment_occurrences;
CREATE POLICY calendar_treatment_occurrences_select ON public.calendar_treatment_occurrences
  FOR SELECT TO authenticated
  USING (therapist_id = auth.uid() AND public.is_child_owner(child_id));
CREATE POLICY calendar_treatment_occurrences_insert ON public.calendar_treatment_occurrences
  FOR INSERT TO authenticated
  WITH CHECK (therapist_id = auth.uid() AND public.is_child_owner(child_id));
CREATE POLICY calendar_treatment_occurrences_update ON public.calendar_treatment_occurrences
  FOR UPDATE TO authenticated
  USING (therapist_id = auth.uid() AND public.is_child_owner(child_id))
  WITH CHECK (therapist_id = auth.uid() AND public.is_child_owner(child_id));

CREATE OR REPLACE FUNCTION public.guard_calendar_treatment_occurrence()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner UUID;
BEGIN
  IF TG_OP = 'UPDATE' AND (
    NEW.id IS DISTINCT FROM OLD.id OR
    NEW.therapist_id IS DISTINCT FROM OLD.therapist_id OR
    NEW.child_id IS DISTINCT FROM OLD.child_id OR
    NEW.schedule_slot_id IS DISTINCT FROM OLD.schedule_slot_id OR
    NEW.occurrence_date IS DISTINCT FROM OLD.occurrence_date OR
    NEW.start_time IS DISTINCT FROM OLD.start_time OR
    NEW.end_time IS DISTINCT FROM OLD.end_time
  ) THEN
    RAISE EXCEPTION 'calendar occurrence identity is immutable'
      USING ERRCODE = '23514';
  END IF;
  SELECT therapist_id INTO v_owner
  FROM public.children WHERE id = NEW.child_id;
  IF v_owner IS NULL OR v_owner <> NEW.therapist_id THEN
    RAISE EXCEPTION 'calendar occurrence must belong to the child owner'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.attendance_status IN ('cancelled', 'no_show')
     AND EXISTS (
       SELECT 1 FROM public.sessions
       WHERE calendar_occurrence_id = NEW.id
     ) THEN
    RAISE EXCEPTION 'documented treatment cannot be cancelled or marked no-show'
      USING ERRCODE = '23514';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS calendar_treatment_occurrence_guard ON public.calendar_treatment_occurrences;
CREATE TRIGGER calendar_treatment_occurrence_guard
  BEFORE INSERT OR UPDATE ON public.calendar_treatment_occurrences
  FOR EACH ROW EXECUTE FUNCTION public.guard_calendar_treatment_occurrence();

CREATE OR REPLACE FUNCTION public.guard_session_calendar_occurrence()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_occurrence public.calendar_treatment_occurrences%ROWTYPE;
BEGIN
  IF NEW.calendar_occurrence_id IS NULL THEN RETURN NEW; END IF;
  IF NEW.is_locked THEN
    RAISE EXCEPTION 'locked sessions cannot be linked to a calendar occurrence'
      USING ERRCODE = '23514';
  END IF;
  SELECT * INTO v_occurrence
  FROM public.calendar_treatment_occurrences
  WHERE id = NEW.calendar_occurrence_id
  FOR UPDATE;
  IF NOT FOUND OR v_occurrence.child_id <> NEW.child_id THEN
    RAISE EXCEPTION 'calendar occurrence does not belong to this child'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.children
    WHERE id = NEW.child_id AND therapist_id = v_occurrence.therapist_id
  ) THEN
    RAISE EXCEPTION 'calendar occurrence therapist does not own this child'
      USING ERRCODE = '42501';
  END IF;
  IF auth.uid() IS NOT NULL AND auth.uid() <> v_occurrence.therapist_id THEN
    RAISE EXCEPTION 'only the owning therapist can link a session to this occurrence'
      USING ERRCODE = '42501';
  END IF;
  IF v_occurrence.attendance_status IN ('cancelled', 'no_show') THEN
    RAISE EXCEPTION 'reopen the cancelled or no-show occurrence before documenting it'
      USING ERRCODE = '23514';
  END IF;
  UPDATE public.calendar_treatment_occurrences
  SET attendance_status = 'held', updated_at = now()
  WHERE id = NEW.calendar_occurrence_id;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS session_calendar_occurrence_guard ON public.sessions;
CREATE TRIGGER session_calendar_occurrence_guard
  BEFORE INSERT OR UPDATE OF calendar_occurrence_id, child_id, is_locked
  ON public.sessions
  FOR EACH ROW EXECUTE FUNCTION public.guard_session_calendar_occurrence();

CREATE OR REPLACE FUNCTION public.set_calendar_treatment_attendance(
  p_occurrence_id UUID,
  p_attendance_status TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_occurrence public.calendar_treatment_occurrences%ROWTYPE;
BEGIN
  IF p_attendance_status NOT IN ('scheduled', 'held', 'cancelled', 'no_show') THEN
    RAISE EXCEPTION 'invalid attendance status' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_occurrence
  FROM public.calendar_treatment_occurrences
  WHERE id = p_occurrence_id AND therapist_id = auth.uid()
  FOR UPDATE;
  IF NOT FOUND OR NOT public.is_child_owner(v_occurrence.child_id) THEN
    RAISE EXCEPTION 'calendar occurrence not found or access denied'
      USING ERRCODE = '42501';
  END IF;
  IF p_attendance_status IN ('cancelled', 'no_show')
     AND EXISTS (
       SELECT 1 FROM public.sessions
       WHERE calendar_occurrence_id = p_occurrence_id
     ) THEN
    RAISE EXCEPTION 'למפגש כבר קיים תיעוד. יש להסיר את הקישור לפני ביטול או סימון אי-הגעה.'
      USING ERRCODE = '23514';
  END IF;
  UPDATE public.calendar_treatment_occurrences
  SET attendance_status = p_attendance_status, updated_at = now()
  WHERE id = p_occurrence_id;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.link_calendar_treatment_session(
  p_occurrence_id UUID,
  p_session_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_occurrence public.calendar_treatment_occurrences%ROWTYPE;
  v_session public.sessions%ROWTYPE;
BEGIN
  SELECT * INTO v_occurrence
  FROM public.calendar_treatment_occurrences
  WHERE id = p_occurrence_id AND therapist_id = auth.uid()
  FOR UPDATE;
  IF NOT FOUND OR NOT public.is_child_owner(v_occurrence.child_id) THEN
    RAISE EXCEPTION 'calendar occurrence not found or access denied'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_session FROM public.sessions
  WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR v_session.child_id <> v_occurrence.child_id THEN
    RAISE EXCEPTION 'session does not belong to this child'
      USING ERRCODE = '42501';
  END IF;
  IF v_session.is_locked THEN
    RAISE EXCEPTION 'locked sessions cannot be linked'
      USING ERRCODE = '23514';
  END IF;
  IF v_session.calendar_occurrence_id IS NOT NULL
     AND v_session.calendar_occurrence_id <> p_occurrence_id THEN
    RAISE EXCEPTION 'session is already linked to another occurrence'
      USING ERRCODE = '23505';
  END IF;
  IF v_occurrence.attendance_status IN ('cancelled', 'no_show') THEN
    RAISE EXCEPTION 'reopen the cancelled or no-show occurrence before linking a session'
      USING ERRCODE = '23514';
  END IF;
  UPDATE public.sessions SET calendar_occurrence_id = p_occurrence_id
  WHERE id = p_session_id
    AND (calendar_occurrence_id IS NULL OR calendar_occurrence_id = p_occurrence_id);
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.unlink_calendar_treatment_session(p_occurrence_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_unlinked UUID;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.calendar_treatment_occurrences o
    WHERE o.id = p_occurrence_id
      AND o.therapist_id = auth.uid()
      AND public.is_child_owner(o.child_id)
  ) THEN
    RAISE EXCEPTION 'calendar occurrence not found or access denied'
      USING ERRCODE = '42501';
  END IF;
  UPDATE public.sessions
  SET calendar_occurrence_id = NULL
  WHERE calendar_occurrence_id = p_occurrence_id AND is_locked = false
  RETURNING id INTO v_unlinked;
  IF v_unlinked IS NULL AND EXISTS (
    SELECT 1 FROM public.sessions
    WHERE calendar_occurrence_id = p_occurrence_id
  ) THEN
    RAISE EXCEPTION 'locked session cannot be unlinked from its calendar occurrence'
      USING ERRCODE = '23514';
  END IF;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_calendar_treatment_occurrence() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.guard_session_calendar_occurrence() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.set_calendar_treatment_attendance(UUID, TEXT) FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.link_calendar_treatment_session(UUID, UUID) FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.unlink_calendar_treatment_session(UUID) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.set_calendar_treatment_attendance(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.link_calendar_treatment_session(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.unlink_calendar_treatment_session(UUID) TO authenticated;
`;
const CALENDAR_EVENT_SESSION_LINK_SETUP = String.raw`
-- Explicit links from saved notes to one-off calendar meetings.
ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS calendar_event_id uuid;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'sessions_calendar_event_id_fkey'
      AND conrelid = 'public.sessions'::regclass
  ) THEN
    ALTER TABLE public.sessions
      ADD CONSTRAINT sessions_calendar_event_id_fkey
      FOREIGN KEY (calendar_event_id) REFERENCES public.calendar_events(id) ON DELETE SET NULL;
  END IF;
END;
$$;
CREATE UNIQUE INDEX IF NOT EXISTS sessions_calendar_event_unique
  ON public.sessions (calendar_event_id) WHERE calendar_event_id IS NOT NULL;

ALTER TABLE IF EXISTS public.school_clinic_sessions
  ADD COLUMN IF NOT EXISTS calendar_event_id uuid;
DO $$
BEGIN
  IF to_regclass('public.school_clinic_sessions') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = 'school_clinic_sessions_calendar_event_id_fkey'
        AND conrelid = 'public.school_clinic_sessions'::regclass
    ) THEN
      ALTER TABLE public.school_clinic_sessions
        ADD CONSTRAINT school_clinic_sessions_calendar_event_id_fkey
        FOREIGN KEY (calendar_event_id) REFERENCES public.calendar_events(id) ON DELETE SET NULL;
    END IF;
    CREATE UNIQUE INDEX IF NOT EXISTS school_clinic_sessions_calendar_event_unique
      ON public.school_clinic_sessions (calendar_event_id) WHERE calendar_event_id IS NOT NULL;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_session_calendar_event_link()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_child_owner uuid;
  v_event_owner uuid;
  v_description text;
  v_metadata jsonb;
BEGIN
  IF NEW.calendar_event_id IS NULL THEN RETURN NEW; END IF;
  SELECT therapist_id INTO v_child_owner FROM public.children WHERE id = NEW.child_id;
  SELECT therapist_id, description INTO v_event_owner, v_description
    FROM public.calendar_events WHERE id = NEW.calendar_event_id;
  IF v_child_owner IS NULL OR v_event_owner IS NULL
     OR v_event_owner <> v_child_owner
     OR (NEW.therapist_id IS NOT NULL AND NEW.therapist_id <> v_event_owner)
     OR left(v_description, length('__STEPUP_CALENDAR_EVENT_V1__:')) <> '__STEPUP_CALENDAR_EVENT_V1__:' THEN
    RAISE EXCEPTION 'calendar event does not belong to this private child' USING ERRCODE = '42501';
  END IF;
  BEGIN
    v_metadata := substring(v_description FROM length('__STEPUP_CALENDAR_EVENT_V1__:') + 1)::jsonb;
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'calendar event metadata is invalid' USING ERRCODE = '23514';
  END;
  IF v_metadata->>'eventMode' <> 'meeting'
     OR v_metadata->>'childType' <> 'private'
     OR v_metadata->>'childId' <> NEW.child_id::text THEN
    RAISE EXCEPTION 'calendar event is not a meeting for this private child' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS session_calendar_event_link_guard ON public.sessions;
CREATE TRIGGER session_calendar_event_link_guard
  BEFORE INSERT OR UPDATE OF calendar_event_id, child_id, therapist_id ON public.sessions
  FOR EACH ROW EXECUTE FUNCTION public.guard_session_calendar_event_link();

CREATE OR REPLACE FUNCTION public.guard_school_clinic_session_calendar_event_link()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_event_owner uuid;
  v_description text;
  v_metadata jsonb;
BEGIN
  IF NEW.calendar_event_id IS NULL THEN RETURN NEW; END IF;
  SELECT therapist_id, description INTO v_event_owner, v_description
    FROM public.calendar_events WHERE id = NEW.calendar_event_id;
  IF v_event_owner IS NULL OR v_event_owner <> NEW.therapist_id
     OR left(v_description, length('__STEPUP_CALENDAR_EVENT_V1__:')) <> '__STEPUP_CALENDAR_EVENT_V1__:' THEN
    RAISE EXCEPTION 'calendar event does not belong to this organization session therapist' USING ERRCODE = '42501';
  END IF;
  BEGIN
    v_metadata := substring(v_description FROM length('__STEPUP_CALENDAR_EVENT_V1__:') + 1)::jsonb;
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'calendar event metadata is invalid' USING ERRCODE = '23514';
  END;
  IF v_metadata->>'eventMode' <> 'meeting'
     OR v_metadata->>'childType' <> 'organization'
     OR v_metadata->>'childId' <> NEW.child_id::text
     OR v_metadata->>'organizationId' <> NEW.organization_id::text THEN
    RAISE EXCEPTION 'calendar event is not a meeting for this organization child' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
DO $$
BEGIN
  IF to_regclass('public.school_clinic_sessions') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS school_clinic_session_calendar_event_link_guard ON public.school_clinic_sessions;
    CREATE TRIGGER school_clinic_session_calendar_event_link_guard
      BEFORE INSERT OR UPDATE OF calendar_event_id, organization_id, child_id, therapist_id
      ON public.school_clinic_sessions
      FOR EACH ROW EXECUTE FUNCTION public.guard_school_clinic_session_calendar_event_link();
  END IF;
END;
$$;
CREATE OR REPLACE FUNCTION public.guard_linked_calendar_event_identity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_linked boolean;
  v_org_linked boolean := false;
  v_metadata_before jsonb;
  v_metadata_after jsonb;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.sessions WHERE calendar_event_id = OLD.id
  ) INTO v_linked;
  IF to_regclass('public.school_clinic_sessions') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.school_clinic_sessions WHERE calendar_event_id = $1)'
      INTO v_org_linked USING OLD.id;
  END IF;
  IF NOT (v_linked OR v_org_linked) THEN RETURN NEW; END IF;
  BEGIN
    v_metadata_before := substring(OLD.description FROM length('__STEPUP_CALENDAR_EVENT_V1__:') + 1)::jsonb;
    v_metadata_after := substring(NEW.description FROM length('__STEPUP_CALENDAR_EVENT_V1__:') + 1)::jsonb;
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'linked calendar event metadata is invalid' USING ERRCODE = '23514';
  END;
  IF left(OLD.description, length('__STEPUP_CALENDAR_EVENT_V1__:')) <> '__STEPUP_CALENDAR_EVENT_V1__:'
     OR left(NEW.description, length('__STEPUP_CALENDAR_EVENT_V1__:')) <> '__STEPUP_CALENDAR_EVENT_V1__:'
     OR v_metadata_before->>'eventMode' IS DISTINCT FROM v_metadata_after->>'eventMode'
     OR v_metadata_before->>'childType' IS DISTINCT FROM v_metadata_after->>'childType'
     OR v_metadata_before->>'childId' IS DISTINCT FROM v_metadata_after->>'childId'
     OR v_metadata_before->>'organizationId' IS DISTINCT FROM v_metadata_after->>'organizationId' THEN
    RAISE EXCEPTION 'cannot change the child association of a linked calendar event' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS linked_calendar_event_identity_guard ON public.calendar_events;
CREATE TRIGGER linked_calendar_event_identity_guard
  BEFORE UPDATE OF description ON public.calendar_events
  FOR EACH ROW EXECUTE FUNCTION public.guard_linked_calendar_event_identity();
REVOKE ALL ON FUNCTION public.guard_session_calendar_event_link() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.guard_school_clinic_session_calendar_event_link() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.guard_linked_calendar_event_identity() FROM PUBLIC, anon, authenticated, service_role;
`;

const CALENDAR_ORGANIZATION_EVENT_GUARD = String.raw`
CREATE OR REPLACE FUNCTION public.guard_calendar_organization_event_access()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_metadata JSONB;
  v_child_id UUID;
  v_metadata_organization_id UUID;
  v_child_organization_id UUID;
  v_child_type TEXT;
  v_actor UUID := auth.uid();
  v_is_admin BOOLEAN := false;
  v_is_manager BOOLEAN := false;
  v_is_service_role BOOLEAN :=
    coalesce(current_setting('request.jwt.claim.role', true) = 'service_role', false);
BEGIN
  IF NEW.description IS NULL
     OR left(NEW.description, length('__STEPUP_CALENDAR_EVENT_V1__:')) <> '__STEPUP_CALENDAR_EVENT_V1__:' THEN
    RETURN NEW;
  END IF;

  BEGIN
    v_metadata := substring(NEW.description FROM length('__STEPUP_CALENDAR_EVENT_V1__:') + 1)::JSONB;
    v_child_id := nullif(trim(v_metadata->>'childId'), '')::UUID;
    v_metadata_organization_id := nullif(trim(v_metadata->>'organizationId'), '')::UUID;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'organization calendar link is invalid' USING ERRCODE = '42501';
  END;
  v_child_type := v_metadata->>'childType';

  IF v_child_id IS NULL THEN
    IF v_child_type = 'organization' THEN
      RAISE EXCEPTION 'organization calendar link is incomplete' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  SELECT child.organization_id
    INTO v_child_organization_id
  FROM public.school_clinic_children AS child
  WHERE child.id = v_child_id;

  IF NOT FOUND THEN
    IF v_child_type = 'organization' THEN
      RAISE EXCEPTION 'organization calendar child is unavailable' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF v_child_type <> 'organization'
     OR v_metadata_organization_id IS DISTINCT FROM v_child_organization_id
     OR (NOT v_is_service_role AND NEW.therapist_id IS DISTINCT FROM v_actor) THEN
    RAISE EXCEPTION 'organization calendar child is not authorized' USING ERRCODE = '42501';
  END IF;

  IF v_is_service_role THEN
    RETURN NEW;
  END IF;

  SELECT coalesce(profile.is_admin, false)
    INTO v_is_admin
  FROM public.profiles AS profile
  WHERE profile.id = v_actor;

  IF NOT coalesce(v_is_admin, false) THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.organization_memberships AS membership
      WHERE membership.user_id = v_actor
        AND membership.organization_id = v_child_organization_id
        AND membership.status = 'approved'
        AND membership.organization_role = 'manager'
    ) OR (
      NOT EXISTS (
        SELECT 1
        FROM public.organization_memberships AS membership
        WHERE membership.user_id = v_actor
          AND membership.organization_id = v_child_organization_id
      )
      AND EXISTS (
        SELECT 1
        FROM public.profiles AS profile
        WHERE profile.id = v_actor
          AND profile.organization_id = v_child_organization_id
          AND profile.organization_role = 'manager'
      )
    )
    INTO v_is_manager;

    IF NOT v_is_manager AND (
      NOT EXISTS (
        SELECT 1
        FROM public.organization_memberships AS membership
        WHERE membership.user_id = v_actor
          AND membership.organization_id = v_child_organization_id
          AND membership.status = 'approved'
      )
      OR NOT EXISTS (
        SELECT 1
        FROM public.school_clinic_child_assignments AS assignment
        WHERE assignment.therapist_id = v_actor
          AND assignment.organization_id = v_child_organization_id
          AND assignment.child_id = v_child_id
          AND assignment.status = 'פעילה'
      )
    ) THEN
      RAISE EXCEPTION 'organization calendar child is not assigned to this therapist'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_calendar_organization_event_access()
  FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS calendar_organization_event_access_guard ON public.calendar_events;
CREATE TRIGGER calendar_organization_event_access_guard
  BEFORE INSERT OR UPDATE ON public.calendar_events
  FOR EACH ROW EXECUTE FUNCTION public.guard_calendar_organization_event_access();
`;

const ADAPTIVE_SESSION_LOG_SETUP = String.raw`
CREATE TABLE IF NOT EXISTS public.annual_work_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope TEXT NOT NULL CHECK (scope IN ('private', 'organization')),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  child_id UUID NOT NULL,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  profession TEXT NOT NULL,
  plan_json JSONB NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((scope = 'private' AND organization_id IS NULL)
      OR (scope = 'organization' AND organization_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS annual_work_plans_active_private_child_unique
  ON public.annual_work_plans (child_id, profession) WHERE scope = 'private' AND is_active;
CREATE UNIQUE INDEX IF NOT EXISTS annual_work_plans_active_org_child_unique
  ON public.annual_work_plans (organization_id, child_id, profession)
  WHERE scope = 'organization' AND is_active;
CREATE INDEX IF NOT EXISTS annual_work_plans_scope_child_updated_idx
  ON public.annual_work_plans (scope, organization_id, child_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.adaptive_session_cycles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope TEXT NOT NULL CHECK (scope IN ('private', 'organization')),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  child_id UUID NOT NULL,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  profession TEXT NOT NULL,
  annual_work_plan_id UUID REFERENCES public.annual_work_plans(id) ON DELETE SET NULL,
  cycle_number INTEGER NOT NULL DEFAULT 1 CHECK (cycle_number > 0),
  current_step INTEGER NOT NULL DEFAULT 1 CHECK (current_step BETWEEN 1 AND 4),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'completed', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((scope = 'private' AND organization_id IS NULL)
      OR (scope = 'organization' AND organization_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS adaptive_session_cycles_active_private_child_unique
  ON public.adaptive_session_cycles (child_id, profession)
  WHERE scope = 'private' AND status = 'active';
CREATE UNIQUE INDEX IF NOT EXISTS adaptive_session_cycles_active_org_child_unique
  ON public.adaptive_session_cycles (organization_id, child_id, profession)
  WHERE scope = 'organization' AND status = 'active';
CREATE INDEX IF NOT EXISTS adaptive_session_cycles_scope_child_updated_idx
  ON public.adaptive_session_cycles (scope, organization_id, child_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.adaptive_session_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id UUID NOT NULL REFERENCES public.adaptive_session_cycles(id) ON DELETE CASCADE,
  step_number INTEGER NOT NULL CHECK (step_number BETWEEN 1 AND 4),
  goal_id TEXT,
  goal_title TEXT NOT NULL,
  goal_area TEXT NOT NULL DEFAULT '',
  planned_activity TEXT NOT NULL DEFAULT '',
  target_support_level TEXT NOT NULL DEFAULT 'partial'
    CHECK (target_support_level IN ('full', 'partial', 'independent')),
  difficulty_level TEXT NOT NULL DEFAULT 'standard'
    CHECK (difficulty_level IN ('foundation', 'standard', 'challenge')),
  worksheet_recommended BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned', 'prepared', 'completed', 'postponed')),
  linked_preparation_id UUID REFERENCES public.session_preparations(id) ON DELETE SET NULL,
  linked_private_session_id UUID REFERENCES public.sessions(id) ON DELETE SET NULL,
  linked_organization_session_id UUID REFERENCES public.school_clinic_sessions(id) ON DELETE SET NULL,
  outcome TEXT CHECK (outcome IN ('achieved', 'in_progress', 'needs_more_practice')),
  actual_support_level TEXT CHECK (actual_support_level IN ('full', 'partial', 'independent')),
  suggested_support_level TEXT CHECK (suggested_support_level IN ('full', 'partial', 'independent')),
  suggested_difficulty_level TEXT CHECK (suggested_difficulty_level IN ('foundation', 'standard', 'challenge')),
  adaptation_suggestion TEXT NOT NULL DEFAULT '',
  therapist_note TEXT NOT NULL DEFAULT '',
  preparation_content JSONB NOT NULL DEFAULT '{}'::jsonb,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (cycle_id, step_number),
  CHECK (linked_private_session_id IS NULL OR linked_organization_session_id IS NULL)
);
CREATE INDEX IF NOT EXISTS adaptive_session_steps_cycle_step_idx
  ON public.adaptive_session_steps (cycle_id, step_number);
CREATE INDEX IF NOT EXISTS adaptive_session_steps_preparation_idx
  ON public.adaptive_session_steps (linked_preparation_id)
  WHERE linked_preparation_id IS NOT NULL;

ALTER TABLE public.annual_work_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.adaptive_session_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.adaptive_session_steps ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS annual_work_plans_private_owner_policy ON public.annual_work_plans;
CREATE POLICY annual_work_plans_private_owner_policy ON public.annual_work_plans
  FOR ALL TO authenticated
  USING (scope = 'private' AND organization_id IS NULL AND public.is_child_owner(child_id))
  WITH CHECK (scope = 'private' AND organization_id IS NULL
    AND therapist_id = auth.uid() AND public.is_child_owner(child_id));
DROP POLICY IF EXISTS adaptive_session_cycles_private_owner_policy ON public.adaptive_session_cycles;
CREATE POLICY adaptive_session_cycles_private_owner_policy ON public.adaptive_session_cycles
  FOR ALL TO authenticated
  USING (scope = 'private' AND organization_id IS NULL AND public.is_child_owner(child_id))
  WITH CHECK (scope = 'private' AND organization_id IS NULL
    AND therapist_id = auth.uid() AND public.is_child_owner(child_id));
DROP POLICY IF EXISTS adaptive_session_steps_private_owner_policy ON public.adaptive_session_steps;
CREATE POLICY adaptive_session_steps_private_owner_policy ON public.adaptive_session_steps
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.adaptive_session_cycles cycle
    WHERE cycle.id = adaptive_session_steps.cycle_id
      AND cycle.scope = 'private' AND public.is_child_owner(cycle.child_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.adaptive_session_cycles cycle
    WHERE cycle.id = adaptive_session_steps.cycle_id
      AND cycle.scope = 'private' AND cycle.therapist_id = auth.uid()
      AND public.is_child_owner(cycle.child_id)));
REVOKE ALL ON TABLE public.annual_work_plans,
  public.adaptive_session_cycles, public.adaptive_session_steps FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.annual_work_plans,
  public.adaptive_session_cycles, public.adaptive_session_steps TO authenticated;
GRANT ALL ON TABLE public.annual_work_plans,
  public.adaptive_session_cycles, public.adaptive_session_steps TO service_role;
`;

export const SQL_SETUP_SCRIPT =
  SQL_SETUP_BASE + REPORT_SHARE_RPC_SETUP + CALENDAR_TREATMENT_OCCURRENCE_SETUP +
  CALENDAR_EVENT_SESSION_LINK_SETUP + CALENDAR_ORGANIZATION_EVENT_GUARD +
  ADAPTIVE_SESSION_LOG_SETUP;