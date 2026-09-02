-- Keep the therapist's optional baseline observation separate from the
-- general child background so it can be reused when building an IEP.
ALTER TABLE public.children
  ADD COLUMN IF NOT EXISTS initial_observation TEXT;