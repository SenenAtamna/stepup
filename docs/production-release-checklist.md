# צ׳קליסט תפעולי לפני פריסת StepUp

הצ׳קליסט מרכז בדיקות לפני פרסום ואחריו. הוא אינו מבצע deploy, אינו מוכיח
שהגדרות קיימות בפרויקט החי, ואינו מחליף אישור של בעל/ת השירות.

## משתני סביבה לפרודקשן

דוגמאות בטבלה הן תבניות כלליות בלבד. אין להדביק ערכי סוד בקוד או במסמך;
מגדירים אותם ב-Replit Secrets או במקום המתאים. ערכי `VITE_*` נכללים ב-build
בדפדפן ולכן אינם סודות server-side. מפתח הלקוח של Supabase חייב להיות מוגן
באמצעות Auth, הרשאות ו-RLS.

| שם | חובה | שימוש | דוגמה כללית ללא סוד |
| --- | --- | --- | --- |
| `PORT` | כן | פורט API שמסופק על ידי סביבת הריצה | `<runtime-managed>` |
| `NODE_ENV` | מומלץ להגדיר | בחירת התנהגות production; ודאו שהערך הוא `production` בפריסה | `production` |
| `DATABASE_URL` | כן | חיבור PostgreSQL של API health/metrics, לא מאגר היישום העיקרי | `postgresql://<user>:<password>@<host>:5432/<db>` |
| `VITE_SUPABASE_URL` | כן | כתובת פרויקט Supabase ל-Web ול-API | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | כן | מפתח client/publishable לשימוש משתמשים | `<Supabase publishable key>` |
| `SUPABASE_SERVICE_ROLE_KEY` | כן לפעולות API מורשות | פעולות שירות בשרת בלבד; אסור לחשוף לדפדפן או ללוג | `<set in Replit Secrets>` |
| `SESSION_SECRET` | כן לקישורים חתומים/הסרה | חתימה ואימות של קישורי מסירה/ביטול | `<random secret, 32+ characters>` |
| `APP_PUBLIC_URL` | כן לדיוור וקישורים production | origin הקנוני של האפליקציה | `https://app.example.invalid` |
| `APP_URL` | לא | fallback ישן ל-`APP_PUBLIC_URL`; העדיפו להגדיר את המשתנה החדש | `https://app.example.invalid` |
| `ALLOWED_ORIGINS` | כן ל-Web cross-origin בפרודקשן | רשימת HTTP(S) origins מופרדת בפסיקים; origin בלבד | `https://app.example.invalid` |
| `TRUST_PROXY_HOPS` | לא | מספר proxies מהימנים; ברירת מחדל 1, ערכים מותרים 0–2 | `1` |
| `SCHEDULER_CRON_SECRET` | כן אם מפעילים Cron | סוד ל-`POST /api/internal/run-scheduled-jobs` | `<random secret stored in both secret stores>` |
| `AI_INTEGRATIONS_OPENAI_API_KEY` | כן אם תכונות AI פעילות | credential לאינטגרציית AI מנוהלת | `<set through Replit AI Integration/Secrets>` |
| `AI_INTEGRATIONS_OPENAI_BASE_URL` | לא | endpoint חלופי לאינטגרציית AI, רק אם נדרש | `<provider endpoint>` |
| `AI_INTEGRATIONS_OPENAI_FAST_MODEL` | לא | override למודל מהיר | `<approved model name>` |
| `AI_INTEGRATIONS_OPENAI_QUALITY_MODEL` | לא | override למודל איכות | `<approved model name>` |
| `AI_DAILY_TOKEN_CAP` | לא | תקרת שימוש יומית למשתמש; ברירת מחדל 250,000 | `250000` |
| `AI_MONTHLY_TOKEN_CAP` | לא | תקרת שימוש חודשית למשתמש; ברירת מחדל 2,000,000 | `2000000` |
| `AI_USAGE_TIME_ZONE` | לא | אזור זמן לחישוב חלונות שימוש; ברירת מחדל `Asia/Jerusalem` | `Asia/Jerusalem` |
| `MAIL_FROM` | כן אם דוא״ל מופעל | זהות השולח ב-Resend דרך Replit Connectors | `StepUp <noreply@example.invalid>` |
| `ADMIN_NOTIFICATION_EMAIL` | לא | יעד הודעות מנהל מערכת, אם מוגדר | `ops@example.invalid` |
| `AUTH_BAN_SYNC_PRODUCTION_APPROVED` | רק אם sync מאושר במפורש | guard שמונע הפעלת סנכרון auth-ban בפרודקשן ללא אישור | `true` רק לאחר אישור תפעולי |
| `SENTRY_DSN` | לא | הפעלת ניטור שגיאות מסונן | `<DSN from Sentry>` |
| `METRICS_BEARER_TOKEN` | לא | הגנת endpoint של metrics כאשר צורכים אותו | `<random token in secret store>` |
| `META_CAPI_ACCESS_TOKEN` | לא | Meta Conversions API למסלולים ציבוריים ובהסכמה | `<token in Replit Secrets>` |
| `DAILY_BRIEFING_SEND_HOUR` | לא | שעת שליחת תקציר באזור `Asia/Jerusalem`, בין 0 ל-23 | `8` |
| `VITE_GOOGLE_CLIENT_ID` | לא | התחברות Google לתכונת Drive | `<OAuth client ID>` |
| `VITE_GOOGLE_API_KEY` | לא | Google API לתכונת Drive; יש להגביל origins ו-APIs | `<restricted Google API key>` |

