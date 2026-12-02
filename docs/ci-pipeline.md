# צינור בדיקות CI

## מה נבדק אוטומטית

בכל Pull Request ובכל push לענף `main`, GitHub Actions מתקין את התלויות עם
`pnpm install --frozen-lockfile`, מריץ בדיקת טיפוסים לכל סביבת העבודה, ובודק את:

- אפליקציית StepUp: בדיקות `pnpm --filter @workspace/stepup test`.
- ספריות ה-API שנוצרות מקובצי המקור.
- בדיקות היחידה של שרת ה-API באמצעות Vitest.
- בדיקות אפליקציית בית הספר והמרפאה, אם קיימות.

הצינור משתמש ב-Node.js 24, ב-pnpm 10.26.1 (לפי `packageManager` ב-`package.json`)
ובמטמון של pnpm. בדיקות ברירת המחדל אינן מקבלות סודות, אינן שולחות דוא״ל ואינן
קוראות או כותבות ל-Supabase. בדיקות AI חי מושבתות.

## בדיקות שאינן רצות בכל Pull Request

בדיקות `*.integration.test.ts` ו-`*.e2e.test.ts` מוחרגות מהרצת Vitest הרגילה
משום שהן דורשות Supabase או שירותים חיצוניים. למשל, בדיקת יצירת תוכנית שנתית
ב-AI אמיתי דורשת ספק AI, וחלק מבדיקות האינטגרציה יוצרות ומוחקות נתוני בדיקה.
בדיקות האינטגרציה וה-E2E האלה אינן נכללות ב-job הרגיל. בקבצים
`approved-clinical-goal-bank-migration.test.ts`,
`early-childhood-goal-bank-objectives.test.ts` ו-`session-preparations-route.test.ts`
יש גם מקטעי אינטגרציה נפרדים, שרצים רק עם הגדרות של פרויקט Supabase מבודד;
בדיקות היחידה שבאותם קבצים עדיין רצות ב-CI.

## הרצת בדיקות האינטגרציה

אפשר להפעיל ידנית את ה-workflow מתוך GitHub Actions ולבחור
`Run the isolated Supabase integration tests`. לפני כן יש להגדיר ב-GitHub
Secrets את:

- `SUPABASE_ACCESS_TOKEN` — גישה ל-Supabase Management API לצורך סנכרון הסכמה.
- `SUPABASE_TEST_URL`, `SUPABASE_TEST_ANON_KEY`,
  `SUPABASE_TEST_SERVICE_ROLE_KEY`, `SUPABASE_TEST_PROJECT_REF` — פרויקט בדיקה
  ייעודי ונפרד מהפרויקט של האפליקציה.
- `SUPABASE_PRODUCTION_URL` — כתובת הפרויקט של האפליקציה, כדי לוודא שפרויקט
  הבדיקה אינו אותו פרויקט.

ה-job הידני מסנכרן מיגרציות רק לפרויקט הבדיקה הייעודי, ואז מריץ רשימה מוגדרת
של בדיקות אינטגרציה המשתמשות בו. בדיקות AI חי ושליחת דוא״ל נשארות מושבתות גם
ב-job הזה. אין להגדיר בו פרטי התחברות של סביבת הייצור במקום פרטי פרויקט הבדיקה.

בדיקת ה-E2E השנתית מול ספק AI אמיתי היא job ידני נפרד, שמופעל רק אם בוחרים
`Run the synthetic annual-plan test against the real AI provider`. היא משתמשת
בנתוני בדיקה סינתטיים בלבד, אך פונה לספק AI ועשויה לצרוך שימוש מחויב. להפעלתה
יש להגדיר ב-GitHub Secrets את `AI_INTEGRATIONS_OPENAI_API_KEY` (ואת
`AI_INTEGRATIONS_OPENAI_BASE_URL` רק אם נדרש endpoint חלופי).
בדיקות AI אינטגרציה רחבות יותר, כגון `smart-content.integration.test.ts`,
אינן מופעלות אוטומטית כדי למנוע קריאות AI ועלויות בלתי צפויות.

אפשר להריץ את הבדיקות המקומיות כך:

```sh
pnpm run typecheck
pnpm --filter @workspace/stepup test
pnpm --filter @workspace/api-server exec node scripts/run-vitest.mjs \
  --exclude '**/*.integration.test.ts' \
  --exclude '**/*.e2e.test.ts'
pnpm --filter @workspace/stepup-school-clinic test
```
