-- Marketing email is opt-in only. Existing accounts have no row and are not subscribed.
CREATE TABLE IF NOT EXISTS public.email_marketing_preferences (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  is_subscribed BOOLEAN NOT NULL DEFAULT FALSE,
  consented_at TIMESTAMPTZ,
  consent_source TEXT,
  unsubscribed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT email_marketing_preferences_consent_check
    CHECK (
      NOT is_subscribed
      OR (consented_at IS NOT NULL AND consent_source IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS email_marketing_preferences_subscribed_idx
  ON public.email_marketing_preferences (user_id)
  WHERE is_subscribed = TRUE;

CREATE TABLE IF NOT EXISTS public.email_marketing_unsubscribe_tokens (
  token_hash TEXT PRIMARY KEY CHECK (char_length(token_hash) = 64),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS email_marketing_unsubscribe_tokens_user_idx
  ON public.email_marketing_unsubscribe_tokens (user_id);

-- The API server verifies the caller and uses the service role for these records.
-- No direct client access is needed.
ALTER TABLE public.email_marketing_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_marketing_unsubscribe_tokens ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.email_marketing_preferences FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.email_marketing_unsubscribe_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.email_marketing_preferences TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.email_marketing_unsubscribe_tokens TO service_role;

NOTIFY pgrst, 'reload schema';
