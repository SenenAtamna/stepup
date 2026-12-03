-- Restrict system messages to their actual recipients and keep read receipts
-- self-scoped. Replace pre-existing policies because permissive RLS policies
-- are OR-combined and could otherwise continue to expose every row.

CREATE OR REPLACE FUNCTION public.system_message_is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles AS profile
    WHERE profile.id = auth.uid()
      AND profile.is_admin IS TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.system_message_recipient_can_read(
  p_target_type TEXT,
  p_target_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.system_message_is_admin()
    OR p_target_type = 'all'
    OR (
      p_target_type = 'organization_id'
      AND p_target_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.organization_memberships AS membership
        WHERE membership.user_id = auth.uid()
          AND membership.organization_id = p_target_id
          AND membership.status = 'approved'
      )
    )
    OR (
      p_target_type IN ('clinic', 'school')
      AND EXISTS (
        SELECT 1
        FROM public.organization_memberships AS membership
        JOIN public.organizations AS organization
          ON organization.id = membership.organization_id
        WHERE membership.user_id = auth.uid()
          AND membership.status = 'approved'
          AND organization.type = p_target_type
      )
    );
$$;

REVOKE ALL ON FUNCTION public.system_message_is_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.system_message_recipient_can_read(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.system_message_is_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.system_message_recipient_can_read(TEXT, UUID) TO authenticated, service_role;

DO $$
DECLARE
  existing_policy RECORD;
BEGIN
  FOR existing_policy IN
    SELECT tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('system_messages', 'message_reads')
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON public.%I',
      existing_policy.policyname,
      existing_policy.tablename
    );
  END LOOP;
END
$$;

ALTER TABLE public.system_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_reads ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.system_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.system_messages TO authenticated;
GRANT ALL ON TABLE public.system_messages TO service_role;

REVOKE ALL ON TABLE public.message_reads FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.message_reads TO authenticated;
GRANT ALL ON TABLE public.message_reads TO service_role;

CREATE POLICY system_messages_select_for_recipients
  ON public.system_messages
  FOR SELECT
  TO authenticated
  USING (
    public.system_message_recipient_can_read(target_type, target_id)
  );

CREATE POLICY system_messages_insert_for_admins
  ON public.system_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.system_message_is_admin()
    AND admin_id = auth.uid()
  );

CREATE POLICY system_messages_update_for_admins
  ON public.system_messages
  FOR UPDATE
  TO authenticated
  USING (public.system_message_is_admin())
  WITH CHECK (public.system_message_is_admin());

CREATE POLICY system_messages_delete_for_admins
  ON public.system_messages
  FOR DELETE
  TO authenticated
  USING (public.system_message_is_admin());

CREATE POLICY message_reads_select_for_owner_or_admin
  ON public.message_reads
  FOR SELECT
  TO authenticated
  USING (
    public.system_message_is_admin()
    OR (
      user_id = auth.uid()
      AND EXISTS (
        SELECT 1
        FROM public.system_messages AS message
        WHERE message.id = message_reads.message_id
          AND public.system_message_recipient_can_read(
            message.target_type,
            message.target_id
          )
      )
    )
  );

CREATE POLICY message_reads_insert_for_owner
  ON public.message_reads
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.system_messages AS message
      WHERE message.id = message_reads.message_id
        AND public.system_message_recipient_can_read(
          message.target_type,
          message.target_id
        )
    )
  );

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_publication
    WHERE pubname = 'supabase_realtime'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'system_messages'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.system_messages;
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'message_reads'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.message_reads;
    END IF;
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';
