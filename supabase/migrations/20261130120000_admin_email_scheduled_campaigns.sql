-- Persist scheduled marketing campaigns and recipient hashes so the worker can
-- re-check consent at delivery time without storing recipient email addresses.
ALTER TABLE public.admin_email_campaigns
  ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS content TEXT;

ALTER TABLE public.admin_email_campaigns
  DROP CONSTRAINT IF EXISTS admin_email_campaigns_status_check;
ALTER TABLE public.admin_email_campaigns
  ADD CONSTRAINT admin_email_campaigns_status_check
  CHECK (status IN ('scheduled', 'processing', 'partial', 'completed', 'failed', 'cancelled'));
ALTER TABLE public.admin_email_campaigns
  DROP CONSTRAINT IF EXISTS admin_email_campaigns_scheduled_payload_check;
ALTER TABLE public.admin_email_campaigns
  ADD CONSTRAINT admin_email_campaigns_scheduled_payload_check
  CHECK (
    status <> 'scheduled'
    OR (
      scheduled_at IS NOT NULL
      AND content IS NOT NULL
      AND char_length(content) BETWEEN 1 AND 10000
      AND subject IS NOT NULL
      AND char_length(subject) BETWEEN 1 AND 120
    )
  );

ALTER TABLE public.admin_email_campaign_recipients
  DROP CONSTRAINT IF EXISTS admin_email_campaign_recipients_status_check;
ALTER TABLE public.admin_email_campaign_recipients
  ADD CONSTRAINT admin_email_campaign_recipients_status_check
  CHECK (status IN ('scheduled', 'sending', 'sent', 'skipped', 'failed'));
ALTER TABLE public.admin_email_campaign_recipients
  DROP CONSTRAINT IF EXISTS admin_email_campaign_recipients_attempt_count_check;
ALTER TABLE public.admin_email_campaign_recipients
  ADD CONSTRAINT admin_email_campaign_recipients_attempt_count_check
  CHECK (attempt_count >= 0);

CREATE INDEX IF NOT EXISTS admin_email_campaigns_due_idx
  ON public.admin_email_campaigns (scheduled_at, updated_at)
  WHERE scheduled_at IS NOT NULL AND status IN ('scheduled', 'processing');

