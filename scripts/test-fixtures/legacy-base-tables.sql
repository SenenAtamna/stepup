-- Test-only prerequisite tables for installations predating repository migrations.
-- Apply only after assertIsolatedTestProject; never use this as a production migration.
-- No clinical rows are copied. Unrelated legacy tables deliberately fail closed
-- for client roles; organization/ecological access is installed by migrations.
CREATE TABLE public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL, type text NOT NULL, address text, phone text,
  contact_name text, contact_email text, max_therapists integer DEFAULT 1,
  max_children integer DEFAULT 10, subscription_status text DEFAULT 'free',
  monthly_price numeric, created_at timestamptz DEFAULT now()
);
CREATE TABLE public.audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid REFERENCES auth.users(id), action text NOT NULL,
  target_type text, target_id uuid, details jsonb, created_at timestamptz DEFAULT now()
);
CREATE TABLE public.billing_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  therapist_id uuid REFERENCES auth.users(id), organization_id uuid REFERENCES public.organizations(id),
  action_type text NOT NULL, old_value text, new_value text, amount numeric,
  notes text, created_at timestamptz DEFAULT now()
);
CREATE TABLE public.price_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid REFERENCES auth.users(id), organization_name text, type text,
  therapist_count integer, child_count integer, tier text, price_per_therapist numeric,
  total_monthly numeric, total_yearly numeric, notes text, created_at timestamptz DEFAULT now()
);
CREATE TABLE public.system_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid REFERENCES auth.users(id), title text NOT NULL, content text NOT NULL,
  target_type text DEFAULT 'all', target_id uuid, is_urgent boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
);
CREATE TABLE public.message_reads (
  message_id uuid REFERENCES public.system_messages(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  read_at timestamptz DEFAULT now(), PRIMARY KEY(message_id, user_id)
);
CREATE TABLE public.intake_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id uuid NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  therapist_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL, content text NOT NULL, created_at timestamptz DEFAULT now()
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['organizations', 'audit_log', 'billing_history',
    'price_quotes', 'system_messages', 'message_reads', 'intake_chat_messages']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', t);
  END LOOP;
END $$;
-- The RLS regression explicitly covers allowed self-attributed billing inserts
-- and denied cross-user inserts. Keep every other operation default-deny.
GRANT INSERT ON public.billing_history TO authenticated;
CREATE POLICY test_billing_self_insert ON public.billing_history
  FOR INSERT TO authenticated WITH CHECK (therapist_id = auth.uid());
