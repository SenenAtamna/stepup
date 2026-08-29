-- Core therapist workflow guards.
--
-- Apply this file in the Supabase SQL Editor after the existing child-sharing
-- and subscription-gate policies. It is intentionally narrow: no new tables
-- or columns are required. The application currently stores goal progress in
-- the existing sessions.observations text for compatibility with the live
-- schema.

-- Keep the database entitlement check aligned with the web/mobile/API checks:
-- an active/trial profile whose explicit expiry has passed is not entitled.
CREATE OR REPLACE FUNCTION public.check_subscription_allowed()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND (
        p.payment_exempt = true
        OR p.is_admin = true
        OR (
          p.subscription_status IN ('active', 'trial')
          AND (p.subscription_expires_at IS NULL OR p.subscription_expires_at > now())
        )
      )
  );
$$;

-- Administrators use this explicit RPC instead of a direct sessions UPDATE.
-- That keeps locked-only administrator SELECT access compatible with
-- PostgREST's mutation response visibility checks: the function returns only
-- whether it unlocked a row, not the newly unlocked clinical row.
CREATE OR REPLACE FUNCTION public.unlock_session(p_session_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_unlocked boolean := false;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid() AND p.is_admin = true
  ) THEN
    RAISE EXCEPTION 'only an administrator can explicitly unlock a session'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.sessions
  SET is_locked = false
  WHERE id = p_session_id AND is_locked = true;

  v_unlocked := FOUND;
  RETURN v_unlocked;
END;
$$;

-- Once a session is locked, its clinical content is immutable. A therapist
-- may explicitly unlock it, but cannot combine an unlock with a content
-- change. Service-role maintenance remains possible.
CREATE OR REPLACE FUNCTION public.prevent_locked_session_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.role() = 'service_role' THEN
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

-- Goal IDs embedded in a session note must belong to the same child's
-- approved yearly_goals JSONB. This protects direct Supabase writes as well
-- as the web/mobile validation.
CREATE OR REPLACE FUNCTION public.validate_session_goal_progress()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_match text[];
  v_goal_id text;
  v_status_entry text;
  v_status text;
  v_goals jsonb;
BEGIN
  IF NEW.observations IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT c.yearly_goals INTO v_goals
  FROM public.children c
  WHERE c.id = NEW.child_id;

  v_match := regexp_match(
    NEW.observations,
    '\*\*מטרות שנעבדו:\*\*[[:space:]]*([^\n]+)'
  );
  IF v_match IS NOT NULL THEN
    FOREACH v_goal_id IN ARRAY regexp_split_to_array(v_match[1], '[[:space:]]*;[[:space:]]*')
    LOOP
      v_goal_id := btrim(v_goal_id);
      IF v_goal_id = '' OR NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements(coalesce(v_goals, '[]'::jsonb)) WITH ORDINALITY AS item(goal, position)
        WHERE item.goal->>'id' = v_goal_id
          OR (
            item.goal->>'id' IS NULL
            AND ('legacy-goal-' || (item.position - 1)::text) = v_goal_id
          )
      ) THEN
        RAISE EXCEPTION 'session goal does not belong to child';
      END IF;
    END LOOP;
  END IF;

  v_match := regexp_match(
    NEW.observations,
    '\*\*התקדמות מטרות:\*\*[[:space:]]*([^\n]+)'
  );
  IF v_match IS NOT NULL THEN
    FOREACH v_status_entry IN ARRAY regexp_split_to_array(v_match[1], '[[:space:]]*;[[:space:]]*')
    LOOP
      v_status_entry := btrim(v_status_entry);
      v_goal_id := btrim(split_part(v_status_entry, '=', 1));
      v_status := split_part(v_status_entry, '=', 2);
      IF v_goal_id = ''
         OR v_status NOT IN ('not_started', 'in_progress', 'achieved')
         OR NOT EXISTS (
           SELECT 1
           FROM jsonb_array_elements(coalesce(v_goals, '[]'::jsonb)) WITH ORDINALITY AS item(goal, position)
           WHERE item.goal->>'id' = v_goal_id
             OR (
               item.goal->>'id' IS NULL
               AND ('legacy-goal-' || (item.position - 1)::text) = v_goal_id
             )
         ) THEN
        RAISE EXCEPTION 'session goal progress is malformed';
      END IF;
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.sessions') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS validate_session_goal_progress ON public.sessions;
    CREATE TRIGGER validate_session_goal_progress
      BEFORE INSERT OR UPDATE OF child_id, observations ON public.sessions
      FOR EACH ROW EXECUTE FUNCTION public.validate_session_goal_progress();
  END IF;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.sessions') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS prevent_locked_session_mutation ON public.sessions;
    CREATE TRIGGER prevent_locked_session_mutation
      BEFORE UPDATE OR DELETE ON public.sessions
      FOR EACH ROW EXECUTE FUNCTION public.prevent_locked_session_mutation();
  END IF;
END;
$$;

-- Administrator access model:
--   * an administrator can see locked sessions across children so an admin JWT
--     can reach the supported unlock operation without a collaboration grant;
--   * administrators use the explicit unlock_session RPC; and
--   * direct UPDATE access remains owner/collaborator-only, while the trigger
--     still verifies the child owner or administrator for every unlock and
--     rejects every other column change.
-- Administrators therefore do not receive general clinical-session access.
DO $$
BEGIN
  IF to_regclass('public.sessions') IS NOT NULL THEN
    DROP POLICY IF EXISTS sessions_select_policy ON public.sessions;
    DROP POLICY IF EXISTS sessions_update_policy ON public.sessions;
    CREATE POLICY sessions_select_policy ON public.sessions
      FOR SELECT TO authenticated
      USING (
        public.can_access_child(child_id)
        OR (
          is_locked = true
          AND EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE p.id = auth.uid() AND p.is_admin = true
          )
        )
      );
    CREATE POLICY sessions_update_policy ON public.sessions
      FOR UPDATE TO authenticated
      USING (public.can_access_child(child_id))
      WITH CHECK (public.can_access_child(child_id));
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.unlock_session(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.unlock_session(uuid) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.prevent_locked_session_mutation() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prevent_locked_session_mutation() TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.validate_session_goal_progress() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_session_goal_progress() TO authenticated, service_role;