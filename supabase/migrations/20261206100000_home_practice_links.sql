-- Short-lived, revocable parent links for home-practice exercises.
-- Parent access is server-mediated only; anon receives no table privileges.

CREATE TABLE IF NOT EXISTS public.home_practice_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  therapist_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  session_id UUID REFERENCES public.sessions(id) ON DELETE SET NULL,
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  token_version INTEGER NOT NULL DEFAULT 1 CHECK (token_version > 0),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT home_practice_assignment_expiration_positive
    CHECK (expires_at > created_at)
);

CREATE TABLE IF NOT EXISTS public.home_practice_exercises (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES public.home_practice_assignments(id) ON DELETE CASCADE,
  position SMALLINT NOT NULL CHECK (position BETWEEN 0 AND 2),
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 80),
  instructions TEXT NOT NULL CHECK (char_length(btrim(instructions)) BETWEEN 1 AND 300),
  is_completed BOOLEAN NOT NULL DEFAULT false,
  completed_at TIMESTAMPTZ,
  parent_emoji TEXT CHECK (
    parent_emoji IS NULL OR parent_emoji IN ('🙂', '💪', '❤️', '👏', '🌟', '😃', '😕')
  ),
  parent_note TEXT CHECK (parent_note IS NULL OR char_length(parent_note) <= 200),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT home_practice_exercise_position_unique UNIQUE (assignment_id, position),
  CONSTRAINT home_practice_completion_timestamp_consistent
    CHECK (is_completed = (completed_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS home_practice_assignments_therapist_child_idx
  ON public.home_practice_assignments (therapist_id, child_id, created_at DESC);
CREATE INDEX IF NOT EXISTS home_practice_assignments_active_expiry_idx
  ON public.home_practice_assignments (expires_at)
  WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS home_practice_exercises_completed_at_idx
  ON public.home_practice_exercises (completed_at)
  WHERE is_completed;

ALTER TABLE public.home_practice_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.home_practice_exercises ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.home_practice_assignments FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.home_practice_exercises FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.home_practice_assignments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.home_practice_exercises TO authenticated;
GRANT ALL ON TABLE public.home_practice_assignments TO service_role;
GRANT ALL ON TABLE public.home_practice_exercises TO service_role;

CREATE POLICY home_practice_assignments_owner_all
  ON public.home_practice_assignments
  FOR ALL
  TO authenticated
  USING (
    therapist_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.children AS child
      WHERE child.id = home_practice_assignments.child_id
        AND child.therapist_id = auth.uid()
    )
  )
  WITH CHECK (
    therapist_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.children AS child
      WHERE child.id = home_practice_assignments.child_id
        AND child.therapist_id = auth.uid()
    )
  );

CREATE POLICY home_practice_exercises_owner_all
  ON public.home_practice_exercises
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.home_practice_assignments AS assignment
      JOIN public.children AS child ON child.id = assignment.child_id
      WHERE assignment.id = home_practice_exercises.assignment_id
        AND assignment.therapist_id = auth.uid()
        AND child.therapist_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.home_practice_assignments AS assignment
      JOIN public.children AS child ON child.id = assignment.child_id
      WHERE assignment.id = home_practice_exercises.assignment_id
        AND assignment.therapist_id = auth.uid()
        AND child.therapist_id = auth.uid()
    )
  );

NOTIFY pgrst, 'reload schema';
