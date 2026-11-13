// Generated from this profession's JSON source by scripts/generate-ecological-questionnaires.mjs; do not edit.
export const ECO_QUESTIONNAIRE = {
  "profession_key": "class_teacher",
  "profession": "חינוך מיוחד",
  "title": "תיעוד שיעור / מפגש למידה - חינוך מיוחד והוראה מותאמת",
  "version": 1,
  "source": "attached_assets/Pasted--profession-title--1788639798951_1788639798951.txt",
  "sections": [
    {
      "section_id": "context_and_environment",
      "section_title": "1. מסגרת השיעור והקשר הלמידה (המימד האקולוגי)",
      "fields": [
        {
          "id": "session_date",
          "label": "תאריך המפגש",
          "type": "date",
          "required": true
        },
        {
          "id": "session_time",
          "label": "שעת השיעור",
          "type": "time",
          "required": true
        },
        {
          "id": "session_duration",
          "label": "משך השיעור (בדקות)",
          "type": "single_select",
          "required": true,
          "options": [
            "30 דקות",
            "45 דקות",
            "60 דקות",
            "90 דקות (שיעור כפול)",
            "אחר"
          ]
        },
        {
          "id": "learning_setting",
          "label": "מרחב הלמידה",
          "type": "single_select",
          "required": true,
          "options": [
            "חדר ספח / מוקד הוראה פרטני",
            "קבוצת למידה קטנה (2-5 תלמידים)",
            "שילוב בתוך מליאת כיתת האם (Push-in)",
            "מרחב הגן / פינות מוקד"
          ]
        },
        {
          "id": "interaction_context",
          "label": "הרכב הליווי והצוות בשיעור",
          "type": "single_select",
          "required": true,
          "options": [
            "מורת שילוב / מורת חנ״מ בלבד",
            "בנוכחות סייעת / משלבת כיתתית",
            "הוראה משותפת עם מחנכת הכיתה (Co-Teaching)",
            "הדרכת צוות חינוכי / תכנון פדגוגי ללא התלמיד"
          ]
        }
      ]
    },
    {
      "section_id": "goals_and_domains",
      "section_title": "2. מטרות תל״א ותחומי למידה",
      "fields": [
        {
          "id": "worked_goals",
          "label": "יעדי תל״א לימודיים/תפקודיים שנעבדו",
          "type": "multi_select",
          "required": true,
          "dynamic_options": "רשימת היעדים המאושרים של התלמיד מתוך תוכנית התל״א",
          "goal_progress_status": {
            "type": "single_select",
            "label": "הערכת התקדמות ליעד",
            "options": [
              "טרם נצפתה שליטה / קושי ראשוני",
              "בתהליך רכישה (דורש תיווך צמוד)",
              "הושג ברובו (מיישם בתיווך קל)",
              "הושג במלואו (עצמאי במשימה)"
            ]
          }
        },
        {
          "id": "academic_domains",
          "label": "תחום הדעת ומוקד המיומנות",
          "type": "multi_select",
          "required": true,
          "options": [
            "קריאה, פיענוח ומודעות פונולוגית",
            "הבנת הנקרא, איתור מידע והסקת מסקנות",
            "הבעה בכתב, ניסוח תשובות וכתיבת פסקאות",
            "חשיבה מתמטית, מושגי מספר ופעולות חשבון",
            "פתרון בעיות מילוליות והבנת שפת הוראה",
            "אסטרטגיות למידה (מרקור, סיכום, תרשימי זרימה)",
            "מיומנויות תפקודיות / כישורי חיים אקדמיים"
          ]
        }
      ]
    },
    {
      "section_id": "clinical_observations",
      "section_title": "3. תפקודים ניהוליים, שליטה והנגשות (הערכה פדגוגית)",
      "fields": [
        {
          "id": "comprehension_level",
          "label": "רמת הבנה ויישום של החומר הנלמד",
          "type": "single_select",
          "required": true,
          "options": [
            "שליטה מלאה, תפיסה מהירה ויישום עצמאי",
            "הבנה טובה לאחר הדגמה ותיווך ממוקד",
            "הבנה חלקית / זקוק לחזרתיות ולתרגול מודרך מרובה",
            "פער משמעותי בהבנה / דורש פישוט והורדת רמת קושי"
          ]
        },
        {
          "id": "executive_functioning",
          "label": "תפקודים ניהוליים והתארגנות ללמידה",
          "type": "single_select",
          "required": false,
          "options": [
            "התארגנות עצמאית והתחלת משימה מהירה (Task Initiation)",
            "דרש תזכורת לפתיחת מחברת/ספר וגיוס קשב",
            "קושי ניכר ביוזמת משימה והתמדה / נטייה להימנעות",
            "מוסחות גבוהה ואיבוד קצב העבודה של הקבוצה"
          ]
        },
        {
          "id": "applied_accommodations",
          "label": "התאמות, הנגשות ואמצעי המחשה שיושמו",
          "type": "multi_select",
          "required": true,
          "options": [
            "פירוק משימה מורכבת לשלבים קטנים ומובנים",
            "לוח זמנים חזותי לשיעור / צ׳ק-ליסט משימות",
            "הקראת שאלות והנגשה שפתית/פישוט טקסט",
            "דף עבודה מותאם (צמצום מלל, גופן מוגדל, רווחים)",
            "שימוש באמצעי המחשה קונקרטיים (לוח מחיק, אביזרי חשבון)",
            "הפסקת התרעננות יזומה לגיוס קשב",
            "מתן זמן מורחב להשלמת המטלה"
          ]
        },
        {
          "id": "social_participation",
          "label": "השתתפות והתנהלות קבוצתית בשיעור",
          "type": "single_select",
          "required": false,
          "options": [
            "השתתפות פעילה, שיתוף פעולה והקשבה לחברים",
            "המתנה בסבלנות לתור והצבעה לפני דיבור",
            "קושי בהמתנה לתור / התפרצות לשיח הלמידה",
            "פאסיביות / הימנעות מהשתתפות ומענה"
          ]
        }
      ]
    },
    {
      "section_id": "narrative_and_carryover",
      "section_title": "4. מהלך השיעור והכללה לכיתת האם",
      "fields": [
        {
          "id": "notes",
          "label": "מהלך הלמידה, תוצרים והישגים (כתיבה חופשית)",
          "type": "long_text",
          "required": false,
          "placeholder": "תארי בקצרה: אילו משימות בוצעו, מה הצליח, אילו תפיסות שגויות אותרו ותורגלו, ותגובת התלמיד לאתגר..."
        },
        {
          "id": "carryover_recipient",
          "label": "הדגש הפדגוגי מיועד בעיקר ל:",
          "type": "multi_select",
          "required": true,
          "options": [
            "מחנכת ומורי המקצוע בכיתת האם",
            "סייעת / משלבת לתמיכה בשיעורים",
            "הורים לחיזוק ותרגול בבית",
            "צוות רב-מקצועי"
          ]
        },
        {
          "id": "ecological_carryover_instructions",
          "label": "הנחיה פדגוגית להכללה בכיתת האם ובבית (חובת משרד החינוך)",
          "type": "text",
          "required": true,
          "placeholder": "דגש קונקרטי לשיעורים הבאים (לדוגמה: להקריא לו את השאלות במבחן בחשבון, לאפשר שימוש במחשבון/לוח הכפל, לתת דף מודפס מראש במקום העתקה מהלוח)"
        }
      ]
    }
  ]
} as const;
