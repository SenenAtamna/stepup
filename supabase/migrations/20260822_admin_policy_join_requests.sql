-- Admin policy fields, payment tracking, and therapist join requests.
-- Apply in Supabase SQL Editor if this migration is not run automatically.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS payment_method TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS payment_status TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS payment_notes TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();

CREATE TABLE IF NOT EXISTS public.join_requests (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  profession TEXT NOT NULL,
  institution TEXT,
  license_number TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  reviewed_at TIMESTAMP WITH TIME ZONE,
  reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.join_requests TO service_role;
GRANT SELECT ON TABLE public.join_requests TO authenticated;

ALTER TABLE public.join_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "join_requests_admin_select" ON public.join_requests;
CREATE POLICY "join_requests_admin_select" ON public.join_requests
FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.is_admin = true));

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'system_settings'
  ) THEN
    INSERT INTO public.system_settings (key, value, updated_at)
    VALUES
      ('trial_days', '14', NOW()),
      ('trial_child_limit', '1', NOW()),
      ('payment_instructions', 'העברה בנקאית או תשלום ב-BIT לפי הפרטים שתקבלו מהמנהל. הגישה נפתחת רק לאחר קבלת התשלום.', NOW())
    ON CONFLICT (key) DO NOTHING;
  END IF;
END $$;
