-- Secure, durable outbox for emailed report documents.
CREATE TABLE IF NOT EXISTS public.document_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES public.ai_reports(id) ON DELETE CASCADE,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_email TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','sent','failed','expired','revoked')),
  token_hash TEXT NOT NULL,
  token_version INTEGER NOT NULL DEFAULT 1,
  token_expires_at TIMESTAMPTZ NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  provider_message_id TEXT,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at TIMESTAMPTZ,
  redeemed_at TIMESTAMPTZ,
  UNIQUE (report_id, therapist_id)
);
CREATE INDEX IF NOT EXISTS document_deliveries_due_idx ON public.document_deliveries(status, next_attempt_at);
CREATE INDEX IF NOT EXISTS document_deliveries_therapist_child_idx ON public.document_deliveries(therapist_id, child_id, created_at DESC);
REVOKE ALL ON public.document_deliveries FROM authenticated;
GRANT SELECT (id, report_id, child_id, therapist_id, status, token_expires_at, attempts, sent_at, created_at)
  ON public.document_deliveries TO authenticated;
GRANT ALL ON public.document_deliveries TO service_role;
ALTER TABLE public.document_deliveries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "document_deliveries_select_own" ON public.document_deliveries;
CREATE POLICY "document_deliveries_select_own" ON public.document_deliveries
  FOR SELECT TO authenticated USING (therapist_id = auth.uid());