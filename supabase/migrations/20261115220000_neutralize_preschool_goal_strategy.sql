-- Replace one school-specific strategy label without altering the goal or objectives.
UPDATE public.goal_bank
SET strategies = (
  SELECT jsonb_agg(
    to_jsonb(
      CASE
        WHEN strategy.value = '"שיעורי חינוך רגשי"'::jsonb
          THEN 'פעילויות חינוך רגשי'
        ELSE strategy.value #>> '{}'
      END
    )
    ORDER BY strategy.ordinality
  )
  FROM jsonb_array_elements(strategies) WITH ORDINALITY AS strategy(value, ordinality)
)
WHERE profession = 'מחנך'
  AND category = 'social'
  AND base_goal = 'התמודדות רגשית בקבוצת עמיתים'
  AND strategies @> '["שיעורי חינוך רגשי"]'::jsonb;

DO $$
DECLARE matching_rows integer;
BEGIN
  SELECT count(*) INTO matching_rows
  FROM public.goal_bank
  WHERE profession = 'מחנך'
    AND category = 'social'
    AND base_goal = 'התמודדות רגשית בקבוצת עמיתים'
    AND strategies @> '["פעילויות חינוך רגשי"]'::jsonb
    AND NOT strategies @> '["שיעורי חינוך רגשי"]'::jsonb;

  IF matching_rows > 1 THEN
    RAISE EXCEPTION 'Expected at most one neutralized preschool strategy; found %', matching_rows;
  END IF;
END $$;
