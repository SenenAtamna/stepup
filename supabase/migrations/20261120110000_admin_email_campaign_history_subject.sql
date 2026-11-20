-- Keep a non-recipient-identifying label for the manager campaign history.
ALTER TABLE public.admin_email_campaigns
  ADD COLUMN IF NOT EXISTS subject TEXT;

NOTIFY pgrst, 'reload schema';