`MAIL_FROM` ו-`APP_PUBLIC_URL` נדרשים לתכונות דוא״ל/קישור גם אם השרת מסוגל
לעלות בלעדיהן. `ALLOWED_ORIGINS` חסר בפרודקשן פירושו שאין origin דפדפן
מורשה. `TRUST_PROXY_HOPS` חייב להתאים לשרשרת ה-proxy בפועל; אין לשנותו בלי
אימות. `SCHEDULER_CRON_SECRET` צריך להיות מוגדר ב-Replit ובשירות ה-Cron לפני
הפעלת תזמון.

### משתני CI ובדיקה — לא להעביר ל-production

`SUPABASE_ACCESS_TOKEN`, `SUPABASE_TEST_URL`, `SUPABASE_TEST_PROJECT_REF`,
`SUPABASE_TEST_ANON_KEY`, `SUPABASE_TEST_SERVICE_ROLE_KEY`,
`SUPABASE_PRODUCTION_URL` ו-`RUN_ANNUAL_WORK_PLAN_REAL_AI_E2E` מיועדים
ל-workflows ייעודיים. יש להפרידם מסודות production. בדיקות integration
כותבות רק לפרויקט בדיקה מבודד; אין להשתמש בפרטי production במקום ערכי test.

משתני פיתוח/בדיקה נוספים שמופיעים בתצורת הפרויקט:

| שם | שימוש וגבול |
| --- | --- |
| `DISABLE_DEV_STARTUP_SIDE_EFFECTS` | שליטה בתחזוקה/התאוששות בעת פיתוח; אינו תחליף לאישור production. |
| `EMAIL_DELIVERY_DISABLED` | חסימת מיילים בבדיקות או פיתוח מבוקר. |
| `EMAIL_DELIVERY_TEST_MODE` | הפעלת מצב בדיקת דוא״ל מקומי מוגן; אין להשתמש בפרודקשן. |
| `EMAIL_DELIVERY_CAPTURE_FILE` | קובץ capture מקומי ל-browser smoke; אין להגדיר נתיב אישי/רגיש בפרודקשן. |
| `AI_LIVE_TESTS_DISABLED` | מניעת קריאות AI חיות במהלך בדיקות. |
| `STEPUP_PRODUCTION_URL` | יעד smoke של analytics ב-release gate; משתנה CI, לא ערך runtime של אפליקציה. |

