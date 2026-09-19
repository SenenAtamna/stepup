-- Administrator-owned, reusable therapist announcement templates.
CREATE TABLE IF NOT EXISTS public.admin_email_templates (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  admin_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  subject TEXT NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 120),
  content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 10000),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  CONSTRAINT admin_email_templates_admin_name_key UNIQUE (admin_id, name)
);

CREATE INDEX IF NOT EXISTS admin_email_templates_admin_updated_idx
  ON public.admin_email_templates (admin_id, updated_at DESC);

-- The API server performs the administrator check and is the only writer.
REVOKE ALL ON TABLE public.admin_email_templates FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_email_templates TO service_role;
ALTER TABLE public.admin_email_templates ENABLE ROW LEVEL SECURITY;