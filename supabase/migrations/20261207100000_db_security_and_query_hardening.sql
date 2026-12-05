-- Consolidate the current application-facing database hardening in a
-- forward-only, replay-safe migration. Legacy/base tables are optional in an
-- empty migration-test project; where present, policies are replaced fail-closed.

DROP INDEX IF EXISTS public.adaptive_session_steps_cycle_step_idx;
DROP INDEX IF EXISTS public.organization_memberships_organization_idx;

CREATE OR REPLACE FUNCTION public.stepup_db_hardening_is_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_is_admin BOOLEAN := FALSE;
BEGIN
  IF auth.uid() IS NULL
     OR to_regclass('public.profiles') IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'profiles'
         AND column_name = 'is_admin'
     ) THEN
    RETURN FALSE;
  END IF;

  EXECUTE
    'SELECT COALESCE(is_admin, FALSE) FROM public.profiles WHERE id = $1'
    INTO v_is_admin
    USING auth.uid();

  RETURN COALESCE(v_is_admin, FALSE);
END;
$$;

REVOKE ALL ON FUNCTION public.stepup_db_hardening_is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stepup_db_hardening_is_admin()
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.stepup_db_hardening_is_org_member(
  p_organization_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_is_member BOOLEAN := FALSE;
BEGIN
  IF auth.uid() IS NULL
     OR p_organization_id IS NULL
     OR to_regclass('public.organization_memberships') IS NULL
     OR (
       SELECT COUNT(*)
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'organization_memberships'
         AND column_name IN ('organization_id', 'user_id', 'status')
     ) <> 3 THEN
    RETURN FALSE;
  END IF;

  EXECUTE
    'SELECT EXISTS (
       SELECT 1
       FROM public.organization_memberships
       WHERE organization_id = $1
         AND user_id = $2
         AND status = ''approved''
     )'
    INTO v_is_member
    USING p_organization_id, auth.uid();

  RETURN COALESCE(v_is_member, FALSE);
END;
$$;

REVOKE ALL ON FUNCTION public.stepup_db_hardening_is_org_member(UUID)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stepup_db_hardening_is_org_member(UUID)
  TO authenticated, service_role;