## מיגרציות ובדיקת סדר

במאגר נמצאות 86 מיגרציות SQL. הקבצים הבאים הם המקטע האחרון לפי סדר שמות
הקבצים שנמצא בעת כתיבת הצ׳קליסט; נוכחות קובץ אינה הוכחה שהמיגרציה הוחלה
בסביבת היעד:

1. `20261115120000_approve_early_childhood_goal_bank_objectives.sql`
2. `20261115200336_mirror_kindergarten_goals_to_goal_bank.sql`
3. `20261115210000_expand_early_childhood_goal_bank_ages_3_6.sql`
4. `20261115220000_neutralize_preschool_goal_strategy.sql`
5. `20261119100000_child_active_tracks_and_plan_archives.sql`
6. `20261119120000_school_clinic_active_goal_pool.sql`
7. `20261120160728_admin_email_campaign_safety.sql`
8. `20261120160746_admin_email_campaign_history_subject.sql`
9. `20261120160750_admin_email_campaign_failure_counts.sql`
10. `20261120190000_admin_email_campaign_drafts.sql`
11. `20261121150000_pricing_and_institutional_licenses.sql`
12. `20261123100000_private_shared_plans.sql`
13. `20261123110000_private_shared_plan_conflict_state.sql`
14. `20261123120000_private_shared_plan_invitation_decline.sql`
15. `20261124100000_calendar_event_session_links.sql`
16. `20261124100000_guard_organization_calendar_event_links.sql`
17. `20261124103000_guard_linked_calendar_event_identity.sql`
18. `20261124110000_admin_email_campaign_global_claim_lock.sql`
19. `20261124120000_private_shared_plan_review_history.sql`
20. `20261128100000_unified_adaptive_session_log.sql`
21. `20261129100000_school_clinic_iep_ai_drafts.sql`
22. `20261130120000_admin_email_scheduled_campaigns.sql`
23. `20261202120000_single_profession_from_profile.sql`
24. `20261202140000_managed_organization_classes.sql`
25. `20261204100000_ai_usage_cap_overrides.sql`
26. `20261205100000_system_message_therapist_access.sql`
27. `20261206100000_home_practice_links.sql`

לפני פרסום:

- [ ] להשוות את כל `supabase/migrations/*.sql` למצב migration history של פרויקט
  היעד באמצעות כלי migration מורשה; לבדוק גם קבצים ישנים יותר מהרשימה לעיל.
- [ ] לא לשנות migration שכבר נרשם; לתקן drift באמצעות migration חדש קדימה.
- [ ] לא להניח שסנכרון/בדיקה מול פרויקט test מעדכנים את production.
- [ ] לוודא dependencies וסדר, לבדוק review/backup/rollback plan, ולהחיל רק
  בסביבה הנכונה במסגרת אישור deployment נפרד.
- [ ] לאחר שינוי schema, לוודא grants, RLS, Storage policies ו-schema cache
  לפי נוהל מאושר. אין להריץ SQL או migration כחלק מהצ׳קליסט הזה.

## חיבור Cron חיצוני

הפריסה היא Autoscale ולכן `setInterval` לבדו אינו מבטיח הרצה בזמן שהשרת
אינו פעיל. השתמשו ב-Replit Scheduled Deployment או בשירות Cron מאושר.

1. צרו `SCHEDULER_CRON_SECRET` חזק של 32 תווים לפחות ב-Replit Secrets
   ובכספת שירות התזמון.
2. תזמנו `POST` ללא `Origin` לכתובת production בפועל:
   `https://<production-origin>/api/internal/run-scheduled-jobs`
