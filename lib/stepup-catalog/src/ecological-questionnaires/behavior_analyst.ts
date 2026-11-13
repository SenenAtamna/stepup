// Generated from this profession's JSON source by scripts/generate-ecological-questionnaires.mjs; do not edit.
export const ECO_QUESTIONNAIRE = {
  "profession_key": "behavior_analyst",
  "profession": "ניתוח התנהגות",
  "title": "תיעוד מפגש יומי - ניתוח התנהגות",
  "version": 1,
  "source": "attached_assets/Pasted--profession-title-framework-App-1788639622101_1788639622102.txt",
  "sections": [
    {
      "section_id": "context_and_environment",
      "section_title": "1. סביבת התצפית וההתערבות (המימד האקולוגי)",
      "fields": [
        {
          "id": "session_date",
          "label": "תאריך המפגש",
          "type": "date",
          "required": true
        },
        {
          "id": "session_time",
          "label": "שעת התצפית/המפגש",
          "type": "time",
          "required": true
        },
        {
          "id": "session_duration",
          "label": "משך זמן המפגש/התצפית (בדקות)",
          "type": "single_select",
          "required": true,
          "options": [
            "30 דקות",
            "45 דקות",
            "60 דקות",
            "90 דקות (תצפית רוחב)",
            "אחר"
          ]
        },
        {
          "id": "setting_environment",
          "label": "מרחב הפעילות וההתערבות",
          "type": "single_select",
          "required": true,
          "options": [
            "כיתת אם / מרחב הגן (זמן למידה)",
            "חצר המשחקים / מגרש (זמן הפסקה)",
            "מרחבי מעבר (מסדרון, מדרגות, חדר אוכל)",
            "חדר ספח / פרטני (הוראת מיומנות)",
            "ישיבת הדרכה (צוות / משלבת בלבד)"
          ]
        },
        {
          "id": "interaction_context",
          "label": "פורמט הנוכחות והמעורבות",
          "type": "single_select",
          "required": true,
          "options": [
            "תצפית והתערבות ישירה במליאת הכיתה",
            "עבודה ממוקדת אחד-על-אחד (מנתחת-תלמיד)",
            "הדרכה וליווי של המשלבת / סייעת בזמן אמת (In-Vivo)",
            "תצפית פסיבית ללא התערבות (איסוף נתונים)",
            "הדרכת צוות חינוכי / שיחת הורים"
          ]
        }
      ]
    },
    {
      "section_id": "goals_and_target_behaviors",
      "section_title": "2. מטרות תוכנית התנהגות והתנהגויות מטרה",
      "fields": [
        {
          "id": "worked_goals",
          "label": "מטרות תל״א / תוכנית התנהגות שנבדקו במפגש",
          "type": "multi_select",
          "required": true,
          "dynamic_options": "רשימת מטרות התנהגותיות מאושרות מתוך התל״א",
          "goal_progress_status": {
            "type": "single_select",
            "label": "מגמת התקדמות",
            "options": [
              "מגמת החמרה / ללא שינוי",
              "בתהליך רכישה (דורש תיווך צמוד)",
              "שיפור מובהק / הפחתה בהתנהגות המאתגרת",
              "הושג (שליטה עצמאית והכללה)"
            ]
          }
        },
        {
          "id": "target_behavior_frequency",
          "label": "תדירות הופעת התנהגות המטרה המאתגרת",
          "type": "single_select",
          "required": true,
          "options": [
            "לא הופיעה כלל (0 מופעים)",
            "תדירות נמוכה (1-2 מופעים)",
            "תדירות בינונית (3-4 מופעים)",
            "תדירות גבוהה / חריגה (5 ומעלה מופעים)"
          ]
        },
        {
          "id": "behavior_severity_duration",
          "label": "עוצמת / משך ההתנהגות המאתגרת (אם הופיעה)",
          "type": "single_select",
          "required": false,
          "options": [
            "קלה וקצרת מועד (חלפה תוך פחות מדקה / בעזרת תזכורת בלבד)",
            "בינונית (עוצמה קולית/התנגדות, נמשכה מספר דקות)",
            "גבוהה / ממושכת (הפרעה למהלך השיעור, נדרש פינוי/מענה מיוחד)",
            "לא רלוונטי (לא הופיעה התנהגות מאתגרת)"
          ]
        }
      ]
    },
    {
      "section_id": "abc_and_supports",
      "section_title": "3. ניתוח תפקודי (ABC), חילופיות ותיווך (הערכה מקצועית)",
      "fields": [
        {
          "id": "antecedent_triggers",
          "label": "תנאי מקדים עיקרי (Antecedent) שנצפה",
          "type": "multi_select",
          "required": false,
          "options": [
            "מעבר בין פעילויות / שינוי שגרה פתאומי",
            "דרישה לימודית מורכבת / משימת כתיבה ממושכת",
            "הפחתת תשומת לב מצד המבוגר / המשלבת",
            "אינטראקציה עמוסה / סכסוך בהפסקה עם עמיתים",
            "עומס חושי ורעש בכיתה או בחצר",
            "סירוב לבקשת התלמיד / הצבת גבול"
          ]
        },
        {
          "id": "behavior_function",
          "label": "פונקציית ההתנהגות המשוערת במפגש",
          "type": "multi_select",
          "required": false,
          "options": [
            "הימנעות ממשימה / בריחה מדרישה (Escape/Avoidance)",
            "השגת תשומת לב של מבוגר או עמיתים (Attention)",
            "השגת גישה לחפץ / לפעילות מועדפת (Tangible)",
            "גרייה חושית אוטומטית (Automatic/Sensory)"
          ]
        },
        {
          "id": "replacement_behavior",
          "label": "הפעלת התנהגות חילופית נלמדת (FERB)",
          "type": "single_select",
          "required": true,
          "options": [
            "שימוש עצמאי לחלוטין (ביקש הפסקה, פנה לעזרה, השתמש בכרטיסיה)",
            "שימוש בהתנהגות החילופית בעקבות תזכורת/רמז מקדים",
            "חזרה לדפוס המאתגר ללא שימוש בחילופית למרות תיווך",
            "לא נדרש / לא הגיע למצב של עומס"
          ]
        },
        {
          "id": "prompt_level",
          "label": "רמת התיווך שנצרכה להיענות וללמידה",
          "type": "single_select",
          "required": false,
          "options": [
            "עצמאי (גמילה מלאה מתיווך)",
            "רמז מחוותי / סימון חזותי (כרטיסיית רמז / לוח זמנים)",
            "רמז מילולי עקיף / ישיר",
            "הדגמה ומודלינג",
            "תיווך פיזי חלקי / מלא"
          ]
        },
        {
          "id": "reinforcement_effectiveness",
          "label": "יעילות מערך החיזוקים והמוטיבציה",
          "type": "single_select",
          "required": false,
          "options": [
            "מערך החיזוקים אפקטיבי ושמר על שיתוף פעולה גבוה",
            "נדרש גיוון / חידוש של מחזקים עקב ירידה בערך",
            "חוסר היענות לחיזוקים המוצעים",
            "לא הופעל מערך חיזוקים מובנה במפגש זה"
          ]
        }
      ]
    },
    {
      "section_id": "narrative_and_carryover",
      "section_title": "4. מהלך המפגש, אירועים והנחיות לצוות",
      "fields": [
        {
          "id": "notes",
          "label": "תיאור אירועים, רצף ABC ותגובות שנצפו (כתיבה חופשית)",
          "type": "long_text",
          "required": false,
          "placeholder": "תארי אירוע ספציפי: מה קרה בדיוק לפני (A), מה הייתה ההתנהגות המדויקת שנצפתה (B), וכיצד הגיבה הסביבה/המשלבת (C)..."
        },
        {
          "id": "carryover_recipient",
          "label": "פרוטוקול ההפעלה מיועד בעיקר ל:",
          "type": "multi_select",
          "required": true,
          "options": [
            "סייעת / משלבת כיתתית",
            "מחנכת ומורי הכיתה",
            "הורים לניהול סדר יום בבית",
            "צוות טיפולי רב-מקצועי"
          ]
        },
        {
          "id": "ecological_carryover_instructions",
          "label": "הנחיות הפעלה מעשיות לצוות הכיתה (חובת משרד החינוך)",
          "type": "text",
          "required": true,
          "placeholder": "פרוטוקול תגובה ברור (לדוגמה: להקפיד על מתן אסימון מיד לאחר 5 דקות ישיבה, בעת סירוב לא לנהל מו״מ אלא להצביע על לוח הזמנים, לאפשר כרטיסיית הפסקה)"
        }
      ]
    }
  ]
} as const;
