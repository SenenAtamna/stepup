-- Serialize claims by campaign ID before checking ownership so simultaneous
-- claims from different administrators resolve to a conflict, not a unique-key
-- insertion error.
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

REVOKE ALL ON FUNCTION public.claim_admin_email_campaign(UUID, UUID, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_admin_email_campaign(UUID, UUID, TEXT, INTEGER, INTEGER) TO service_role;

NOTIFY pgrst, 'reload schema';
