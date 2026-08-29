-- Preserve audit, billing, quote, and system-message history when a user is
-- removed from Supabase Auth. User-owned clinical data still follows its
-- existing ownership cleanup rules.

ALTER TABLE public.audit_log
  ALTER COLUMN admin_id DROP NOT NULL;
ALTER TABLE public.audit_log
  DROP CONSTRAINT IF EXISTS audit_log_admin_id_fkey;
ALTER TABLE public.audit_log
  ADD CONSTRAINT audit_log_admin_id_fkey
  FOREIGN KEY (admin_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.billing_history
  DROP CONSTRAINT IF EXISTS billing_history_therapist_id_fkey;
ALTER TABLE public.billing_history
  ADD CONSTRAINT billing_history_therapist_id_fkey
  FOREIGN KEY (therapist_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.price_quotes
  DROP CONSTRAINT IF EXISTS price_quotes_admin_id_fkey;
ALTER TABLE public.price_quotes
  ADD CONSTRAINT price_quotes_admin_id_fkey
  FOREIGN KEY (admin_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.system_messages
  ALTER COLUMN admin_id DROP NOT NULL;
ALTER TABLE public.system_messages
  DROP CONSTRAINT IF EXISTS system_messages_admin_id_fkey;
ALTER TABLE public.system_messages
  ADD CONSTRAINT system_messages_admin_id_fkey
  FOREIGN KEY (admin_id) REFERENCES auth.users(id) ON DELETE SET NULL;