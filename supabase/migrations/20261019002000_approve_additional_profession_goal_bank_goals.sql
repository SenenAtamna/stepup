-- Add the clinically reviewed occupational-therapy, speech-language, and
-- special-education goals from the approved clinical-decision-engine sources.
-- The source activity goal text and numeric age bounds are preserved exactly.
-- Profession values use canonical StepUp goal-bank labels.
WITH approved_goals (profession, category, base_goal, age_min, age_max) AS (
  VALUES
    ('ריפוי בעיסוק', 'גרפומוטוריקה, עיצוב אותיות ואחיזה', 'ייצוב שורש כף היד באקסטנציה והפחתת לחץ מפצה', 4, 12),
    ('ריפוי בעיסוק', 'גרפומוטוריקה, עיצוב אותיות ואחיזה', 'מתן משוב סנסורי וחזותי לגבולות השורה והאות', 6, 12),
    ('ריפוי בעיסוק', 'גרפומוטוריקה, עיצוב אותיות ואחיזה', 'עידוד אחיזת שלוש אצבעות דינמית וויסות עוצמת הלחיצה', 4, 12),
    ('ריפוי בעיסוק', 'ויסות חושי ומוכנות לישיבה ולמידה', 'מתן קלט פרופריוצפטיבי עמוק להורדת עוררות וארגון מערכת העצבים', 4, 12),
    ('ריפוי בעיסוק', 'ויסות חושי ומוכנות לישיבה ולמידה', 'אפשרות לתנועה עדינה תוך כדי שמירה על קשב למורה', 4, 12),
    ('ריפוי בעיסוק', 'מוטוריקה עדינה, מניפולציה וגזירה', 'בניית כוח גזירה, הפרדת תנועת אגודל ושליטה בפתיחה-סגירה', 4, 8),
    ('ריפוי בעיסוק', 'מוטוריקה עדינה, מניפולציה וגזירה', 'חיזוק קשתות כף היד וקשת אגודל-אצבע (Web Space)', 4, 10),
    ('קלינאות תקשורת', 'היגוי, מובנות דיבור ומודעות פונולוגית', 'דיוק הפקת הפונמה ברמת צליל מבודד $\leftarrow$ הברה $\leftarrow$ מילה', 4, 10),
    ('קלינאות תקשורת', 'היגוי, מובנות דיבור ומודעות פונולוגית', 'הכללת ההיגוי המדויק בתוך משחק חווייתי ושילוב מודעות פונולוגית', 4, 8),
    ('קלינאות תקשורת', 'אוצר מילים, שליפה והגדרת מושגים', 'חיזוק אחסון המידע בלקסיקון המנטלי ושיפור מהירות השליפה', 6, 12),
    ('קלינאות תקשורת', 'אוצר מילים, שליפה והגדרת מושגים', 'לימוד אסטרטגיית הגדרה עצמית של מילים ללא תלות בשליפה מיידית', 5, 12),
    ('קלינאות תקשורת', 'תקשורת פרגמטית ותת"ח (לוחות ואייפד)', 'תרגול שלבי פנייה: הפניית קשב או גוף לפי נוחות הילד $\leftarrow$ פתיח $\leftarrow$ הקשבה לתגובה $\leftarrow$ תור הבא', 5, 12),
    ('קלינאות תקשורת', 'תקשורת פרגמטית ותת"ח (לוחות ואייפד)', 'יוזמה עצמאית לבקשת משחק/חטיף מול חברים לכיתה', 4, 12),
    ('חינוך מיוחד', 'תפקודים ניהוליים, התארגנות ויוזמת משימה (Initiation)', 'פירוק משימה מורכבת לשלבים ברורים: פתח ספר $\leftarrow$ מצא עמוד $\leftarrow$ קרא שאלה 1', 6, 12),
    ('חינוך מיוחד', 'תפקודים ניהוליים, התארגנות ויוזמת משימה (Initiation)', 'הדגמה קולית של תהליך החשיבה: ''איך אני יודע מה לחפש בשאלה?''', 6, 12),
    ('חינוך מיוחד', 'קריאה, פענוח והבנת הנקרא', 'הדגשת מילת השאלה בצבע מסוים ואיתור התשובה בטקסט באותו הצבע', 7, 12),
    ('חינוך מיוחד', 'קריאה, פענוח והבנת הנקרא', 'שיפור שטף הקריאה, הדיוק והביטחון העצמי', 6, 10)
)
INSERT INTO public.goal_bank (
  profession,
  category,
  base_goal,
  age_min,
  age_max
)
SELECT
  approved.profession,
  approved.category,
  approved.base_goal,
  approved.age_min,
  approved.age_max
FROM approved_goals AS approved
WHERE NOT EXISTS (
  SELECT 1
  FROM public.goal_bank AS existing
  WHERE existing.profession = approved.profession
    AND existing.category = approved.category
    AND existing.base_goal = approved.base_goal
    AND existing.age_min = approved.age_min
    AND existing.age_max = approved.age_max
);