-- Signup metadata may contain display fields, but never grants or entitlements.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.profiles (
    id,
    full_name,
    id_number,
    is_admin,
    subscription_status
  )
  VALUES (
    NEW.id,
    NULLIF(BTRIM(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(BTRIM(NEW.raw_user_meta_data ->> 'id_number'), ''),
    FALSE,
    'trial'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF to_regclass('auth.users') IS NOT NULL
     AND to_regclass('public.profiles') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
    CREATE TRIGGER on_auth_user_created
      AFTER INSERT ON auth.users
      FOR EACH ROW
      EXECUTE FUNCTION public.handle_new_user();
  END IF;
END;
$$;

-- Keep privileged profile columns server/admin-owned even if a future grant or
-- policy accidentally permits a direct authenticated write.
CREATE OR REPLACE FUNCTION public.prevent_is_admin_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_claim_role TEXT := auth.role();
  v_item RECORD;
  v_old_value JSONB;
  v_new_value JSONB;
BEGIN
  IF v_claim_role = 'service_role'
     OR (auth.uid() IS NULL AND v_claim_role IS NULL)
     OR public.stepup_db_hardening_is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL AND NEW.id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'profile_insert_not_allowed'
        USING ERRCODE = '42501';
    END IF;

    FOR v_item IN
      SELECT key, value
      FROM jsonb_each(to_jsonb(NEW))
      WHERE key = 'is_admin'
         OR left(key, 13) = 'subscription_'
         OR left(key, 8) = 'payment_'
         OR key IN ('organization_id', 'organization_role')
    LOOP
      IF v_item.key = 'is_admin'
         AND v_item.value IS DISTINCT FROM 'false'::JSONB THEN
        RAISE EXCEPTION 'protected_profile_field'
          USING ERRCODE = '42501';
      ELSIF v_item.key = 'subscription_status'
         AND v_item.value NOT IN ('"trial"'::JSONB, '"free"'::JSONB) THEN
        RAISE EXCEPTION 'protected_profile_field'
          USING ERRCODE = '42501';
      ELSIF v_item.key = 'payment_exempt'
         AND v_item.value IS DISTINCT FROM 'false'::JSONB THEN
        RAISE EXCEPTION 'protected_profile_field'
          USING ERRCODE = '42501';
      ELSIF v_item.key = 'payment_status'
         AND v_item.value NOT IN ('null'::JSONB, '"unpaid"'::JSONB) THEN
        RAISE EXCEPTION 'protected_profile_field'
          USING ERRCODE = '42501';
      ELSIF v_item.key NOT IN ('is_admin', 'subscription_status', 'payment_exempt', 'payment_status')
         AND v_item.value IS DISTINCT FROM 'null'::JSONB THEN
        RAISE EXCEPTION 'protected_profile_field'
          USING ERRCODE = '42501';
      END IF;
    END LOOP;

    RETURN NEW;
  END IF;

  FOR v_item IN
    SELECT key
    FROM jsonb_each(to_jsonb(NEW))
    WHERE key = 'is_admin'
       OR left(key, 13) = 'subscription_'
       OR left(key, 8) = 'payment_'
       OR key IN ('organization_id', 'organization_role')
  LOOP
    v_old_value := to_jsonb(OLD) -> v_item.key;
    v_new_value := to_jsonb(NEW) -> v_item.key;

    IF v_old_value IS DISTINCT FROM v_new_value THEN
      RAISE EXCEPTION 'protected_profile_field'
        USING ERRCODE = '42501';
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_is_admin_change()
  FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  v_table TEXT;
  v_policy RECORD;
BEGIN
  -- Clear any earlier permissive policy on each hardened table so policies
  -- cannot combine with OR and re-open access.
  FOREACH v_table IN ARRAY ARRAY[
    'profiles',
    'organizations',
    'system_settings',
    'goal_bank',
    'audit_log',
    'billing_history',
    'price_quotes',
    'school_clinic_audit_log'
  ]
  LOOP
    IF to_regclass(format('public.%I', v_table)) IS NOT NULL THEN
      FOR v_policy IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = v_table
      LOOP
        EXECUTE format(
          'DROP POLICY IF EXISTS %I ON public.%I',
          v_policy.policyname,
          v_table
        );
      END LOOP;

      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_table);
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon', v_table);
      EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', v_table);
    END IF;
  END LOOP;

  IF to_regclass('public.profiles') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'id'
     )
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'is_admin'
     ) THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE public.profiles TO authenticated;
    REVOKE DELETE ON TABLE public.profiles FROM authenticated;

    CREATE POLICY profiles_select_own_or_admin ON public.profiles
      FOR SELECT TO authenticated
      USING (id = auth.uid() OR public.stepup_db_hardening_is_admin());

    CREATE POLICY profiles_insert_admin ON public.profiles
      FOR INSERT TO authenticated
      WITH CHECK (public.stepup_db_hardening_is_admin());

    CREATE POLICY profiles_update_own_or_admin ON public.profiles
      FOR UPDATE TO authenticated
      USING (id = auth.uid() OR public.stepup_db_hardening_is_admin())
      WITH CHECK (id = auth.uid() OR public.stepup_db_hardening_is_admin());

    DROP TRIGGER IF EXISTS prevent_is_admin_change ON public.profiles;
    CREATE TRIGGER prevent_is_admin_change
      BEFORE INSERT OR UPDATE ON public.profiles
      FOR EACH ROW
      EXECUTE FUNCTION public.prevent_is_admin_change();
  END IF;

  IF to_regclass('public.organizations') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'organizations' AND column_name = 'id'
     ) THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.organizations TO authenticated;

    CREATE POLICY organizations_select_members_or_admin ON public.organizations
      FOR SELECT TO authenticated
      USING (
        public.stepup_db_hardening_is_admin()
        OR public.stepup_db_hardening_is_org_member(id)
      );

    CREATE POLICY organizations_insert_admin ON public.organizations
      FOR INSERT TO authenticated
      WITH CHECK (public.stepup_db_hardening_is_admin());

    CREATE POLICY organizations_update_admin ON public.organizations
      FOR UPDATE TO authenticated
      USING (public.stepup_db_hardening_is_admin())
      WITH CHECK (public.stepup_db_hardening_is_admin());

    CREATE POLICY organizations_delete_admin ON public.organizations
      FOR DELETE TO authenticated
      USING (public.stepup_db_hardening_is_admin());
  END IF;

  IF to_regclass('public.system_settings') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'system_settings' AND column_name = 'key'
     ) THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.system_settings TO authenticated;

    CREATE POLICY system_settings_safe_select ON public.system_settings
      FOR SELECT TO authenticated
      USING (
        key <> 'ai_system_context'
        OR public.stepup_db_hardening_is_admin()
      );

    CREATE POLICY system_settings_admin_manage ON public.system_settings
      FOR ALL TO authenticated
      USING (public.stepup_db_hardening_is_admin())
      WITH CHECK (public.stepup_db_hardening_is_admin());
  END IF;

  IF to_regclass('public.goal_bank') IS NOT NULL THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.goal_bank TO authenticated;

    CREATE POLICY goal_bank_authenticated_read ON public.goal_bank
      FOR SELECT TO authenticated
      USING (TRUE);

    CREATE POLICY goal_bank_admin_manage ON public.goal_bank
      FOR ALL TO authenticated
      USING (public.stepup_db_hardening_is_admin())
      WITH CHECK (public.stepup_db_hardening_is_admin());
  END IF;

  IF to_regclass('public.audit_log') IS NOT NULL THEN
    GRANT SELECT, INSERT ON TABLE public.audit_log TO authenticated;

    CREATE POLICY audit_log_admin_select ON public.audit_log
      FOR SELECT TO authenticated
      USING (public.stepup_db_hardening_is_admin());

    CREATE POLICY audit_log_admin_insert ON public.audit_log
      FOR INSERT TO authenticated
      WITH CHECK (public.stepup_db_hardening_is_admin());
  END IF;

  IF to_regclass('public.billing_history') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'billing_history' AND column_name = 'therapist_id'
     ) THEN
    GRANT SELECT, UPDATE, DELETE ON TABLE public.billing_history TO authenticated;

    CREATE POLICY billing_history_owner_or_admin_select ON public.billing_history
      FOR SELECT TO authenticated
      USING (
        therapist_id = auth.uid()
        OR public.stepup_db_hardening_is_admin()
      );

    CREATE POLICY billing_history_admin_update ON public.billing_history
      FOR UPDATE TO authenticated
      USING (public.stepup_db_hardening_is_admin())
      WITH CHECK (public.stepup_db_hardening_is_admin());

    CREATE POLICY billing_history_admin_delete ON public.billing_history
      FOR DELETE TO authenticated
      USING (public.stepup_db_hardening_is_admin());
  END IF;

  IF to_regclass('public.price_quotes') IS NOT NULL THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.price_quotes TO authenticated;

    CREATE POLICY price_quotes_admin_only ON public.price_quotes
      FOR ALL TO authenticated
      USING (public.stepup_db_hardening_is_admin())
      WITH CHECK (public.stepup_db_hardening_is_admin());
  END IF;

  IF to_regclass('public.school_clinic_audit_log') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'school_clinic_audit_log'
         AND column_name = 'organization_id'
     ) THEN
    GRANT SELECT, INSERT ON TABLE public.school_clinic_audit_log TO authenticated;

    CREATE POLICY school_clinic_audit_log_member_select
      ON public.school_clinic_audit_log
      FOR SELECT TO authenticated
      USING (public.stepup_db_hardening_is_org_member(organization_id));

    CREATE POLICY school_clinic_audit_log_member_insert
      ON public.school_clinic_audit_log
      FOR INSERT TO authenticated
      WITH CHECK (public.stepup_db_hardening_is_org_member(organization_id));
  END IF;
