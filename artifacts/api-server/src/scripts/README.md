# יצירת טיוטת עדכון בדיוור

הפקודה מוסיפה טיוטה ישירות למסד הנתונים שהוגדר בסביבה, ולכן היא זמינה לממשק האדמין מיד לאחר שהמיגרציה `admin_email_campaign_drafts` הוחלה באותו מסד. היא אינה מחילה מיגרציות ואינה שולחת הודעות.

```sh
pnpm --filter @workspace/api-server email:draft:create -- \
  --admin-id <admin-uuid> \
  --target-ref <supabase-project-ref> \
  --subject "עדכון STEPUP" \
  --body-file <path-to-rtl-text-file> \
  --confirm-write
```

הפקודה דורשת `VITE_SUPABASE_URL` ו-`SUPABASE_SERVICE_ROLE_KEY` בסביבה, משווה את כתובת המסד ל-`--target-ref`, ומוודאת שהחשבון שנבחר הוא מנהל פעיל ומאומת. היא בודקת שהנושא והתוכן תקינים, כוללים עברית ואת שם המותג `STEPUP` באותיות גדולות, ושגוף ההודעה אינו HTML.

עבור מסד הייצור נדרשת בנוסף האפשרות `--allow-live-write`. אין להריץ אותה לפני אישור מפורש, אחרי החלת המיגרציה בסביבת היעד, ואימות כתובת הפרויקט.
