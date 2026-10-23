-- Contact details for service updates are independent from promotional email.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS service_updates_consent BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS service_updates_consent_at TIMESTAMPTZ;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_service_updates_consent_timestamp_check
  CHECK (
    (service_updates_consent = FALSE AND service_updates_consent_at IS NULL)
    OR (service_updates_consent = TRUE AND service_updates_consent_at IS NOT NULL)
  );

NOTIFY pgrst, 'reload schema';
