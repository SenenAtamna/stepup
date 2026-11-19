// Generated from this profession's JSON source by scripts/generate-ecological-questionnaires.mjs; do not edit.
export const ECO_QUESTIONNAIRE = {
  "profession_key": "class_teacher",
  "profession": "צוות חינוכי",
  "title": "תיעוד השתתפות ולמידה בכיתה או בגן",
  "version": 2,
  "source": "attached_assets/Pasted--profession-title--1788639798951_1788639798951.txt",
  "sections": [
    {
      "section_id": "context_and_environment",
      "section_title": "1. מסגרת הפעילות וההקשר החינוכי",
      "fields": [
        {
          "id": "teacher_role_subtype",
          "label": "מה תפקידך ביחס לילד/ה במסגרת?",
          "type": "single_select",
          "required": false,
          "options": [
            "מחנכת/מחנך בכיתה רגילה",
            "מחנכת/מחנך בחינוך מיוחד",
            "מורת/מורה שילוב",
            "גננת שילוב",
            "אחר — פירוט בהערה"
          ]
        },
        {
          "id": "session_date",
          "label": "תאריך הפעילות",
          "type": "date",
          "required": true
        },
        {
          "id": "session_time",
          "label": "שעת הפעילות",
          "type": "time",
          "required": true
        },
        {
          "id": "session_duration",
          "label": "משך הפעילות (בדקות)",
          "type": "single_select",
          "required": true,
          "options": [
            "30 דקות",
            "45 דקות",
            "60 דקות",
            "90 דקות",
            "אחר"
          ]
        },
        {
          "id": "learning_setting",
          "label": "היכן התקיימה הפעילות?",
          "type": "single_select",
          "required": true,
          "options": [
            "בכיתה או בקבוצת האם",
            "בקבוצה קטנה",
            "בפעילות אישית",
            "בגן או באחת מפינות הגן",
            "בתוך פעילות כיתתית או גנית משותפת",
            "אחר — פירוט בהערה"
          ]
        },
        {
          "id": "interaction_context",
          "label": "מי השתתף בפעילות?",
          "type": "single_select",
          "required": true,
          "options": [
            "הילד/ה ואיש/אשת הצוות המתעד/ת",
            "ילדים נוספים",
            "סייעת או איש/אשת צוות נוסף/ת",
            "מחנכת/מחנך או גננת",
            "תכנון צוותי ללא הילד/ה"
          ]
        }
      ]
    },
    {
      "section_id": "goals_and_domains",
      "section_title": "2. יעדים מאושרים ותחומי למידה או פעילות",
      "fields": [
        {
          "id": "worked_goals",
          "label": "אילו יעדים מאושרים היו קשורים לפעילות?",
          "type": "multi_select",
          "required": false,
          "dynamic_options": "רשימת היעדים המאושרים של הילד/ה במסלול הפעיל",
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
          "label": "תחום הדעת או מוקד הפעילות",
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
      "section_title": "3. השתתפות, למידה והתאמות",
      "fields": [
        {
          "id": "comprehension_level",
          "label": "מה נצפה בהבנה ובהשתתפות בפעילות?",
          "type": "single_select",
          "required": true,
          "options": [
            "השתתפות ויישום עצמאיים",
            "השתתפות לאחר הדגמה או תיווך",
            "נדרשו חזרתיות ותרגול מודרך",
            "נדרשו התאמה או פירוק של הפעילות",
            "לא נאסף מידע"
          ]
        },
        {
          "id": "executive_functioning",
          "label": "התארגנות, התחלת פעילות והתמדה",
          "type": "single_select",
          "required": false,
          "options": [
            "התחיל/ה והתמיד/ה בפעילות באופן עצמאי",
            "נדרשה תזכורת או הכוונה להתחלה",
            "נדרשו הפסקות או חלוקה לשלבים",
            "לא נאסף מידע"
          ]
        },
        {
          "id": "applied_accommodations",
          "label": "אילו התאמות או אמצעי תמיכה ניתנו בפועל?",
          "type": "multi_select",
          "required": true,
          "options": [
            "חלוקת הפעילות לשלבים",
            "הנחיה או לוח חזותי",
            "הדגמה או אמצעי המחשה",
            "התאמת חומרים או היקף הפעילות",
            "תיווך מילולי או חזותי",
            "סיוע בהתארגנות או במעבר",
            "הארכת זמן או הפסקה"
          ]
        },
        {
          "id": "social_participation",
          "label": "השתתפות וקשר עם אחרים בפעילות",
          "type": "single_select",
          "required": false,
          "options": [
            "השתתף/ה בפעילות משותפת",
            "המתין/ה לתור או נענה/תה לפנייה",
            "בחר/ה בפעילות עצמאית או מקבילה",
            "נדרש תיווך להשתתפות",
            "לא נאסף מידע"
          ]
        }
      ]
    },
    {
      "section_id": "narrative_and_carryover",
      "section_title": "4. תיאור הפעילות והמשכיות בשגרה",
      "fields": [
        {
          "id": "notes",
          "label": "מהלך הפעילות, תגובת הילד/ה ומה עבד (כתיבה חופשית)",
          "type": "long_text",
          "required": false,
          "placeholder": "תארי מה נעשה, מה נצפה, אילו התאמות ניתנו וכיצד הילד/ה השתתף/ה."
        },
        {
          "id": "carryover_recipient",
          "label": "עם מי חשוב להמשיך את התיאום?",
          "type": "multi_select",
          "required": true,
          "options": [
            "מחנכת/מחנך או גננת",
            "סייעת או איש/אשת צוות נוסף/ת",
            "הורים",
            "צוות רב-מקצועי"
          ]
        },
        {
          "id": "ecological_carryover_instructions",
          "label": "מה כדאי לתאם להמשך הפעילות בשגרה?",
          "type": "text",
          "required": true,
          "placeholder": "צייני התאמה או דרך עבודה שנוסתה, ולמי נמסרה ההנחיה. אין להציג הצעה כיעד מאושר."
        }
      ]
    }
  ]
} as const;
