-- Keep AI-generated organization IEP output separate from active plans.
-- The API verifies organization membership and child assignment before using
-- the service role; browser clients receive no direct table access.
CREATE TABLE IF NOT EXISTS public.school_clinic_iep_ai_drafts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ai_job_id UUID NOT NULL UNIQUE
    REFERENCES public.ai_generation_jobs(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL
    REFERENCES public.organizations(id) ON DELETE CASCADE,
  child_id UUID NOT NULL
    REFERENCES public.school_clinic_children(id) ON DELETE CASCADE,
  created_by UUID NOT NULL
    REFERENCES auth.users(id) ON DELETE CASCADE,
  source_profile_id UUID
    REFERENCES public.school_clinic_child_profiles(id) ON DELETE SET NULL,
  source_profession TEXT NOT NULL,
  school_year TEXT NOT NULL CHECK (length(trim(school_year)) > 0),
  period TEXT NOT NULL CHECK (period IN ('beginning', 'mid', 'end')),
  content JSONB NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE CHECK (is_active = FALSE),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS school_clinic_iep_ai_drafts_owner_idx
  ON public.school_clinic_iep_ai_drafts(organization_id, child_id, created_by, created_at DESC);

ALTER TABLE public.school_clinic_iep_ai_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.school_clinic_iep_ai_drafts FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.school_clinic_iep_ai_drafts TO service_role;
