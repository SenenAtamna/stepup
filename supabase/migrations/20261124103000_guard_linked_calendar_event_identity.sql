-- Keep a linked meeting associated with the same child while still allowing
-- independent edits to the meeting title, time, duration, and note.
CREATE OR REPLACE FUNCTION public.guard_linked_calendar_event_identity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_linked boolean;
  v_metadata_before jsonb;
  v_metadata_after jsonb;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.sessions WHERE calendar_event_id = OLD.id
  ) OR EXISTS (
    SELECT 1 FROM public.school_clinic_sessions WHERE calendar_event_id = OLD.id
  ) INTO v_linked;
  IF NOT v_linked THEN RETURN NEW; END IF;

  BEGIN
    v_metadata_before := substring(OLD.description FROM length('__STEPUP_CALENDAR_EVENT_V1__:') + 1)::jsonb;
    v_metadata_after := substring(NEW.description FROM length('__STEPUP_CALENDAR_EVENT_V1__:') + 1)::jsonb;
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'linked calendar event metadata is invalid'
      USING ERRCODE = '23514';
  END;

  IF left(OLD.description, length('__STEPUP_CALENDAR_EVENT_V1__:')) <> '__STEPUP_CALENDAR_EVENT_V1__:'
     OR left(NEW.description, length('__STEPUP_CALENDAR_EVENT_V1__:')) <> '__STEPUP_CALENDAR_EVENT_V1__:'
     OR v_metadata_before->>'eventMode' IS DISTINCT FROM v_metadata_after->>'eventMode'
     OR v_metadata_before->>'childType' IS DISTINCT FROM v_metadata_after->>'childType'
     OR v_metadata_before->>'childId' IS DISTINCT FROM v_metadata_after->>'childId'
     OR v_metadata_before->>'organizationId' IS DISTINCT FROM v_metadata_after->>'organizationId' THEN
    RAISE EXCEPTION 'cannot change the child association of a linked calendar event'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS linked_calendar_event_identity_guard ON public.calendar_events;
CREATE TRIGGER linked_calendar_event_identity_guard
  BEFORE UPDATE OF description ON public.calendar_events
  FOR EACH ROW EXECUTE FUNCTION public.guard_linked_calendar_event_identity();

REVOKE ALL ON FUNCTION public.guard_linked_calendar_event_identity() FROM PUBLIC, anon, authenticated, service_role;
