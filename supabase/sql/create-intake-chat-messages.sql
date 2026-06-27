-- Create intake_chat_messages table and RLS policies
CREATE TABLE IF NOT EXISTS public.intake_chat_messages (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL, -- 'system', 'user', 'assistant'
  content TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.intake_chat_messages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.intake_chat_messages TO service_role;

ALTER TABLE public.intake_chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chat_messages_select_policy" ON public.intake_chat_messages;
DROP POLICY IF EXISTS "chat_messages_insert_policy" ON public.intake_chat_messages;

CREATE POLICY "chat_messages_select_policy" ON public.intake_chat_messages FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.children WHERE children.id = child_id AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))));

CREATE POLICY "chat_messages_insert_policy" ON public.intake_chat_messages FOR INSERT TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.children WHERE children.id = child_id AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))));

-- Migration: ensure child_files has extracted_text for AI document context
ALTER TABLE public.child_files ADD COLUMN IF NOT EXISTS extracted_text TEXT;
