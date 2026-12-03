-- Server-only per-user AI token-cap overrides. Default caps remain in the API
-- environment; no browser role may read or modify individual overrides.
CREATE TABLE IF NOT EXISTS public.ai_usage_cap_overrides (
  therapist_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  daily_token_cap INTEGER CHECK (
    daily_token_cap IS NULL OR daily_token_cap BETWEEN 0 AND 100000000
  ),
  monthly_token_cap INTEGER CHECK (
    monthly_token_cap IS NULL OR monthly_token_cap BETWEEN 0 AND 100000000
  ),
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ai_usage_cap_overrides_has_limit
    CHECK (daily_token_cap IS NOT NULL OR monthly_token_cap IS NOT NULL)
);

ALTER TABLE public.ai_usage_cap_overrides ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ai_usage_cap_overrides FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.ai_usage_cap_overrides TO service_role;
