-- Daily therapist summaries are service email, independent from marketing and
-- WhatsApp/SMS consent. The API server is the only reader/writer.
CREATE TABLE IF NOT EXISTS public.daily_briefing_preferences (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.daily_briefing_unsubscribe_tokens (
  token_hash TEXT PRIMARY KEY CHECK (char_length(token_hash) = 64),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.daily_briefing_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  local_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'sending', 'sent', 'failed')),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  -- Only safe aggregate values are stored here to keep retries byte-stable.
  snapshot JSONB,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ,
  UNIQUE (user_id, local_date)
);

CREATE INDEX IF NOT EXISTS daily_briefing_deliveries_pending_idx
  ON public.daily_briefing_deliveries (next_attempt_at)
  WHERE status IN ('queued', 'sending');

ALTER TABLE public.daily_briefing_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_briefing_unsubscribe_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_briefing_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.daily_briefing_preferences FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.daily_briefing_unsubscribe_tokens FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.daily_briefing_deliveries FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.daily_briefing_preferences TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.daily_briefing_unsubscribe_tokens TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.daily_briefing_deliveries TO service_role;

NOTIFY pgrst, 'reload schema';
