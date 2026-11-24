-- Preserve each completed review independently of the plan's current review fields.
CREATE TABLE public.private_shared_plan_review_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES public.private_shared_plans(id) ON DELETE CASCADE,
  decision TEXT NOT NULL CHECK (decision IN ('approve', 'return')),
  reviewer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  reviewer_name TEXT NOT NULL CHECK (length(trim(reviewer_name)) > 0),
  reviewer_profession TEXT NOT NULL CHECK (length(trim(reviewer_profession)) > 0),
  note TEXT,
  reviewed_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX private_shared_plan_review_history_plan_reviewed_idx
  ON public.private_shared_plan_review_history(plan_id, reviewed_at DESC, id DESC);

ALTER TABLE public.private_shared_plan_review_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.private_shared_plan_review_history FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.private_shared_plan_review_history TO service_role;

-- Keep the review event atomic with the existing authorized review RPC. The
-- reviewer identity and profession are snapshots so later profile edits do not
-- rewrite the audit trail.
CREATE OR REPLACE FUNCTION public.record_private_shared_plan_review()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE reviewer_profile public.profiles%ROWTYPE;
BEGIN
  IF OLD.status <> 'submitted' OR NEW.status NOT IN ('approved', 'returned') THEN
    RETURN NEW;
  END IF;

  SELECT * INTO reviewer_profile
    FROM public.profiles
   WHERE id = NEW.reviewed_by;

  INSERT INTO public.private_shared_plan_review_history(
    plan_id, decision, reviewer_id, reviewer_name, reviewer_profession, note, reviewed_at
  ) VALUES (
    NEW.id,
    CASE NEW.status WHEN 'approved' THEN 'approve' ELSE 'return' END,
    NEW.reviewed_by,
    coalesce(nullif(trim(reviewer_profile.full_name), ''), 'איש/אשת צוות'),
    coalesce(nullif(trim(reviewer_profile.profession), ''), 'לא צוין'),
    nullif(trim(coalesce(NEW.review_note, '')), ''),
    coalesce(NEW.reviewed_at, now())
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER private_shared_plan_review_history_after_update
AFTER UPDATE OF status ON public.private_shared_plans
FOR EACH ROW
WHEN (OLD.status = 'submitted' AND NEW.status IN ('approved', 'returned'))
EXECUTE FUNCTION public.record_private_shared_plan_review();

-- Preserve the latest existing review for plans that were already reviewed
-- before this audit trail was introduced.
INSERT INTO public.private_shared_plan_review_history(
  plan_id, decision, reviewer_id, reviewer_name, reviewer_profession, note, reviewed_at
)
SELECT
  plan.id,
  CASE plan.status WHEN 'approved' THEN 'approve' ELSE 'return' END,
  plan.reviewed_by,
  coalesce(nullif(trim(profile.full_name), ''), 'איש/אשת צוות'),
  coalesce(nullif(trim(profile.profession), ''), 'לא צוין'),
  nullif(trim(coalesce(plan.review_note, '')), ''),
  plan.reviewed_at
FROM public.private_shared_plans plan
LEFT JOIN public.profiles profile ON profile.id = plan.reviewed_by
WHERE plan.status IN ('approved', 'returned')
  AND plan.reviewed_by IS NOT NULL
  AND plan.reviewed_at IS NOT NULL;
