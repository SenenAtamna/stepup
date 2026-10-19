-- Correct the SQL-escaped source text in the ABA momentum goal seed.
-- The approved JSON source contains one literal backslash in the LaTeX token.
UPDATE public.goal_bank
SET base_goal =
  'יצירת מומנטום חיובי (3 בקשות קלות ומהנות $'
  || chr(92)
  || 'leftarrow$ בקשת המטרה הקשה)'
WHERE profession = 'מנתח/ת התנהגות'
  AND category = 'היענות להוראות ומעברים חלקים בסדר היום'
  AND base_goal =
    'יצירת מומנטום חיובי (3 בקשות קלות ומהנות $'
    || chr(92)
    || chr(92)
    || 'leftarrow$ בקשת המטרה הקשה)';
