-- ============================================
-- תיקון מדיניות RLS על profiles
-- הבעיה: is_admin = true בודק את השורה, לא את המשתמש הנוכחי
-- ============================================

-- SELECT: מנהל רואה את כולם, משתמש רואה רק את עצמו
DROP POLICY IF EXISTS "profiles_select_policy" ON public.profiles;
CREATE POLICY "profiles_select_policy" ON public.profiles
FOR SELECT TO authenticated
USING (
  auth.uid() = id
  OR
  EXISTS (
    SELECT 1 FROM public.profiles AS me 
    WHERE me.id = auth.uid() AND me.is_admin = true
  )
);

-- UPDATE: מנהל יכול לערוך את כולם, משתמש רק את עצמו
DROP POLICY IF EXISTS "profiles_update_policy" ON public.profiles;
CREATE POLICY "profiles_update_policy" ON public.profiles
FOR UPDATE TO authenticated
USING (
  auth.uid() = id
  OR
  EXISTS (
    SELECT 1 FROM public.profiles AS me 
    WHERE me.id = auth.uid() AND me.is_admin = true
  )
);

-- DELETE: מנהל יכול למחוק את כולם, משתמש רק את עצמו
DROP POLICY IF EXISTS "profiles_delete_policy" ON public.profiles;
CREATE POLICY "profiles_delete_policy" ON public.profiles
FOR DELETE TO authenticated
USING (
  auth.uid() = id
  OR
  EXISTS (
    SELECT 1 FROM public.profiles AS me 
    WHERE me.id = auth.uid() AND me.is_admin = true
  )
);

-- INSERT: משאירים כמו שהיה (דרך edge function זה עובד עם service_role)
-- אבל אם רוצים גם מנהל יוכל להוסיף ישירות מה-UI:
DROP POLICY IF EXISTS "profiles_insert_policy" ON public.profiles;
CREATE POLICY "profiles_insert_policy" ON public.profiles
FOR INSERT TO authenticated
WITH CHECK (
  auth.uid() = id
  OR
  EXISTS (
    SELECT 1 FROM public.profiles AS me 
    WHERE me.id = auth.uid() AND me.is_admin = true
  )
);