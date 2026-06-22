-- ============================================
-- קידום משתמש למנהל - מעקף טריגר ההגנה
-- ============================================

-- משביתים זמנית את הטריגר שמונע שינוי is_admin
ALTER TABLE public.profiles DISABLE TRIGGER prevent_is_admin_change_trigger;

-- מעדכנים את המשתמש למנהל (לפי מספר זהות)
UPDATE public.profiles 
SET is_admin = true,
    subscription_status = 'pro',
    updated_at = NOW()
WHERE id_number = '203682927';

-- מדליקים מחדש את הטריגר
ALTER TABLE public.profiles ENABLE TRIGGER prevent_is_admin_change_trigger;

-- בדיקה שהעדכון עבד
SELECT id, full_name, id_number, is_admin, subscription_status 
FROM public.profiles 
WHERE id_number = '203682927';