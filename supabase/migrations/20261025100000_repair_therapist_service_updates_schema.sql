-- Repair existing deployments that received later migrations without the
-- service-update contact-preference migrations.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS service_updates_consent BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS service_updates_consent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS service_updates_consent_withdrawn_at TIMESTAMPTZ;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_service_updates_consent_timestamp_check;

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

DROP TRIGGER IF EXISTS profiles_record_service_updates_consent_events
  ON public.profiles;

CREATE TRIGGER profiles_record_service_updates_consent_events
  BEFORE INSERT OR UPDATE OF service_updates_consent,
    service_updates_consent_at,
    service_updates_consent_withdrawn_at
  ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.record_service_updates_consent_events();

NOTIFY pgrst, 'reload schema';
