-- School/clinic routes use a service-role client after checking the requesting
-- user's organization and assignments. Do not rely on project default grants:
-- new Supabase projects can have automatic table exposure disabled.
-- This grants no additional access to anon or authenticated clients.
DO $$
DECLARE table_name text;
BEGIN
  FOR table_name IN
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public'
      AND tablename LIKE 'school\_clinic\_%' ESCAPE '\'
  LOOP
    EXECUTE format(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role',
      table_name
    );
  END LOOP;
END $$;
NOTIFY pgrst, 'reload schema';
