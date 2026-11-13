CREATE TABLE public.organization_ecological_document_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  child_id UUID NOT NULL REFERENCES public.school_clinic_children(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES public.organization_ecological_plans(id) ON DELETE CASCADE,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'sent', 'failed', 'expired', 'revoked', 'redeemed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  token_version INTEGER NOT NULL DEFAULT 1 CHECK (token_version >= 1),
  token_hash TEXT NOT NULL UNIQUE CHECK (length(token_hash) = 64),
  token_expires_at TIMESTAMPTZ NOT NULL,
  redeemed_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  next_attempt_at TIMESTAMPTZ DEFAULT now(),
  last_error TEXT,
  provider_message_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (plan_id, therapist_id)
);

CREATE INDEX organization_ecological_deliveries_due_idx
  ON public.organization_ecological_document_deliveries (status, next_attempt_at)
  WHERE status = 'pending';
CREATE INDEX organization_ecological_deliveries_scope_idx
  ON public.organization_ecological_document_deliveries
    (organization_id, child_id, therapist_id, created_at DESC);

ALTER TABLE public.organization_ecological_document_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.organization_ecological_document_deliveries FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.organization_ecological_document_deliveries TO service_role;

CREATE FUNCTION public.validate_organization_ecological_document_delivery()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF lower(NEW.recipient_email) <> lower(COALESCE((
    SELECT email FROM auth.users WHERE id = NEW.therapist_id
  ), '')) THEN
    RAISE EXCEPTION 'ecological delivery recipient must match the manager account';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.organization_id <> OLD.organization_id
      OR NEW.child_id <> OLD.child_id
      OR NEW.plan_id <> OLD.plan_id
      OR NEW.therapist_id <> OLD.therapist_id
    THEN
      RAISE EXCEPTION 'ecological delivery identity is immutable';
    END IF;
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.school_clinic_children
    WHERE id = NEW.child_id AND organization_id = NEW.organization_id
  ) OR NOT EXISTS (
    SELECT 1 FROM public.organization_ecological_plans
    WHERE id = NEW.plan_id
      AND organization_id = NEW.organization_id
      AND child_id = NEW.child_id
      AND status = 'final'
  ) OR NOT EXISTS (
    SELECT 1 FROM public.organization_memberships
    WHERE organization_id = NEW.organization_id
      AND user_id = NEW.therapist_id
      AND status = 'approved'
      AND organization_role = 'manager'
  ) THEN
    RAISE EXCEPTION 'ecological delivery must reference an approved manager and final plan';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.validate_organization_ecological_document_delivery()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER organization_ecological_document_delivery_validate
  BEFORE INSERT OR UPDATE ON public.organization_ecological_document_deliveries
  FOR EACH ROW EXECUTE FUNCTION public.validate_organization_ecological_document_delivery();

CREATE FUNCTION public.consume_organization_ecological_document_delivery(
  p_delivery_id UUID,
  p_token_hash TEXT,
  p_user_id UUID,
  p_user_email TEXT
)
RETURNS TABLE (plan JSONB)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  delivery public.organization_ecological_document_deliveries%ROWTYPE;
  plan_data JSONB;
BEGIN
  SELECT * INTO delivery
    FROM public.organization_ecological_document_deliveries
   WHERE id = p_delivery_id
   FOR UPDATE;

  IF NOT FOUND
    OR delivery.token_hash <> p_token_hash
    OR delivery.therapist_id <> p_user_id
    OR lower(delivery.recipient_email) <> lower(COALESCE(p_user_email, ''))
    OR delivery.status <> 'sent'
    OR delivery.redeemed_at IS NOT NULL
    OR delivery.token_expires_at <= now()
  THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.organizations
     WHERE id = delivery.organization_id
       AND NOT clinic_deletion_in_progress
  ) OR NOT EXISTS (
    SELECT 1
      FROM public.organization_memberships
     WHERE organization_id = delivery.organization_id
       AND user_id = p_user_id
       AND status = 'approved'
       AND organization_role = 'manager'
  ) OR NOT EXISTS (
    SELECT 1
      FROM public.school_clinic_children
     WHERE id = delivery.child_id
       AND organization_id = delivery.organization_id
  )
  THEN
    RETURN;
  END IF;

  SELECT to_jsonb(saved_plan) INTO plan_data
    FROM public.organization_ecological_plans AS saved_plan
   WHERE saved_plan.id = delivery.plan_id
     AND saved_plan.organization_id = delivery.organization_id
     AND saved_plan.child_id = delivery.child_id
     AND saved_plan.status = 'final';
  IF plan_data IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.organization_ecological_document_deliveries
     SET redeemed_at = now(), status = 'redeemed', updated_at = now()
   WHERE id = delivery.id
     AND status = 'sent'
     AND redeemed_at IS NULL;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  RETURN QUERY SELECT plan_data;
END;
$$;
REVOKE ALL ON FUNCTION public.consume_organization_ecological_document_delivery(UUID, TEXT, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_organization_ecological_document_delivery(UUID, TEXT, UUID, TEXT)
  TO service_role;

NOTIFY pgrst, 'reload schema';
