-- ─────────────────────────────────────────────────────────────────────────────
-- Subscription Entitlement Gate – RESTRICTIVE RLS policies
-- Apply via the Supabase SQL Editor (dashboard.supabase.com → SQL Editor)
-- ─────────────────────────────────────────────────────────────────────────────
--
-- These RESTRICTIVE policies are ANDed with every existing PERMISSIVE policy
-- on each table. An expired or cancelled therapist therefore cannot SELECT,
-- INSERT, UPDATE, or DELETE ANY row from the protected tables — regardless of
-- the app's UI gates or the API server middleware.
--
-- Exempt users are never blocked:
--   • payment_exempt = true  (manually waived)
--   • is_admin = true        (system administrators)
--   • subscription_status IN ('active', 'trial')
--
-- How to apply
-- ────────────
-- 1. Open the Supabase dashboard for this project.
-- 2. Navigate to SQL Editor → New Query.
-- 3. Paste this entire file and click Run.
-- 4. Verify: in Table Editor → RLS → each table should show the new
--    "subscription_gate_<table>" RESTRICTIVE policy.
--
-- To roll back (re-grant full access): run the DROP POLICY block at the bottom.
-- ─────────────────────────────────────────────────────────────────────────────

-- Helper function: returns true when the calling auth.uid() is entitled to use
-- the app (active, trial, payment-exempt, or admin).  SECURITY DEFINER so it
-- can read the profiles table even when the caller does not have direct SELECT
-- permission on profiles inside a policy USING clause.
ALTER TABLE IF EXISTS public.profiles
  ADD COLUMN IF NOT EXISTS payment_exempt boolean NOT NULL DEFAULT false;
ALTER TABLE IF EXISTS public.profiles
  ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.check_subscription_allowed()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM   profiles p
    WHERE  p.id = auth.uid()
    AND    (
             p.subscription_status IN ('active', 'trial')
             AND (p.subscription_expires_at IS NULL OR p.subscription_expires_at > now())
             OR p.payment_exempt   = true
             OR p.is_admin         = true
           )
  );
$$;

-- Grant execute to authenticated users only
REVOKE EXECUTE ON FUNCTION public.check_subscription_allowed() FROM anon;
REVOKE EXECUTE ON FUNCTION public.check_subscription_allowed() FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.check_subscription_allowed() TO authenticated;

-- ─── RESTRICTIVE policies ────────────────────────────────────────────────────
-- Each policy applies AS RESTRICTIVE FOR ALL operations (SELECT + DML).
-- Naming convention: subscription_gate_<table>

DO $$
DECLARE
  protected_tables text[] := ARRAY[
    'children',
    'sessions',
    'ai_reports',
    'child_files',
    'yearly_goals',
    'therapist_templates',
    'child_collaborators',
    'calendar_events',
    'ai_insights',
    'intake_chat_messages',
    'message_reads',
    'price_quotes'
  ];
  t text;
BEGIN
  FOREACH t IN ARRAY protected_tables LOOP
    IF to_regclass(format('public.%I', t)) IS NULL THEN
      RAISE NOTICE 'Skipped subscription gate; table does not exist: %', t;
      CONTINUE;
    END IF;

    -- Drop any previous version of the gate so re-runs are idempotent
    EXECUTE format('DROP POLICY IF EXISTS subscription_gate_%I ON public.%I', t, t);
    EXECUTE format($policy$
      CREATE POLICY subscription_gate_%I ON public.%I
        AS RESTRICTIVE
        FOR ALL
        TO authenticated
        USING      (public.check_subscription_allowed())
        WITH CHECK (public.check_subscription_allowed())
    $policy$, t, t);

    RAISE NOTICE 'Created RESTRICTIVE subscription_gate policy on table: %', t;
  END LOOP;
END;
$$;

-- ─── Verification query ───────────────────────────────────────────────────────
-- Run this after applying to confirm every table has the RESTRICTIVE policy:
--
-- SELECT tablename, policyname, cmd, permissive
-- FROM   pg_policies
-- WHERE  policyname LIKE 'subscription_gate_%'
-- ORDER  BY tablename;

-- ─── Rollback (run only to remove the gates) ─────────────────────────────────
-- DO $$
-- DECLARE
--   protected_tables text[] := ARRAY[
--     'children','sessions','ai_reports','child_files','yearly_goals',
--     'therapist_templates','child_collaborators','calendar_events',
--     'ai_insights','intake_chat_messages','message_reads','price_quotes'
--   ];
--   t text;
-- BEGIN
--   FOREACH t IN ARRAY protected_tables LOOP
--     EXECUTE format('DROP POLICY IF EXISTS subscription_gate_%I ON %I', t, t);
--   END LOOP;
-- END;
-- $$;
-- DROP FUNCTION IF EXISTS public.check_subscription_allowed();
