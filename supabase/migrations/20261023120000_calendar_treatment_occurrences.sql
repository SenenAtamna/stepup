-- Durable dated state for recurring therapist-calendar treatments.
-- Existing schedule slots receive an identity once; later edits preserve it.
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

CREATE TABLE IF NOT EXISTS public.calendar_treatment_occurrences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  therapist_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  child_id uuid NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  schedule_slot_id uuid NOT NULL,
  occurrence_date date NOT NULL,
  start_time text NOT NULL,
  end_time text,
  attendance_status text NOT NULL DEFAULT 'scheduled'
    CHECK (attendance_status IN ('scheduled', 'held', 'cancelled', 'no_show')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (therapist_id, child_id, schedule_slot_id, occurrence_date),
  UNIQUE (id, therapist_id, child_id)
);

CREATE INDEX IF NOT EXISTS calendar_treatment_occurrences_date_idx
  ON public.calendar_treatment_occurrences (therapist_id, occurrence_date);

ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS calendar_occurrence_id uuid;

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

GRANT SELECT, INSERT, UPDATE ON public.calendar_treatment_occurrences TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.calendar_treatment_occurrences TO service_role;
ALTER TABLE public.calendar_treatment_occurrences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS calendar_treatment_occurrences_select ON public.calendar_treatment_occurrences;
DROP POLICY IF EXISTS calendar_treatment_occurrences_insert ON public.calendar_treatment_occurrences;
DROP POLICY IF EXISTS calendar_treatment_occurrences_update ON public.calendar_treatment_occurrences;
CREATE POLICY calendar_treatment_occurrences_select
  ON public.calendar_treatment_occurrences FOR SELECT TO authenticated
  USING (therapist_id = auth.uid() AND public.is_child_owner(child_id));
CREATE POLICY calendar_treatment_occurrences_insert
  ON public.calendar_treatment_occurrences FOR INSERT TO authenticated
  WITH CHECK (therapist_id = auth.uid() AND public.is_child_owner(child_id));
CREATE POLICY calendar_treatment_occurrences_update
  ON public.calendar_treatment_occurrences FOR UPDATE TO authenticated
  USING (therapist_id = auth.uid() AND public.is_child_owner(child_id))
  WITH CHECK (therapist_id = auth.uid() AND public.is_child_owner(child_id));

CREATE OR REPLACE FUNCTION public.guard_calendar_treatment_occurrence()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner uuid;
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
  FROM public.children
  WHERE id = NEW.child_id;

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
  IF NEW.calendar_occurrence_id IS NULL THEN
    RETURN NEW;
  END IF;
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
    WHERE id = NEW.child_id
      AND therapist_id = v_occurrence.therapist_id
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
  p_occurrence_id uuid,
  p_attendance_status text
)
RETURNS boolean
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
  WHERE id = p_occurrence_id
    AND therapist_id = auth.uid()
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
  p_occurrence_id uuid,
  p_session_id uuid
)
RETURNS boolean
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

  SELECT * INTO v_session
  FROM public.sessions
  WHERE id = p_session_id
  FOR UPDATE;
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

  UPDATE public.sessions
  SET calendar_occurrence_id = p_occurrence_id
  WHERE id = p_session_id
    AND (calendar_occurrence_id IS NULL OR calendar_occurrence_id = p_occurrence_id);
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.unlink_calendar_treatment_session(p_occurrence_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_unlinked uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.calendar_treatment_occurrences o
    WHERE o.id = p_occurrence_id
      AND o.therapist_id = auth.uid()
      AND public.is_child_owner(o.child_id)
  ) THEN
    RAISE EXCEPTION 'calendar occurrence not found or access denied'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.sessions
  SET calendar_occurrence_id = NULL
  WHERE calendar_occurrence_id = p_occurrence_id
    AND is_locked = false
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

REVOKE ALL ON FUNCTION public.set_calendar_treatment_attendance(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.link_calendar_treatment_session(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.unlink_calendar_treatment_session(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_calendar_treatment_attendance(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.link_calendar_treatment_session(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.unlink_calendar_treatment_session(uuid) TO authenticated;
