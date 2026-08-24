ALTER TABLE public.document_deliveries
  ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;