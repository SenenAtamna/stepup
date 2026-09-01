-- Allow Supabase Auth to cascade-delete a therapist's locked sessions.
--
-- The locked-session trigger must continue to block client-side deletion.
-- Supabase Auth deletes auth.users using its internal database session, and
-- ON DELETE CASCADE then removes owned public rows in that same transaction.
CREATE OR REPLACE FUNCTION public.prevent_locked_session_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.role() = 'service_role'
     OR session_user = 'supabase_auth_admin' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' AND OLD.is_locked THEN
    RAISE EXCEPTION 'locked sessions cannot be deleted';
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.is_locked THEN
    -- The only field that may change on a locked row is is_locked itself.
    -- Comparing the row as JSON keeps this guard closed when a future session
    -- column is added, rather than accidentally allowing that column to change
    -- during an administrative unlock.
    IF (to_jsonb(NEW) - 'is_locked') IS DISTINCT FROM
       (to_jsonb(OLD) - 'is_locked') THEN
      IF NEW.is_locked THEN
        RAISE EXCEPTION 'locked sessions cannot be edited';
      END IF;
      RAISE EXCEPTION 'unlocking a session cannot change its content';
    END IF;
    IF NOT NEW.is_locked AND NOT EXISTS (
      SELECT 1
      FROM public.children c
      LEFT JOIN public.profiles p ON p.id = auth.uid()
      WHERE c.id = OLD.child_id
        AND (
          c.therapist_id = auth.uid()
          OR p.is_admin = true
        )
    ) THEN
      RAISE EXCEPTION 'only the child owner or an administrator can unlock a session';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;