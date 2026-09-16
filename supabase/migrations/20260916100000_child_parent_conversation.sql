-- Keep the optional parent conversation separate from observations and sessions.
ALTER TABLE public.children
  ADD COLUMN IF NOT EXISTS parent_conversation_date DATE,
  ADD COLUMN IF NOT EXISTS parent_conversation_method TEXT,
  ADD COLUMN IF NOT EXISTS parent_conversation_notes TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'children_parent_conversation_method_check'
      AND conrelid = 'public.children'::regclass
  ) THEN
    ALTER TABLE public.children
      ADD CONSTRAINT children_parent_conversation_method_check
      CHECK (
        parent_conversation_method IS NULL
        OR parent_conversation_method IN ('in_person', 'phone')
      );
  END IF;
END
$$;