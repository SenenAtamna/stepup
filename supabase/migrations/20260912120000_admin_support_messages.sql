-- Therapist-to-admin support inbox.
-- The API server owns all reads and writes so therapist messages are not
-- exposed through a broad client-side table policy.

CREATE TABLE IF NOT EXISTS public.admin_support_messages (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  therapist_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  subject TEXT NOT NULL,
  content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'resolved')),
  admin_notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  read_at TIMESTAMP WITH TIME ZONE,
  resolved_at TIMESTAMP WITH TIME ZONE,
  resolved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

GRANT SELECT, INSERT, UPDATE ON TABLE public.admin_support_messages TO service_role;

ALTER TABLE public.admin_support_messages ENABLE ROW LEVEL SECURITY;

-- Replies are separate immutable history entries so the original therapist
-- request is never overwritten.
CREATE TABLE IF NOT EXISTS public.admin_support_message_replies (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  message_id UUID NOT NULL REFERENCES public.admin_support_messages(id) ON DELETE CASCADE,
  admin_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS admin_support_message_replies_message_id_created_at_idx
  ON public.admin_support_message_replies (message_id, created_at);

GRANT SELECT, INSERT ON TABLE public.admin_support_message_replies TO service_role;

ALTER TABLE public.admin_support_message_replies ENABLE ROW LEVEL SECURITY;