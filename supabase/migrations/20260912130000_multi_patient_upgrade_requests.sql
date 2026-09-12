-- Multi-patient expansion requests are manually reviewed by an administrator.
-- This queue is not a checkout, recurring billing agreement, invoice, refund,
-- or webhook.
CREATE TABLE IF NOT EXISTS public.multi_patient_upgrade_requests (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL CHECK (plan IN ('monthly', 'annual')),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'resolved')),
  current_subscription_status TEXT NOT NULL DEFAULT 'free',
  current_subscription_expires_at TIMESTAMP WITH TIME ZONE,
  current_payment_exempt BOOLEAN NOT NULL DEFAULT false,
  current_is_admin BOOLEAN NOT NULL DEFAULT false,
  current_payment_status TEXT NOT NULL DEFAULT 'unpaid',
  admin_notes TEXT,
  reviewed_at TIMESTAMP WITH TIME ZONE,
  reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS one_pending_multi_patient_request_per_therapist
  ON public.multi_patient_upgrade_requests (therapist_id)
  WHERE status = 'pending';

GRANT SELECT, INSERT ON TABLE public.multi_patient_upgrade_requests TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.multi_patient_upgrade_requests TO service_role;

ALTER TABLE public.multi_patient_upgrade_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "multi_patient_requests_select_policy"
  ON public.multi_patient_upgrade_requests;
CREATE POLICY "multi_patient_requests_select_policy"
  ON public.multi_patient_upgrade_requests
  FOR SELECT TO authenticated
  USING (
    therapist_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.profiles
      WHERE profiles.id = auth.uid() AND profiles.is_admin = true
    )
  );

DROP POLICY IF EXISTS "multi_patient_requests_insert_policy"
  ON public.multi_patient_upgrade_requests;
CREATE POLICY "multi_patient_requests_insert_policy"
  ON public.multi_patient_upgrade_requests
  FOR INSERT TO authenticated
  WITH CHECK (therapist_id = auth.uid());

DROP POLICY IF EXISTS "multi_patient_requests_update_policy"
  ON public.multi_patient_upgrade_requests;
CREATE POLICY "multi_patient_requests_update_policy"
  ON public.multi_patient_upgrade_requests
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles
      WHERE profiles.id = auth.uid() AND profiles.is_admin = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.profiles
      WHERE profiles.id = auth.uid() AND profiles.is_admin = true
    )
  );

-- Decisions are immutable audit entries. Therapists cannot read or write this
-- table directly; the API reads it with the service role after admin checks.
CREATE TABLE IF NOT EXISTS public.multi_patient_upgrade_request_decision_history (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  request_id UUID NOT NULL
    REFERENCES public.multi_patient_upgrade_requests(id) ON DELETE CASCADE,
  acted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  acted_by_name TEXT,
  acted_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  prior_status TEXT NOT NULL
    CHECK (prior_status IN ('pending', 'approved', 'rejected', 'resolved')),
  new_status TEXT NOT NULL
    CHECK (new_status IN ('pending', 'approved', 'rejected', 'resolved')),
  admin_notes TEXT
);

CREATE INDEX IF NOT EXISTS multi_patient_upgrade_request_decision_history_request_idx
  ON public.multi_patient_upgrade_request_decision_history (request_id, acted_at, id);

GRANT SELECT ON TABLE public.multi_patient_upgrade_request_decision_history TO service_role;
ALTER TABLE public.multi_patient_upgrade_request_decision_history ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.admin_update_multi_patient_upgrade_request(
  p_request_id UUID,
  p_expected_status TEXT,
  p_new_status TEXT,
  p_admin_notes TEXT,
  p_reviewed_by UUID
)
RETURNS TABLE (
  request_id UUID,
  outcome TEXT,
  prior_status TEXT,
  new_status TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_request public.multi_patient_upgrade_requests%ROWTYPE;
  v_actor_name TEXT;
BEGIN
  IF p_new_status NOT IN ('approved', 'rejected', 'resolved')
     OR p_expected_status NOT IN ('pending', 'approved', 'rejected') THEN
    RAISE EXCEPTION 'invalid multi-patient request transition'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = p_reviewed_by AND is_admin = true
  ) THEN
    RAISE EXCEPTION 'reviewer is not an admin'
      USING ERRCODE = '42501';
  END IF;

  IF NOT (
    (p_expected_status = 'pending' AND p_new_status IN ('approved', 'rejected'))
    OR (p_expected_status IN ('approved', 'rejected') AND p_new_status = 'resolved')
  ) THEN
    RAISE EXCEPTION 'invalid multi-patient request transition'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_request
  FROM public.multi_patient_upgrade_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT p_request_id, 'not_found', NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  IF v_request.status <> p_expected_status THEN
    RETURN QUERY SELECT v_request.id, 'conflict', v_request.status, v_request.status;
    RETURN;
  END IF;

  SELECT full_name
  INTO v_actor_name
  FROM public.profiles
  WHERE id = p_reviewed_by;

  UPDATE public.multi_patient_upgrade_requests
  SET status = p_new_status,
      admin_notes = p_admin_notes,
      reviewed_at = NOW(),
      reviewed_by = p_reviewed_by,
      updated_at = NOW()
  WHERE id = v_request.id;

  INSERT INTO public.multi_patient_upgrade_request_decision_history (
    request_id,
    acted_by,
    acted_by_name,
    prior_status,
    new_status,
    admin_notes
  )
  VALUES (
    v_request.id,
    p_reviewed_by,
    v_actor_name,
    p_expected_status,
    p_new_status,
    p_admin_notes
  );

  RETURN QUERY
    SELECT v_request.id, 'updated', p_expected_status, p_new_status;
END;
$$;

REVOKE ALL
  ON FUNCTION public.admin_update_multi_patient_upgrade_request(UUID, TEXT, TEXT, TEXT, UUID)
  FROM PUBLIC;
GRANT EXECUTE
  ON FUNCTION public.admin_update_multi_patient_upgrade_request(UUID, TEXT, TEXT, TEXT, UUID)
  TO service_role;