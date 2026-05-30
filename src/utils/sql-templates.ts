export const SQL_SETUP_SCRIPT = `-- 1. Profiles Table
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  id_number TEXT,
  birth_date DATE,
  profession TEXT,
  license_number TEXT,
  institution TEXT,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  PRIMARY KEY (id)
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_manage_policy" ON public.profiles;
CREATE POLICY "profiles_manage_policy" ON public.profiles 
FOR ALL TO authenticated 
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

-- 2. Children Table (Create or Update)
CREATE TABLE IF NOT EXISTS public.children (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Ensure all columns exist (for existing tables)
ALTER TABLE public.children ADD COLUMN IF NOT EXISTS gender TEXT DEFAULT 'זכר';
ALTER TABLE public.children ADD COLUMN IF NOT EXISTS age INTEGER;
ALTER TABLE public.children ADD COLUMN IF NOT EXISTS diagnosis TEXT;
ALTER TABLE public.children ADD COLUMN IF NOT EXISTS background TEXT;
ALTER TABLE public.children ADD COLUMN IF NOT EXISTS sensory_status TEXT;
ALTER TABLE public.children ADD COLUMN IF NOT EXISTS sensory_notes TEXT;
ALTER TABLE public.children ADD COLUMN IF NOT EXISTS motor_gross_status TEXT;
ALTER TABLE public.children ADD COLUMN IF NOT EXISTS motor_gross_notes TEXT;
ALTER TABLE public.children ADD COLUMN IF NOT EXISTS motor_fine_status TEXT;
ALTER TABLE public.children ADD COLUMN IF NOT EXISTS motor_fine_notes TEXT;
ALTER TABLE public.children ADD COLUMN IF NOT EXISTS social_status TEXT;
ALTER TABLE public.children ADD COLUMN IF NOT EXISTS social_notes TEXT;
ALTER TABLE public.children ADD COLUMN IF NOT EXISTS cognitive_status TEXT;
ALTER TABLE public.children ADD COLUMN IF NOT EXISTS cognitive_notes TEXT;
ALTER TABLE public.children ADD COLUMN IF NOT EXISTS adl_status TEXT;
ALTER TABLE public.children ADD COLUMN IF NOT EXISTS adl_notes TEXT;
ALTER TABLE public.children ADD COLUMN IF NOT EXISTS strengths TEXT;
ALTER TABLE public.children ADD COLUMN IF NOT EXISTS adaptations TEXT;
ALTER TABLE public.children ADD COLUMN IF NOT EXISTS schedule JSONB DEFAULT '[]';
ALTER TABLE public.children ADD COLUMN IF NOT EXISTS yearly_goals JSONB DEFAULT '[]';
ALTER TABLE public.children ADD COLUMN IF NOT EXISTS is_locked BOOLEAN DEFAULT FALSE;

ALTER TABLE public.children ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "children_manage_policy" ON public.children;
CREATE POLICY "children_manage_policy" ON public.children 
FOR ALL TO authenticated 
USING (auth.uid() = therapist_id)
WITH CHECK (auth.uid() = therapist_id);

-- 3. Sessions Table
CREATE TABLE IF NOT EXISTS public.sessions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  observations TEXT,
  worksheet_name TEXT,
  date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  is_locked BOOLEAN DEFAULT FALSE
);

ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sessions_manage_policy" ON public.sessions;
CREATE POLICY "sessions_manage_policy" ON public.sessions 
FOR ALL TO authenticated 
USING (
  EXISTS (
    SELECT 1 FROM public.children 
    WHERE children.id = sessions.child_id 
    AND children.therapist_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.children 
    WHERE children.id = sessions.child_id 
    AND children.therapist_id = auth.uid()
  )
);

-- 4. Calendar Events Table
CREATE TABLE IF NOT EXISTS public.calendar_events (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  date TIMESTAMP WITH TIME ZONE NOT NULL,
  type TEXT DEFAULT 'general',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "events_manage_policy" ON public.calendar_events;
CREATE POLICY "events_manage_policy" ON public.calendar_events 
FOR ALL TO authenticated 
USING (auth.uid() = therapist_id)
WITH CHECK (auth.uid() = therapist_id);

-- 5. Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, id_number)
  VALUES (
    new.id,
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'id_number'
  );
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();`;