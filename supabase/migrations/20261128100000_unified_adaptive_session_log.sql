-- Unified rolling adaptive plans. Private records are directly readable only
-- by the private child owner; organization records are API-only and must pass
-- the active organization/child-assignment checks in the API server.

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
  CHECK (
    (scope = 'private' AND organization_id IS NULL)
    OR (scope = 'organization' AND organization_id IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS annual_work_plans_active_private_child_unique
  ON public.annual_work_plans (child_id, profession)
  WHERE scope = 'private' AND is_active;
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
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (
    (scope = 'private' AND organization_id IS NULL)
    OR (scope = 'organization' AND organization_id IS NOT NULL)
  )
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
  CHECK (
    linked_private_session_id IS NULL
    OR linked_organization_session_id IS NULL
  )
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
  WITH CHECK (
    scope = 'private' AND organization_id IS NULL
    AND therapist_id = auth.uid()
    AND public.is_child_owner(child_id)
  );

DROP POLICY IF EXISTS adaptive_session_cycles_private_owner_policy ON public.adaptive_session_cycles;
CREATE POLICY adaptive_session_cycles_private_owner_policy ON public.adaptive_session_cycles
  FOR ALL TO authenticated
  USING (scope = 'private' AND organization_id IS NULL AND public.is_child_owner(child_id))
  WITH CHECK (
    scope = 'private' AND organization_id IS NULL
    AND therapist_id = auth.uid()
    AND public.is_child_owner(child_id)
  );

DROP POLICY IF EXISTS adaptive_session_steps_private_owner_policy ON public.adaptive_session_steps;
CREATE POLICY adaptive_session_steps_private_owner_policy ON public.adaptive_session_steps
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.adaptive_session_cycles cycle
    WHERE cycle.id = adaptive_session_steps.cycle_id
      AND cycle.scope = 'private'
      AND public.is_child_owner(cycle.child_id)
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.adaptive_session_cycles cycle
    WHERE cycle.id = adaptive_session_steps.cycle_id
      AND cycle.scope = 'private'
      AND cycle.therapist_id = auth.uid()
      AND public.is_child_owner(cycle.child_id)
  ));

REVOKE ALL ON TABLE public.annual_work_plans,
  public.adaptive_session_cycles,
  public.adaptive_session_steps
  FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.annual_work_plans,
  public.adaptive_session_cycles,
  public.adaptive_session_steps TO authenticated;
GRANT ALL ON TABLE public.annual_work_plans,
  public.adaptive_session_cycles,
  public.adaptive_session_steps TO service_role;