END;
$$;

-- Admin organization screens count approved memberships directly from the
-- browser; retain self-read while allowing only admins to see the full count.
DO $$
BEGIN
  IF to_regclass('public.organization_memberships') IS NOT NULL THEN
    DROP POLICY IF EXISTS organization_memberships_admin_select
      ON public.organization_memberships;
    CREATE POLICY organization_memberships_admin_select
      ON public.organization_memberships
      FOR SELECT TO authenticated
      USING (public.stepup_db_hardening_is_admin());
  END IF;
END;
$$;

-- Core query-path indexes. Missing base tables or optional legacy columns are
-- skipped so empty migration-test projects can replay this migration safely.
DO $$
DECLARE
  v_index RECORD;
  v_missing_column TEXT;
  v_has_equivalent_index BOOLEAN;
BEGIN
  FOR v_index IN
    SELECT *
    FROM (VALUES
      ('profiles', 'profiles_organization_id_idx', ARRAY['organization_id']::TEXT[], 'organization_id'),
      ('profiles', 'profiles_subscription_expiry_idx', ARRAY['subscription_expires_at']::TEXT[], 'subscription_expires_at'),
      ('profiles', 'profiles_created_at_idx', ARRAY['created_at']::TEXT[], 'created_at DESC'),
      ('organizations', 'organizations_created_at_idx', ARRAY['created_at']::TEXT[], 'created_at DESC'),
      ('children', 'children_therapist_created_idx', ARRAY['therapist_id', 'created_at']::TEXT[], 'therapist_id, created_at DESC'),
      ('sessions', 'sessions_child_date_idx', ARRAY['child_id', 'date']::TEXT[], 'child_id, date DESC'),
      ('sessions', 'sessions_date_idx', ARRAY['date']::TEXT[], 'date DESC'),
      ('ai_reports', 'ai_reports_therapist_type_created_idx', ARRAY['therapist_id', 'type', 'created_at']::TEXT[], 'therapist_id, type, created_at DESC'),
      ('ai_reports', 'ai_reports_child_created_idx', ARRAY['child_id', 'created_at']::TEXT[], 'child_id, created_at DESC'),
      ('ai_insights', 'ai_insights_child_created_idx', ARRAY['child_id', 'created_at']::TEXT[], 'child_id, created_at DESC'),
      ('calendar_events', 'calendar_events_therapist_date_idx', ARRAY['therapist_id', 'date']::TEXT[], 'therapist_id, date DESC'),
      ('school_clinic_child_assignments', 'school_clinic_assignments_org_therapist_status_idx', ARRAY['organization_id', 'therapist_id', 'status']::TEXT[], 'organization_id, therapist_id, status'),
      ('school_clinic_sessions', 'school_clinic_sessions_org_child_date_idx', ARRAY['organization_id', 'child_id', 'session_date']::TEXT[], 'organization_id, child_id, session_date DESC'),
      ('session_preparations', 'session_preparations_therapist_child_date_idx', ARRAY['therapist_id', 'child_id', 'session_date', 'created_at']::TEXT[], 'therapist_id, child_id, session_date DESC, created_at DESC')
    ) AS index_definitions(table_name, index_name, required_columns, index_columns)
  LOOP
    IF to_regclass(format('public.%I', v_index.table_name)) IS NULL THEN
      CONTINUE;
    END IF;

    SELECT required_column
    INTO v_missing_column
    FROM unnest(v_index.required_columns) AS required(required_column)
    WHERE NOT EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = v_index.table_name
        AND column_name = required.required_column
    )
    LIMIT 1;

    IF v_missing_column IS NULL THEN
      SELECT EXISTS (
        SELECT 1
        FROM pg_index AS existing_index
        WHERE existing_index.indrelid = to_regclass(format('public.%I', v_index.table_name))
          AND existing_index.indisvalid
          AND existing_index.indnkeyatts >= cardinality(v_index.required_columns)
          AND (
            SELECT array_agg(attribute.attname::TEXT ORDER BY key_column.ordinality)
            FROM unnest(existing_index.indkey::SMALLINT[])
              WITH ORDINALITY AS key_column(attnum, ordinality)
            JOIN pg_attribute AS attribute
              ON attribute.attrelid = existing_index.indrelid
             AND attribute.attnum = key_column.attnum
            WHERE key_column.ordinality <= cardinality(v_index.required_columns)
          ) = v_index.required_columns
      )
      INTO v_has_equivalent_index;

      IF NOT v_has_equivalent_index THEN
        EXECUTE format(
          'CREATE INDEX IF NOT EXISTS %I ON public.%I (%s)',
          v_index.index_name,
          v_index.table_name,
          v_index.index_columns
        );
      END IF;
    END IF;
  END LOOP;
END;
$$;
