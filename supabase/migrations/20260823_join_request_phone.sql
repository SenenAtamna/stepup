-- Required phone on therapist join requests, stored on the profile after approval.

ALTER TABLE public.join_requests ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone TEXT;
