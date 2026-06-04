-- ============================================================
-- Create Admin User: 203682927 / Senenatamni1!
-- ============================================================

-- Step 1: Create or update auth user with bcrypt-hashed password
WITH user_upsert AS (
  INSERT INTO auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_user_meta_data,
    created_at,
    updated_at,
    confirmation_token,
    recovery_token,
    email_change_token_new,
    email_change
  ) VALUES (
    '00000000-0000-0000-0000-000000000000',
    gen_random_uuid(),
    'authenticated',
    'authenticated',
    '203682927@stepup.com',
    crypt('Senenatamni1!', gen_salt('bf', 10)),  -- bcrypt hash
    now(),
    '{"full_name":"מנהל מערכת","id_number":"203682927"}'::jsonb,
    now(),
    now(),
    '',
    '',
    '',
    ''
  )
  ON CONFLICT (email) DO UPDATE SET
    encrypted_password = EXCLUDED.encrypted_password,
    raw_user_meta_data = EXCLUDED.raw_user_meta_data,
    updated_at         = now()
  RETURNING id
)
-- Step 2: Force profile to admin (works whether profile exists or not yet)
UPDATE public.profiles
SET 
  is_admin   = true,
  full_name  = COALESCE(full_name, 'מנהל מערכת'),
  id_number  = COALESCE(id_number, '203682927')
FROM user_upsert
WHERE public.profiles.id = user_upsert.id;

-- Step 3: Safety net — if trigger failed and profile is missing, create it manually
INSERT INTO public.profiles (id, full_name, id_number, is_admin, subscription_status)
SELECT 
  au.id,
  'מנהל מערכת',
  '203682927',
  true,
  'free'
FROM auth.users au
WHERE au.email = '203682927@stepup.com'
  AND NOT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = au.id
  );