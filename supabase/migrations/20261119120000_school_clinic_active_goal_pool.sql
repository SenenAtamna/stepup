ALTER TABLE public.school_clinic_goals
  ADD COLUMN IF NOT EXISTS source_track TEXT,
  ADD COLUMN IF NOT EXISTS source_key TEXT,
  ADD COLUMN IF NOT EXISTS source_plan_id UUID,
  ADD COLUMN IF NOT EXISTS source_goal_id TEXT,
  ADD COLUMN IF NOT EXISTS source_objective_id TEXT,
  ADD COLUMN IF NOT EXISTS source_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'school_clinic_goals_source_track_check'
      AND conrelid = 'public.school_clinic_goals'::regclass
  ) THEN
    ALTER TABLE public.school_clinic_goals
      ADD CONSTRAINT school_clinic_goals_source_track_check
      CHECK (
        source_track IS NULL
        OR source_track IN ('tachi', 'ecological_tala', 'therapist_standalone')
      );
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS school_clinic_goals_source_key_unique
  ON public.school_clinic_goals (source_key);

CREATE INDEX IF NOT EXISTS school_clinic_goals_active_by_child
  ON public.school_clinic_goals (organization_id, child_id, is_active);

CREATE OR REPLACE FUNCTION public.sync_school_clinic_active_goal_pool(
  p_organization_id UUID,
  p_child_id UUID,
  p_actor_id UUID,
  p_rows JSONB
)
RETURNS SETOF public.school_clinic_goals
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 500 THEN
    RAISE EXCEPTION 'invalid_active_goal_pool_rows' USING ERRCODE = '22023';
  END IF;

  PERFORM 1
  FROM public.school_clinic_children AS child
  WHERE child.id = p_child_id
    AND child.organization_id = p_organization_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'active_goal_pool_child_not_found' USING ERRCODE = '42501';
  END IF;

  UPDATE public.school_clinic_goals AS existing
  SET is_active = false, updated_at = now()
  WHERE existing.organization_id = p_organization_id
    AND existing.child_id = p_child_id
    AND existing.source_track IN ('tachi', 'ecological_tala', 'therapist_standalone')
    AND existing.source_key IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM jsonb_to_recordset(p_rows) AS incoming(source_key TEXT)
      WHERE incoming.source_key = existing.source_key
    );

  RETURN QUERY
  INSERT INTO public.school_clinic_goals (
    organization_id,
    child_id,
    title,
    progress,
    category,
    owner_therapist_id,
    shared,
    created_by,
    source_track,
    source_key,
    source_plan_id,
    source_goal_id,
    source_objective_id,
    source_metadata,
    is_active
  )
  SELECT
    p_organization_id,
    p_child_id,
    incoming.title,
    0,
    incoming.category,
    incoming.owner_therapist_id,
    true,
    p_actor_id,
    incoming.source_track,
    incoming.source_key,
    incoming.source_plan_id,
    incoming.source_goal_id,
    incoming.source_objective_id,
    COALESCE(incoming.source_metadata, '{}'::jsonb),
    true
  FROM jsonb_to_recordset(p_rows) AS incoming(
    title TEXT,
    category TEXT,
    owner_therapist_id UUID,
    source_track TEXT,
    source_key TEXT,
    source_plan_id UUID,
    source_goal_id TEXT,
    source_objective_id TEXT,
    source_metadata JSONB
  )
  ON CONFLICT (source_key) DO UPDATE
  SET title = EXCLUDED.title,
      category = EXCLUDED.category,
      owner_therapist_id = EXCLUDED.owner_therapist_id,
      source_track = EXCLUDED.source_track,
      source_plan_id = EXCLUDED.source_plan_id,
      source_goal_id = EXCLUDED.source_goal_id,
      source_objective_id = EXCLUDED.source_objective_id,
      source_metadata = EXCLUDED.source_metadata,
      shared = true,
      is_active = true,
      updated_at = now()
  RETURNING *;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_school_clinic_active_goal_pool(UUID, UUID, UUID, JSONB)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_school_clinic_active_goal_pool(UUID, UUID, UUID, JSONB)
  TO service_role;
