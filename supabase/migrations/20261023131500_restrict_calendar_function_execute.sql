-- Trigger functions are invoked by PostgreSQL triggers, not through the
-- PostgREST RPC surface. Remove inherited/default direct execution grants.
REVOKE ALL ON FUNCTION public.guard_calendar_treatment_occurrence()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.guard_session_calendar_occurrence()
  FROM PUBLIC, anon, authenticated, service_role;

-- These RPCs are intentionally available to signed-in therapists only.
REVOKE ALL ON FUNCTION public.set_calendar_treatment_attendance(UUID, TEXT)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.link_calendar_treatment_session(UUID, UUID)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.unlink_calendar_treatment_session(UUID)
  FROM PUBLIC, anon, service_role;

GRANT EXECUTE ON FUNCTION public.set_calendar_treatment_attendance(UUID, TEXT)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.link_calendar_treatment_session(UUID, UUID)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.unlink_calendar_treatment_session(UUID)
  TO authenticated;
