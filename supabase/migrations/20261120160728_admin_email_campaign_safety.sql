-- Server-only campaign state prevents repeat and concurrent sends from
-- delivering duplicate marketing emails. Recipient identifiers are hashed.
CREATE TABLE IF NOT EXISTS public.admin_email_campaigns (
  campaign_id UUID PRIMARY KEY,
  admin_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  payload_hash TEXT NOT NULL CHECK (payload_hash ~ '^[a-f0-9]{64}$'),
  status TEXT NOT NULL DEFAULT 'processing'
    CHECK (status IN ('processing', 'partial', 'completed', 'failed')),
  recipient_count INTEGER NOT NULL CHECK (recipient_count BETWEEN 1 AND 100),
  sent_count INTEGER NOT NULL DEFAULT 0 CHECK (sent_count >= 0),
  skipped_count INTEGER NOT NULL DEFAULT 0 CHECK (skipped_count >= 0),
  failed_count INTEGER NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS admin_email_campaigns_admin_created_idx
  ON public.admin_email_campaigns (admin_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.admin_email_campaign_recipients (
  campaign_id UUID NOT NULL REFERENCES public.admin_email_campaigns(campaign_id) ON DELETE CASCADE,
  recipient_key TEXT NOT NULL CHECK (recipient_key ~ '^[a-f0-9]{64}$'),
  status TEXT NOT NULL DEFAULT 'sending'
    CHECK (status IN ('sending', 'sent', 'skipped', 'failed')),
  attempt_count INTEGER NOT NULL DEFAULT 1 CHECK (attempt_count > 0),
  failure_code TEXT CHECK (failure_code IS NULL OR char_length(failure_code) <= 80),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (campaign_id, recipient_key)
);

ALTER TABLE public.admin_email_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_email_campaign_recipients ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_email_campaigns FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.admin_email_campaign_recipients FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_email_campaigns TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_email_campaign_recipients TO service_role;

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

CREATE OR REPLACE FUNCTION public.claim_admin_email_campaign_recipient(
  p_campaign_id UUID,
  p_recipient_key TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_recipient public.admin_email_campaign_recipients%ROWTYPE;
  v_inserted INTEGER;
BEGIN
  IF p_campaign_id IS NULL
     OR p_recipient_key IS NULL
     OR p_recipient_key !~ '^[a-f0-9]{64}$' THEN
    RETURN 'invalid';
  END IF;

  INSERT INTO public.admin_email_campaign_recipients (
    campaign_id, recipient_key, status
  ) VALUES (
    p_campaign_id, p_recipient_key, 'sending'
  ) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted = 1 THEN
    RETURN 'claimed';
  END IF;

  SELECT * INTO v_recipient
  FROM public.admin_email_campaign_recipients
  WHERE campaign_id = p_campaign_id AND recipient_key = p_recipient_key
  FOR UPDATE;

  IF v_recipient.status = 'sent' THEN
    RETURN 'sent';
  END IF;
  IF v_recipient.status = 'skipped' THEN
    RETURN 'skipped';
  END IF;
  IF v_recipient.status = 'sending'
     AND v_recipient.updated_at > NOW() - INTERVAL '5 minutes' THEN
    RETURN 'in_progress';
  END IF;

  UPDATE public.admin_email_campaign_recipients
  SET status = 'sending',
      attempt_count = attempt_count + 1,
      failure_code = NULL,
      updated_at = NOW()
  WHERE campaign_id = p_campaign_id AND recipient_key = p_recipient_key;
  RETURN 'claimed';
END;
$$;

CREATE OR REPLACE FUNCTION public.finish_admin_email_campaign_recipient(
  p_campaign_id UUID,
  p_recipient_key TEXT,
  p_status TEXT,
  p_failure_code TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_campaign_id IS NULL
     OR p_status IS NULL
     OR p_status NOT IN ('sent', 'skipped', 'failed')
     OR p_recipient_key !~ '^[a-f0-9]{64}$'
     OR (p_failure_code IS NOT NULL AND char_length(p_failure_code) > 80) THEN
    RETURN FALSE;
  END IF;

  UPDATE public.admin_email_campaign_recipients
  SET status = p_status,
      failure_code = CASE WHEN p_status = 'failed' THEN p_failure_code ELSE NULL END,
      updated_at = NOW()
  WHERE campaign_id = p_campaign_id
    AND recipient_key = p_recipient_key
    AND status = 'sending';
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.finish_admin_email_campaign(
  p_campaign_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_expected INTEGER;
  v_total INTEGER;
  v_sent INTEGER;
  v_skipped INTEGER;
  v_failed INTEGER;
  v_sending INTEGER;
  v_status TEXT;
BEGIN
  SELECT recipient_count INTO v_expected
  FROM public.admin_email_campaigns
  WHERE campaign_id = p_campaign_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'missing');
  END IF;

  SELECT COUNT(*),
         COUNT(*) FILTER (WHERE status = 'sent'),
         COUNT(*) FILTER (WHERE status = 'skipped'),
         COUNT(*) FILTER (WHERE status = 'failed'),
         COUNT(*) FILTER (WHERE status = 'sending')
  INTO v_total, v_sent, v_skipped, v_failed, v_sending
  FROM public.admin_email_campaign_recipients
  WHERE campaign_id = p_campaign_id;

  v_status := CASE
    WHEN v_total < v_expected OR v_sending > 0 THEN 'processing'
    WHEN v_failed > 0 THEN 'partial'
    ELSE 'completed'
  END;

  UPDATE public.admin_email_campaigns
  SET status = v_status,
      sent_count = v_sent,
      skipped_count = v_skipped,
      failed_count = v_failed,
      updated_at = NOW()
  WHERE campaign_id = p_campaign_id;

  RETURN jsonb_build_object(
    'status', v_status,
    'sent', v_sent,
    'skipped', v_skipped,
    'failed', v_failed
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_admin_email_campaign(UUID, UUID, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_admin_email_campaign_recipient(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finish_admin_email_campaign_recipient(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finish_admin_email_campaign(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_admin_email_campaign(UUID, UUID, TEXT, INTEGER, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_admin_email_campaign_recipient(UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_admin_email_campaign_recipient(UUID, TEXT, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_admin_email_campaign(UUID) TO service_role;

NOTIFY pgrst, 'reload schema';
