-- Keep one-off calendar meetings explicitly linked to saved session notes.
-- Deleting either side leaves the other record intact.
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
      FOREIGN KEY (calendar_event_id)
      REFERENCES public.calendar_events(id)
      ON DELETE SET NULL;
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS sessions_calendar_event_unique
  ON public.sessions (calendar_event_id)
  WHERE calendar_event_id IS NOT NULL;

ALTER TABLE public.school_clinic_sessions
  ADD COLUMN IF NOT EXISTS calendar_event_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'school_clinic_sessions_calendar_event_id_fkey'
      AND conrelid = 'public.school_clinic_sessions'::regclass
  ) THEN
    ALTER TABLE public.school_clinic_sessions
      ADD CONSTRAINT school_clinic_sessions_calendar_event_id_fkey
      FOREIGN KEY (calendar_event_id)
      REFERENCES public.calendar_events(id)
      ON DELETE SET NULL;
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS school_clinic_sessions_calendar_event_unique
  ON public.school_clinic_sessions (calendar_event_id)
  WHERE calendar_event_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.guard_session_calendar_event_link()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_child_owner uuid;
  v_event_owner uuid;
  v_description text;
  v_metadata jsonb;
BEGIN
  IF NEW.calendar_event_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT therapist_id INTO v_child_owner
  FROM public.children
  WHERE id = NEW.child_id;

  SELECT therapist_id, description INTO v_event_owner, v_description
  FROM public.calendar_events
  WHERE id = NEW.calendar_event_id;

  IF v_child_owner IS NULL OR v_event_owner IS NULL
     OR v_event_owner <> v_child_owner
     OR (NEW.therapist_id IS NOT NULL AND NEW.therapist_id <> v_event_owner)
     OR left(v_description, length('__STEPUP_CALENDAR_EVENT_V1__:')) <> '__STEPUP_CALENDAR_EVENT_V1__:' THEN
    RAISE EXCEPTION 'calendar event does not belong to this private child'
      USING ERRCODE = '42501';
  END IF;

  BEGIN
    v_metadata := substring(v_description FROM length('__STEPUP_CALENDAR_EVENT_V1__:') + 1)::jsonb;
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'calendar event metadata is invalid'
      USING ERRCODE = '23514';
  END;

  IF v_metadata->>'eventMode' <> 'meeting'
     OR v_metadata->>'childType' <> 'private'
     OR v_metadata->>'childId' <> NEW.child_id::text THEN
    RAISE EXCEPTION 'calendar event is not a meeting for this private child'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS session_calendar_event_link_guard ON public.sessions;
CREATE TRIGGER session_calendar_event_link_guard
  BEFORE INSERT OR UPDATE OF calendar_event_id, child_id, therapist_id
  ON public.sessions
  FOR EACH ROW EXECUTE FUNCTION public.guard_session_calendar_event_link();

CREATE OR REPLACE FUNCTION public.guard_school_clinic_session_calendar_event_link()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event_owner uuid;
  v_description text;
  v_metadata jsonb;
BEGIN
  IF NEW.calendar_event_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT therapist_id, description INTO v_event_owner, v_description
  FROM public.calendar_events
  WHERE id = NEW.calendar_event_id;

  IF v_event_owner IS NULL OR v_event_owner <> NEW.therapist_id
     OR left(v_description, length('__STEPUP_CALENDAR_EVENT_V1__:')) <> '__STEPUP_CALENDAR_EVENT_V1__:' THEN
    RAISE EXCEPTION 'calendar event does not belong to this organization session therapist'
      USING ERRCODE = '42501';
  END IF;

  BEGIN
    v_metadata := substring(v_description FROM length('__STEPUP_CALENDAR_EVENT_V1__:') + 1)::jsonb;
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'calendar event metadata is invalid'
      USING ERRCODE = '23514';
  END;

  IF v_metadata->>'eventMode' <> 'meeting'
     OR v_metadata->>'childType' <> 'organization'
     OR v_metadata->>'childId' <> NEW.child_id::text
     OR v_metadata->>'organizationId' <> NEW.organization_id::text THEN
    RAISE EXCEPTION 'calendar event is not a meeting for this organization child'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS school_clinic_session_calendar_event_link_guard ON public.school_clinic_sessions;
CREATE TRIGGER school_clinic_session_calendar_event_link_guard
  BEFORE INSERT OR UPDATE OF calendar_event_id, organization_id, child_id, therapist_id
  ON public.school_clinic_sessions
  FOR EACH ROW EXECUTE FUNCTION public.guard_school_clinic_session_calendar_event_link();

REVOKE ALL ON FUNCTION public.guard_session_calendar_event_link() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.guard_school_clinic_session_calendar_event_link() FROM PUBLIC, anon, authenticated, service_role;
