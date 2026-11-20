-- Return only grouped failure categories and counts, never recipient-level rows.
CREATE OR REPLACE FUNCTION public.get_admin_email_campaign_failure_counts(
  p_campaign_ids UUID[]
)
RETURNS TABLE(campaign_id UUID, failure_code TEXT, failure_count BIGINT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    recipient.campaign_id,
    CASE
      WHEN recipient.failure_code IN (
        'daily_quota_exceeded',
        'monthly_quota_exceeded',
        'rate_limited',
        'sender_domain_unverified',
        'sender_or_permission',
        'request_rejected',
        'provider_unavailable',
        'provider_rejected',
        'network_error',
        'delivery_error',
        'campaign_result_persist_failed'
      ) THEN recipient.failure_code
      ELSE 'other'
    END AS failure_code,
    COUNT(*) AS failure_count
  FROM public.admin_email_campaign_recipients AS recipient
  WHERE recipient.campaign_id = ANY(COALESCE(p_campaign_ids, ARRAY[]::UUID[]))
    AND recipient.status = 'failed'
  GROUP BY recipient.campaign_id, 2;
$$;

REVOKE ALL ON FUNCTION public.get_admin_email_campaign_failure_counts(UUID[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_email_campaign_failure_counts(UUID[])
  TO service_role;

NOTIFY pgrst, 'reload schema';
