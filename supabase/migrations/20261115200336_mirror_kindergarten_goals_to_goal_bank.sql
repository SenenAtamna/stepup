-- Preserve the approved kindergarten source records when mirroring them into the
-- shared goal bank. Kindergarten objectives are authored as strings with one
-- goal-level indicator; do not invent per-objective indicators.
ALTER TABLE public.goal_bank
  ADD COLUMN IF NOT EXISTS approved_source_json JSONB;

WITH approved_goals AS (
  SELECT goal
  FROM jsonb_array_elements($approved_kindergarten_goals$[
    {
      "id": "kt_goal_01",
      "profession": "kindergarten_teacher",
      "domain": "השתתפות במפגש ולמידה בקבוצה",
      "overarching_goal": "השתתפות במשחק, בקבוצה ובפעילויות הגן",
      "min_age": 3,
      "max_age": 6,
      "goal": "ישתתף במפגש קבוצתי קצר בגן תוך שימוש בתמיכה חזותית, ויישאר קשוב ומשתתף לאורך רצף הפעילות.",
      "objectives": [
        "יישב במקום המוסכם במעגל המפגש במשך 5–8 דקות עם תיווך חזותי.",
        "יגיב בהצבעה, במילה או בלוח בחירה לשאלה או לפעילות המוצגת במפגש."
      ],
      "indicators": "ב-4 מתוך 5 מפגשים בשבוע, יישאר במפגש במשך 7 דקות לפחות ויבצע 2 תגובות מותאמות לנושא.",
      "strategies": [
        "סדר יום חזותי",
        "מקום ישיבה קבוע בקצה המעגל",
        "חלוקת המפגש ליחידות קצרות",
        "הצגת אפשרויות תגובה חזותיות"
      ],
      "accommodations": [
        "כרטיס הפסקה נגיש",
        "התרעה מראש לפני מעבר לחלק הבא במפגש"
      ],
      "timeline": "עד הערכת אמצע שנה (ינואר 2027)"
    },
    {
      "id": "kt_goal_02",
      "profession": "kindergarten_teacher",
      "domain": "מעברים ושגרות יום-יום",
      "overarching_goal": "עצמאות בשגרות יום־יום ובמעברים",
      "min_age": 3,
      "max_age": 6,
      "goal": "יעבור בין פעילויות ושגרות הגן (מפגש, ארוחה, יצירה, חצר) לאחר הכנה חזותית, תוך שמירה על ויסות והיענות להנחיה.",
      "objectives": [
        "יסיים פעילות מועדפת לאחר הצגת שעון חול חזותי או התראה מראש של שתי דקות.",
        "ייגש לפעילות הבאה בעזרת לוח 'קודם–אחר כך' או כרטיס מעבר."
      ],
      "indicators": "ב-4 מתוך 5 מעברים יומיים, יתחיל את הפעילות הבאה בתוך 2 דקות מרגע ההתראה החזותית ללא התרחקות או מחאה.",
      "strategies": [
        "לוח 'קודם–אחר כך'",
        "שעון חול חזותי",
        "התראה מקדימה של שתי דקות",
        "מתן תפקיד אחראי במעבר"
      ],
      "accommodations": [
        "כרטיסיות רצף מצולמות בגובה הילד",
        "בחירה בין שתי דרכי מעבר"
      ],
      "timeline": "עד הערכת אמצע שנה (ינואר 2027)"
    },
    {
      "id": "kt_goal_03",
      "profession": "kindergarten_teacher",
      "domain": "תפקודים ניהוליים והתארגנות במשימה",
      "overarching_goal": "השתתפות במשחק, בקבוצה ובפעילויות הגן",
      "min_age": 3,
      "max_age": 6,
      "goal": "יבצע רצף פעילות מובנית (בסדנה, ביצירה או במשחקי שולחן) המפורקת לשלבים חזותיים ברורים.",
      "objectives": [
        "יבחר משחק או פעילות מתוך שתי אפשרויות מוצעות.",
        "ישלים רצף של 2–3 שלבי עבודה בעזרת כרטיסיית שלבים."
      ],
      "indicators": "ב-3 מתוך 4 פעילויות שולחן או יצירה בשבוע, ישלים רצף של 3 שלבים עם תיווך חזותי בלבד.",
      "strategies": [
        "פירוק משימה לשלבים קצרים",
        "כרטיסיית 'צעד ראשון' ורשימת שלבים חזותית",
        "הדגמה של שלב אחד בכל פעם"
      ],
      "accommodations": [
        "צמצום גירויים על שולחן הפעילות",
        "כלי יצירה ומשחק מותאמים ונגישים"
      ],
      "timeline": "עד הערכת אמצע שנה (ינואר 2027)"
    },
    {
      "id": "kt_goal_04",
      "profession": "kindergarten_teacher",
      "domain": "משחק חברתי ושיתוף עם בני גיל",
      "overarching_goal": "השתתפות במשחק, בקבוצה ובפעילויות הגן",
      "min_age": 3,
      "max_age": 6,
      "goal": "ישתתף במשחק משותף קצר עם בן גיל אחד או שניים במרחבי הגן ובחצר, תוך שמירה על תורות.",
      "objectives": [
        "ייענה להזמנה למשחק משותף (כגון מסילה, מטבח או גלגול כדור) למשך 3–5 דקות.",
        "ימתין לתורו במשחק מובנה בעזרת סימון חזותי ותיווך הגננת."
      ],
      "indicators": "ב-3 מתוך 4 הזדמנויות משחק חופשי או בחצר בשבוע, ישתתף במשחק תורות עם בן גיל למשך 4 דקות רצופות.",
      "strategies": [
        "תיווך משחק בקבוצה קטנה",
        "הגדרת תפקידים ברורים במשחק",
        "מודל קצר של פעולה ותגובה"
      ],
      "accommodations": [
        "כרטיס תור חזותי",
        "בחירת שותף למשחק בפינה שקטה בגן"
      ],
      "timeline": "עד הערכת אמצע שנה (ינואר 2027)"
    },
    {
      "id": "kt_goal_05",
      "profession": "kindergarten_teacher",
      "domain": "עצמאות בשגרות אישיות (ארוחה ושירותים)",
      "overarching_goal": "עצמאות בשגרות יום־יום ובמעברים",
      "min_age": 3,
      "max_age": 6,
      "goal": "יבצע באופן עצמאי שלבים מרכזיים בשגרות הארוחה, שטיפת הידיים והתארגנות אישית בגן.",
      "objectives": [
        "יפתח את קופסת האוכל, יאכל וישתה ויאסוף את כליו בסיום הארוחה.",
        "ישלים את רצף שטיפת הידיים וניגובן בעזרת רצף תמונות בפינת השירותים."
      ],
      "indicators": "ב-4 מתוך 5 ימי גן, ישלים את שגרת שטיפת הידיים והארוחה תוך היעזרות ברמז חזותי לכל היותר.",
      "strategies": [
        "רצף תמונות קבוע בגובה הילד",
        "עידוד וחיזוק תיאורי על יוזמה עצמאית",
        "מתן זמן תגובה ללא האצה"
      ],
      "accommodations": [
        "כלים נגישים ומסומנים",
        "סדר קבוע של החפצים האישיים במגירה ובשולחן האוכל"
      ],
      "timeline": "עד הערכת אמצע שנה (ינואר 2027)"
    },
    {
      "id": "kt_goal_06",
      "profession": "kindergarten_teacher",
      "domain": "תקשורת תפקודית ובקשת עזרה או הפסקה",
      "overarching_goal": "תקשורת תפקודית ובקשת עזרה באופן עצמאי",
      "min_age": 3,
      "max_age": 6,
      "goal": "יביע צורך, בחירה, בקשת עזרה או בקשת הפסקה מול צוות הגן באמצעות מילה, מחווה או תמונה.",
      "objectives": [
        "ישתמש בכרטיס הפסקה או במחווה מוסכמת כאשר חש עומס רעש או תסכול.",
        "יבקש פריט מועדף או עזרה בפתיחת משחק באמצעות לוח בחירה או צירוף מילים."
      ],
      "indicators": "ב-4 מתוך 5 מצבי קושי או עומס בשבוע, יביע בקשת עזרה או הפסקה בדרך מוסכמת לפני התפרצות או התרחקות.",
      "strategies": [
        "זמינות מתמדת של לוח בחירה וכרטיס הפסקה",
        "השהיה ומתן זמן תגובה מכוון",
        "שיום רגשי ניטרלי והיענות מיידית לבקשה"
      ],
      "accommodations": [
        "הגדרת 'פינה שקטה' מוסכמת במרחב הגן",
        "צמצום עומס מילולי בזמן הצפה"
      ],
      "timeline": "עד הערכת אמצע שנה (ינואר 2027)"
    },
    {
      "id": "kt_goal_07",
      "profession": "kindergarten_teacher",
      "domain": "התאמה והכללת מיומנויות לסביבות חדשות",
      "overarching_goal": "ויסות והבעת צרכים במצבי שינוי ועומס",
      "min_age": 3,
      "max_age": 6,
      "goal": "יסתגל לפעילויות לא שגרתיות בגן (ימי הולדת, חגים, טיול או שינוי בסדר היום) בעזרת הכנה חזותית.",
      "objectives": [
        "יצפה ברצף התמונות של הפעילות המיוחדת לפני תחילתה.",
        "ייעזר במבוגר מוכר ובאפשרות בחירה כדי לחזור לפעילות לאחר הפסקה קצרה."
      ],
      "indicators": "ב-3 מתוך 4 אירועים או שינויים בסדר היום בחודש, ישתתף בחלק מהפעילות לאחר הכנה חזותית מוקדמת.",
      "strategies": [
        "הצגת סיפור חברתי או רצף תמונות בבוקר האירוע",
        "שמירה על עוגן מוכר (חפץ או מבוגר מלווה)",
        "אפשרות יציאה וחזרה מדורגת"
      ],
      "accommodations": [
        "אוזניות מפחיתות רעש באירועים רועשים",
        "מקום ישיבה מוגדר בצד המרחב"
      ],
      "timeline": "עד סוף שנת הלימודים 2026–2027"
    }
  ]$approved_kindergarten_goals$::jsonb) AS source(goal)
)
INSERT INTO public.goal_bank (
  profession,
  category,
  category_he,
  base_goal,
  goal_he,
  short_term_objectives,
  indicators,
  strategies,
  age_min,
  age_max,
  approved_source_json
)
SELECT
  'גננת',
  goal->>'domain',
  goal->>'domain',
  goal->>'goal',
  goal->>'goal',
  goal->'objectives',
  jsonb_build_array(goal->>'indicators'),
  goal->'strategies',
  (goal->>'min_age')::integer,
  (goal->>'max_age')::integer,
  jsonb_build_object(
    'schema_version', 1,
    'profession_key', 'kindergarten_teacher',
    'age_min', 3,
    'age_max', 6,
    'setting_types', jsonb_build_array(
      'special_ed_kindergarten',
      'rehabilitative_daycare',
      'mainstream_personal_eligibility',
      'mainstream_institutional_inclusion'
    ),
    'source', 'approved_clinical_goal_bank_and_special_ed_kindergarten_guidelines',
    'goal', goal
  )
FROM approved_goals
WHERE NOT EXISTS (
  SELECT 1
  FROM public.goal_bank AS existing
  WHERE existing.profession IN ('גננת', 'kindergarten_teacher')
    AND existing.category = goal->>'domain'
    AND existing.base_goal = goal->>'goal'
    AND existing.age_min = (goal->>'min_age')::integer
    AND existing.age_max = (goal->>'max_age')::integer
);
