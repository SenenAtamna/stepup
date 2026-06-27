-- Create therapist_templates table
CREATE TABLE IF NOT EXISTS public.therapist_templates (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  child_id UUID REFERENCES public.children(id) ON DELETE CASCADE, -- NULL = therapist-wide, set = child-specific
  name TEXT NOT NULL,
  type TEXT NOT NULL, -- 'iep' or 'summary'
  content TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Grant permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.therapist_templates TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.therapist_templates TO service_role;

-- Enable Row Level Security
ALTER TABLE public.therapist_templates ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if any
DROP POLICY IF EXISTS "templates_select_policy" ON public.therapist_templates;
DROP POLICY IF EXISTS "templates_insert_policy" ON public.therapist_templates;
DROP POLICY IF EXISTS "templates_update_policy" ON public.therapist_templates;
DROP POLICY IF EXISTS "templates_delete_policy" ON public.therapist_templates;

-- Create policies
CREATE POLICY "templates_select_policy" ON public.therapist_templates FOR SELECT TO authenticated
USING (auth.uid() = therapist_id);

CREATE POLICY "templates_insert_policy" ON public.therapist_templates FOR INSERT TO authenticated
WITH CHECK (auth.uid() = therapist_id);

CREATE POLICY "templates_update_policy" ON public.therapist_templates FOR UPDATE TO authenticated
USING (auth.uid() = therapist_id)
WITH CHECK (auth.uid() = therapist_id);

CREATE POLICY "templates_delete_policy" ON public.therapist_templates FOR DELETE TO authenticated
USING (auth.uid() = therapist_id);

-- Migration: add child_id column if it doesn't exist yet
ALTER TABLE public.therapist_templates ADD COLUMN IF NOT EXISTS child_id UUID REFERENCES public.children(id) ON DELETE CASCADE;

-- Migration: ensure child_files has extracted_text for AI document context
ALTER TABLE public.child_files ADD COLUMN IF NOT EXISTS extracted_text TEXT;
