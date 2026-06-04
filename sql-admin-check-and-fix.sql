-- ============================================
-- שלב 1: בדיקה - מי כרגע במערכת
-- ============================================
SELECT 
  id,
  full_name,
  id_number,
  is_admin,
  subscription_status,
  created_at
FROM public.profiles
ORDER BY created_at DESC;

-- ============================================
-- שלב 2: קידום לפי UUID (החלף את ה-ID!)
-- ============================================
-- קודם משביתים את הטריגר שחוסם שינוי is_admin
ALTER TABLE public.profiles DISABLE TRIGGER prevent_is_admin_change_trigger;

-- עדכון המשתמש הספציפי - החלף את ה-ID בזה שלך!
UPDATE public.profiles 
SET 
  is_admin = true,
  subscription_status = 'pro',
  updated_at = NOW()
WHERE id = 'PASTE-YOUR-UUID-HERE';

-- מדליקים מחדש את הטריגר
ALTER TABLE public.profiles ENABLE TRIGGER prevent_is_admin_change_trigger;

-- ============================================
-- שלב 3: וידוא
-- ============================================
SELECT id, full_name, id_number, is_admin 
FROM public.profiles 
WHERE is_admin = true;