CREATE OR REPLACE FUNCTION public.schedule_admin_email_campaign(
  p_campaign_id UUID,
  p_admin_id UUID,
  p_payload_hash TEXT,
  p_recipient_count INTEGER,
  p_subject TEXT,
  p_content TEXT,
  p_scheduled_at TIMESTAMPTZ,
  p_recipient_keys TEXT[]
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_campaign public.admin_email_campaigns%ROWTYPE;
BEGIN
  IF p_campaign_id IS NULL
     OR p_admin_id IS NULL
     OR p_payload_hash IS NULL
     OR p_payload_hash !~ '^[a-f0-9]{64}$'
     OR p_recipient_count IS NULL
     OR p_recipient_count < 1
     OR p_recipient_count > 100
     OR p_subject IS NULL
     OR char_length(p_subject) NOT BETWEEN 1 AND 120
     OR p_content IS NULL
     OR char_length(p_content) NOT BETWEEN 1 AND 10000
     OR p_scheduled_at IS NULL
     OR p_scheduled_at < NOW() + INTERVAL '5 minutes'
     OR p_scheduled_at > NOW() + INTERVAL '30 days'
     OR p_recipient_keys IS NULL
     OR cardinality(p_recipient_keys) <> p_recipient_count
     OR EXISTS (
       SELECT 1
       FROM unnest(p_recipient_keys) AS keys(recipient_key)
       WHERE recipient_key IS NULL OR recipient_key !~ '^[a-f0-9]{64}$'
     )
     OR (
       SELECT COUNT(DISTINCT key)
       FROM unnest(p_recipient_keys) AS keys(key)
     ) <> p_recipient_count THEN
    RETURN 'invalid';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_campaign_id::TEXT, 1));
  PERFORM pg_advisory_xact_lock(hashtextextended(p_admin_id::TEXT, 0));

  SELECT * INTO v_campaign
  FROM public.admin_email_campaigns
  WHERE campaign_id = p_campaign_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_campaign.admin_id IS DISTINCT FROM p_admin_id
       OR v_campaign.payload_hash <> p_payload_hash
       OR v_campaign.recipient_count <> p_recipient_count
       OR v_campaign.subject IS DISTINCT FROM p_subject
       OR v_campaign.content IS DISTINCT FROM p_content
       OR v_campaign.scheduled_at IS DISTINCT FROM p_scheduled_at THEN
      RETURN 'conflict';
    END IF;
    IF v_campaign.status = 'scheduled' THEN
      RETURN 'scheduled';
    END IF;
    RETURN 'conflict';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.admin_email_campaigns
    WHERE admin_id = p_admin_id
      AND created_at > NOW() - INTERVAL '60 seconds'
  ) THEN
    RETURN 'rate_limited';
  END IF;

  INSERT INTO public.admin_email_campaigns (
    campaign_id,
    admin_id,
    payload_hash,
    status,
    recipient_count,
    subject,
    content,
    scheduled_at
  ) VALUES (
    p_campaign_id,
    p_admin_id,
    p_payload_hash,
    'scheduled',
    p_recipient_count,
    p_subject,
    p_content,
    p_scheduled_at
  );

  INSERT INTO public.admin_email_campaign_recipients (
    campaign_id,
    recipient_key,
    status,
    attempt_count
  )
  SELECT p_campaign_id, recipient_key, 'scheduled', 0
  FROM unnest(p_recipient_keys) AS recipient_key;

  RETURN 'scheduled';
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_admin_email_campaign(
  p_campaign_id UUID,
  p_admin_id UUID,
  p_payload_hash TEXT,
  p_recipient_count INTEGER,
  p_rate_limit_seconds INTEGER DEFAULT 60
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_campaign public.admin_email_campaigns%ROWTYPE;
BEGIN
  IF p_campaign_id IS NULL
     OR p_admin_id IS NULL
     OR p_payload_hash IS NULL
     OR p_recipient_count IS NULL
     OR p_rate_limit_seconds IS NULL
     OR p_payload_hash !~ '^[a-f0-9]{64}$'
     OR p_recipient_count < 1
     OR p_recipient_count > 100
     OR p_rate_limit_seconds < 1
     OR p_rate_limit_seconds > 3600 THEN
    RETURN 'invalid';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_campaign_id::TEXT, 1));
  PERFORM pg_advisory_xact_lock(hashtextextended(p_admin_id::TEXT, 0));

  SELECT * INTO v_campaign
  FROM public.admin_email_campaigns
  WHERE campaign_id = p_campaign_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_campaign.admin_id IS DISTINCT FROM p_admin_id
       OR v_campaign.payload_hash <> p_payload_hash
       OR v_campaign.recipient_count <> p_recipient_count THEN
      RETURN 'conflict';
    END IF;
    IF v_campaign.status = 'completed' THEN
      RETURN 'completed';
    END IF;
    IF v_campaign.status = 'scheduled' THEN
      RETURN 'scheduled';
    END IF;
    IF v_campaign.status = 'cancelled' THEN
      RETURN 'cancelled';
    END IF;
    UPDATE public.admin_email_campaigns
    SET status = 'processing', updated_at = NOW()
    WHERE campaign_id = p_campaign_id;
    RETURN 'resumed';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.admin_email_campaigns
    WHERE admin_id = p_admin_id
      AND created_at > NOW() - make_interval(secs => p_rate_limit_seconds)
  ) THEN
    RETURN 'rate_limited';
  END IF;

  INSERT INTO public.admin_email_campaigns (
    campaign_id, admin_id, payload_hash, recipient_count
  ) VALUES (
    p_campaign_id, p_admin_id, p_payload_hash, p_recipient_count
  );
  RETURN 'started';
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_due_admin_email_campaign(
  p_lease_seconds INTEGER DEFAULT 300
)
RETURNS TABLE (
  campaign_id UUID,
  admin_id UUID,
  payload_hash TEXT,
  recipient_count INTEGER,
  subject TEXT,
  content TEXT,
  scheduled_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_lease_seconds IS NULL OR p_lease_seconds < 60 OR p_lease_seconds > 3600 THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH candidate AS (
    SELECT campaigns.campaign_id
    FROM public.admin_email_campaigns AS campaigns
    WHERE campaigns.scheduled_at <= NOW()
      AND (
        campaigns.status = 'scheduled'
        OR (
          campaigns.status = 'processing'
          AND campaigns.updated_at < NOW() - make_interval(secs => p_lease_seconds)
        )
      )
    ORDER BY campaigns.scheduled_at, campaigns.created_at
    FOR UPDATE SKIP LOCKED
    LIMIT 1
  )
  UPDATE public.admin_email_campaigns AS campaigns
  SET status = 'processing',
      updated_at = NOW()
  FROM candidate
  WHERE campaigns.campaign_id = candidate.campaign_id
  RETURNING
    campaigns.campaign_id,
    campaigns.admin_id,
    campaigns.payload_hash,
    campaigns.recipient_count,
    campaigns.subject,
    campaigns.content,
    campaigns.scheduled_at;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_admin_email_campaign_schedule(
  p_campaign_id UUID,
  p_admin_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_campaign_id UUID;
BEGIN
  IF p_campaign_id IS NULL OR p_admin_id IS NULL THEN
    RETURN FALSE;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_campaign_id::TEXT, 1));
  UPDATE public.admin_email_campaigns
  SET status = 'cancelled',
      updated_at = NOW()
  WHERE campaign_id = p_campaign_id
    AND admin_id = p_admin_id
    AND status = 'scheduled'
    AND scheduled_at > NOW()
  RETURNING campaign_id INTO v_campaign_id;

  IF v_campaign_id IS NULL THEN
    RETURN FALSE;
  END IF;

  UPDATE public.admin_email_campaign_recipients
  SET status = 'skipped',
      failure_code = 'cancelled_by_admin',
      updated_at = NOW()
  WHERE campaign_id = v_campaign_id
    AND status = 'scheduled';

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.schedule_admin_email_campaign(UUID, UUID, TEXT, INTEGER, TEXT, TEXT, TIMESTAMPTZ, TEXT[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_admin_email_campaign(UUID, UUID, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_due_admin_email_campaign(INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancel_admin_email_campaign_schedule(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.schedule_admin_email_campaign(UUID, UUID, TEXT, INTEGER, TEXT, TEXT, TIMESTAMPTZ, TEXT[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_admin_email_campaign(UUID, UUID, TEXT, INTEGER, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_due_admin_email_campaign(INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.cancel_admin_email_campaign_schedule(UUID, UUID) TO service_role;

NOTIFY pgrst, 'reload schema';
