DO $$
DECLARE
  v_user_id uuid;
BEGIN
  -- Step 1: Look up existing user by email
  SELECT id INTO v_user_id
  FROM auth.users
  WHERE email = '203682927@stepup.com';

  IF FOUND THEN
    -- Update existing user's password and metadata
    UPDATE auth.users
    SET
      encrypted_password = crypt('Senenatamni1!', gen_salt('bf', 10)),
      raw_user_meta_data = '{"full_name":"מנהל מערכת","id_number":"203682927"}'::jsonb,
      email_confirmed_at = COALESCE(email_confirmed_at, now()),
      updated_at = now()
    WHERE id = v_user_id;
  ELSE
    -- Insert brand-new user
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
      crypt('Senenatamni1!', gen_salt('bf', 10)),
      now(),
      '{"full_name":"מנהל מערכת","id_number":"203682927"}'::jsonb,
      now(),
      now(),
      '',
      '',
      '',
      ''
    )
    RETURNING id INTO v_user_id;
  END IF;

  -- Step 2: Ensure profile exists and is admin
  UPDATE public.profiles
  SET
    is_admin   = true,
    full_name  = COALESCE(full_name, 'מנהל מערכת'),
    id_number  = COALESCE(id_number, '203682927')
  WHERE id = v_user_id;

  -- If profile row didn't exist, create it manually
  IF NOT FOUND THEN
    INSERT INTO public.profiles (id, full_name, id_number, is_admin, subscription_status)
    VALUES (v_user_id, 'מנהל מערכת', '203682927', true, 'free');
  END IF;

END $$;