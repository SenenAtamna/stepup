export const SQL_SETUP_SCRIPT = `-- 1. יצירת טבלת פרופילים למטפלים עם שדות מורחבים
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

-- הפעלת RLS (חובה לאבטחה)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- פוליסה: מטפל יכול לראות ולערוך רק את הפרופיל שלו
DROP POLICY IF EXISTS "profiles_manage_policy" ON public.profiles;
CREATE POLICY "profiles_manage_policy" ON public.profiles 
FOR ALL TO authenticated 
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

-- 2. פונקציה וטריגר ליצירת פרופיל אוטומטי בהרשמה
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, id_number)
  VALUES (new.id, new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'id_number');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 3. יצירת טבלת מטופלים (ילדים)
CREATE TABLE IF NOT EXISTS public.children (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  age INTEGER,
  diagnosis TEXT,
  background TEXT,
  expenses DECIMAL DEFAULT 0,
  schedule JSONB DEFAULT '[]',
  yearly_goals JSONB DEFAULT '[]',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.children ENABLE ROW LEVEL SECURITY;

-- פוליסה: מטפל יכול לנהל רק את המטופלים שלו
DROP POLICY IF EXISTS "children_manage_policy" ON public.children;
CREATE POLICY "children_manage_policy" ON public.children 
FOR ALL TO authenticated 
USING (auth.uid() = therapist_id)
WITH CHECK (auth.uid() = therapist_id);

-- 4. יצירת טבלת מפגשים
CREATE TABLE IF NOT EXISTS public.sessions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  observations TEXT,
  worksheet_name TEXT,
  date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;

-- פוליסה: מטפל יכול לנהל מפגש רק אם הוא המטפל של הילד המשויך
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
);`;