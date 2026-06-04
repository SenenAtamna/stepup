export const SQL_SETUP_SCRIPT = `-- 1. Profiles Table
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  id_number TEXT,
  birth_date DATE,
  profession TEXT,
  license_number TEXT,
  institution TEXT,
  subscription_status TEXT DEFAULT 'free', -- 'free', 'small', 'pro', 'clinic'
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  PRIMARY KEY (id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO service_role;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_manage_policy" ON public.profiles;
CREATE POLICY "profiles_manage_policy" ON public.profiles
FOR ALL TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

-- 2. Children Table
CREATE TABLE IF NOT EXISTS public.children (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  gender TEXT DEFAULT 'זכר',
  age INTEGER,
  diagnosis TEXT,
  background TEXT,
  sensory_status TEXT,
  sensory_notes TEXT,
  motor_gross_status TEXT,
  motor_gross_notes TEXT,
  motor_fine_status TEXT,
  motor_fine_notes TEXT,
  social_status TEXT,
  social_notes TEXT,
  cognitive_status TEXT,
  cognitive_notes TEXT,
  adl_status TEXT,
  adl_notes TEXT,
  strengths TEXT,
  adaptations TEXT,
  schedule JSONB DEFAULT '[]',
  yearly_goals JSONB DEFAULT '[]',
  is_locked BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.children TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.children TO service_role;

ALTER TABLE public.children ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "children_manage_policy" ON public.children;
CREATE POLICY "children_manage_policy" ON public.children
FOR ALL TO authenticated
USING (auth.uid() = therapist_id OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))
WITH CHECK (auth.uid() = therapist_id);

-- 3. Child Collaborators Table
CREATE TABLE IF NOT EXISTS public.child_collaborators (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  collaborator_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT DEFAULT 'מטפל שותף',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(child_id, collaborator_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.child_collaborators TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.child_collaborators TO service_role;

ALTER TABLE public.child_collaborators ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "collaborators_manage_policy" ON public.child_collaborators;
CREATE POLICY "collaborators_manage_policy" ON public.child_collaborators
FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM children WHERE id = child_id AND therapist_id = auth.uid()))
WITH CHECK (EXISTS (SELECT 1 FROM children WHERE id = child_id AND therapist_id = auth.uid()));

-- 4. Sessions Table
CREATE TABLE IF NOT EXISTS public.sessions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  observations TEXT,
  worksheet_name TEXT,
  date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  is_locked BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.sessions TO service_role;

ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sessions_manage_policy" ON public.sessions;
CREATE POLICY "sessions_manage_policy" ON public.sessions
FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.children
    WHERE children.id = sessions.child_id
    AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.children
    WHERE children.id = sessions.child_id
    AND children.therapist_id = auth.uid()
  )
);

-- 5. Calendar Events Table
CREATE TABLE IF NOT EXISTS public.calendar_events (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  date TIMESTAMP WITH TIME ZONE NOT NULL,
  type TEXT DEFAULT 'general',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.calendar_events TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.calendar_events TO service_role;

ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "events_manage_policy" ON public.calendar_events;
CREATE POLICY "events_manage_policy" ON public.calendar_events
FOR ALL TO authenticated
USING (auth.uid() = therapist_id)
WITH CHECK (auth.uid() = therapist_id);

-- 6. Child Files Table
CREATE TABLE IF NOT EXISTS public.child_files (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_url TEXT NOT NULL,
  file_type TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.child_files TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.child_files TO service_role;

ALTER TABLE public.child_files ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "files_manage_policy" ON public.child_files;
CREATE POLICY "files_manage_policy" ON public.child_files
FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.children
    WHERE children.id = child_files.child_id
    AND (children.therapist_id = auth.uid() OR EXISTS (SELECT 1 FROM child_collaborators WHERE child_id = children.id AND collaborator_id = auth.uid()))
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.children
    WHERE children.id = child_files.child_id
    AND children.therapist_id = auth.uid()
  )
);

-- 7. Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, id_number, subscription_status)
  VALUES (
    new.id,
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'id_number',
    'free'
  );
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();`;