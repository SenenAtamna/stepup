-- Email campaign drafts are private to their administrator and are accessed
-- through the admin-only API using the service role.
CREATE TABLE IF NOT EXISTS public.admin_email_campaign_drafts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject TEXT NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 120),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 10000),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'sent', 'archived')),
  created_via TEXT NOT NULL DEFAULT 'admin_ui'
    CHECK (created_via IN ('admin_ui', 'cli')),
  campaign_id UUID REFERENCES public.admin_email_campaigns(campaign_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ,
  CONSTRAINT admin_email_campaign_drafts_sent_at_check
    CHECK ((status = 'sent') = (sent_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS admin_email_campaign_drafts_admin_status_updated_idx
  ON public.admin_email_campaign_drafts (admin_id, status, updated_at DESC);

ALTER TABLE public.admin_email_campaign_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_email_campaign_drafts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_email_campaign_drafts TO service_role;

NOTIFY pgrst, 'reload schema';
