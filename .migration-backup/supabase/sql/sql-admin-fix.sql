DO $$
DECLARE
  v_user_id uuid := '6eff2e60-aa58-4650-9215-666d42830052';
BEGIN
  -- 1. Temporarily disable the admin-protection trigger
  ALTER TABLE public.profiles DISABLE TRIGGER prevent_is_admin_change_trigger;

  -- 2. Fix auth user (email domain, password, metadata)
  UPDATE auth.users
  SET
    email              = '203682927@stepup.com',
    encrypted_password = crypt('Senenatamni1!', gen_salt('bf', 10)),
    raw_user_meta_data = '{"full_name":"מנהל מערכת","id_number":"203682927","email_verified":true}'::jsonb,
    email_confirmed_at = COALESCE(email_confirmed_at, now()),
    updated_at         = now()
  WHERE id = v_user_id;

  -- 3. Upsert profile as admin
  UPDATE public.profiles
  SET
    is_admin   = true,
    full_name  = COALESCE(full_name, 'מנהל מערכת'),
    id_number  = COALESCE(id_number, '203682927')
  WHERE id = v_user_id;

  -- If no profile row existed, insert one
  IF NOT FOUND THEN
    INSERT INTO public.profiles (id, full_name, id_number, is_admin, subscription_status)
    VALUES (v_user_id, 'מנהל מערכת', '203682927', true, 'free');
  END IF;

  -- 4. Re-enable the trigger so the protection stays active
  ALTER TABLE public.profiles ENABLE TRIGGER prevent_is_admin_change_trigger;
END $$;