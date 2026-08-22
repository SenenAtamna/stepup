-- Durable AI generation jobs + in-app notifications.
-- Persist the therapist request before the model runs so a restart, refresh,
-- or AI outage cannot lose the answers/choices.

CREATE TABLE IF NOT EXISTS public.ai_generation_jobs (
  id UUID PRIMARY KEY,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  child_id UUID REFERENCES public.children(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  dedupe_key TEXT NOT NULL,
  request JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  stage TEXT NOT NULL DEFAULT 'queued',
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  error_code TEXT,
  error_message TEXT,
  result JSONB,
  report_id UUID,
  used_fallback BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  started_at TIMESTAMP WITH TIME ZONE,
  finished_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX IF NOT EXISTS ai_generation_jobs_therapist_idx
  ON public.ai_generation_jobs (therapist_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_generation_jobs_dedupe_idx
  ON public.ai_generation_jobs (dedupe_key, status);
CREATE INDEX IF NOT EXISTS ai_generation_jobs_status_idx
  ON public.ai_generation_jobs (status, updated_at);

CREATE TABLE IF NOT EXISTS public.generation_notifications (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  job_id UUID REFERENCES public.ai_generation_jobs(id) ON DELETE CASCADE,
  child_id UUID REFERENCES public.children(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  href TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS generation_notifications_therapist_idx
  ON public.generation_notifications (therapist_id, is_read, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ai_generation_jobs TO service_role;
GRANT SELECT, UPDATE ON TABLE public.ai_generation_jobs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.generation_notifications TO service_role;
GRANT SELECT, UPDATE ON TABLE public.generation_notifications TO authenticated;

ALTER TABLE public.ai_generation_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generation_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "generation_jobs_select_own" ON public.ai_generation_jobs;
CREATE POLICY "generation_jobs_select_own" ON public.ai_generation_jobs
FOR SELECT TO authenticated
USING (therapist_id = auth.uid());

DROP POLICY IF EXISTS "generation_jobs_update_own" ON public.ai_generation_jobs;
CREATE POLICY "generation_jobs_update_own" ON public.ai_generation_jobs
FOR UPDATE TO authenticated
USING (therapist_id = auth.uid())
WITH CHECK (therapist_id = auth.uid());

DROP POLICY IF EXISTS "generation_notifications_select_own" ON public.generation_notifications;
CREATE POLICY "generation_notifications_select_own" ON public.generation_notifications
FOR SELECT TO authenticated
USING (therapist_id = auth.uid());

DROP POLICY IF EXISTS "generation_notifications_update_own" ON public.generation_notifications;
CREATE POLICY "generation_notifications_update_own" ON public.generation_notifications
FOR UPDATE TO authenticated
USING (therapist_id = auth.uid())
WITH CHECK (therapist_id = auth.uid());