3. שלחו בכותרת `x-scheduler-secret` את הערך מתוך כספת ה-Cron בלבד.
4. קצב מומלץ לפי `docs/scheduler-cron-setup.md`: כל חמש דקות, באזור הזמן
   `Asia/Jerusalem`. בדקו סטטוסי תגובה ומונים בלבד; אל תכניסו token ללוג.
5. בדקו שאין כפילויות בעזרת מנגנוני claim/idempotency שכבר קיימים; אל תפעילו
   Cron חדש במקביל בלי לוודא שהוא משתמש באותו endpoint וסוד.

## בדיקות לפני פרסום

- [ ] סקירת PR/changes: אין סודות, נתוני ילדים, לוגי PII, API paths ששונו בלי
  תיאום, או שינוי לא מכוון בהרשאות/הפרדת מקצועות.
- [ ] `pnpm install --frozen-lockfile`, `pnpm run lint`,
  `pnpm run typecheck`, בדיקות StepUp, API offline, school/clinic ובדיקות
  מסמכים רלוונטיות.
- [ ] בדיקת migrations ו-RLS מול פרויקט test מבודד; לא להשתמש ב-production
  credentials בבדיקות.
- [ ] לוודא `ALLOWED_ORIGINS`, `TRUST_PROXY_HOPS`, `APP_PUBLIC_URL`,
  `SESSION_SECRET`, AI/email providers, `SCHEDULER_CRON_SECRET` וכל ערך
  תכונתי נדרש. אין להדפיס ערכים לצורך בדיקה.
- [ ] לבדוק קישור Cron מורשה ושגוי בלי לחשוף את הסוד.
- [ ] לאמת תקינות דף הבית, Auth, מסכי מטפל, הרשאות מנהל/ארגון וטעינת Web
  ו-Mobile; לוודא שמסלול Public אינו חושף דף פנימי.
- [ ] לתאם גיבוי, חלון שינוי, בעל/ת תפקיד, תוכנית rollback והודעות נדרשות.
- [ ] לקבל אישור deployment מהאחראים לפני פרסום. המסמך אינו לוחץ Republish.

## בדיקות עשן מיד אחרי פרסום

השתמשו בחשבונות ובתיקי בדיקה מורשים; אל תבצעו פעולות קליניות על נתוני מטופל
אמיתיים לצורך smoke test.

- [ ] `GET /healthz` מצליח; בדיקת DB/AI תבוצע רק לפי endpoint מאושר ובהתאם
  לסודות שהוגדרו.
- [ ] CORS: בקשת דפדפן מה-origin החי המאושר מצליחה, ו-origin לא מורשה נדחה.
- [ ] התחברות מטפל/ת, יציאה, חידוש session והרשאת מנוי פועלים.
- [ ] הודעות מערכת נטענות ומסומנות כנקראו; נבדקת רק תיבת בדיקה מורשית.
- [ ] זרימת תרגול בבית: יצירת קישור בדיקה, פתיחה ללא התחברות כהורה,
  השלמת תרגיל, תפוגה/ביטול. אין להפיץ קישור בדיקה לנמען אמיתי.
- [ ] תיעוד טיפול: טעינת תיק סינתטי, שמירת מפגש/מטרה ופתיחת מסמך לפי הרשאה;
  בדיקת 401/403 לחשבון שאינו מורשה.
- [ ] בדיקת מסמכי ארגון והכנת מפגש דרך משתמש מחובר בלבד, כולל תפוגה ושימוש
  חד־פעמי היכן שמוגדר.
- [ ] בדיקת לוגים ו-Sentry ללא תוכן ילד/ה, prompt, token או פרטי קשר.
- [ ] לוודא שה-Cron מחזיר סטטוס תקין ושלא נשלחו הודעות כפולות.
- [ ] לעקוב אחרי שגיאות, latency ומספרי כשל; אם smoke test חושף גישה לא צפויה,
  לעצור את הזרימה ולפעול לפי `docs/backups-and-incident-response.md`.

