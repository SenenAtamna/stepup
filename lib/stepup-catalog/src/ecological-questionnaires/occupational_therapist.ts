// Generated from this profession's JSON source by scripts/generate-ecological-questionnaires.mjs; do not edit.
export const ECO_QUESTIONNAIRE = {
  "profession_key": "occupational_therapist",
  "profession": "ריפוי בעיסוק",
  "title": "תיעוד מפגש יומי - ריפוי בעיסוק",
  "version": 1,
  "source": "attached_assets/Pasted--profession-title-framework-Ecolo-1788639313470_1788639313471.txt",
  "sections": [
    {
      "section_id": "context_and_environment",
      "section_title": "1. הקשר סביבתי ושותפי השתתפות (המימד האקולוגי)",
      "fields": [
        {
          "id": "session_date",
          "label": "תאריך המפגש",
          "type": "date",
          "required": true
        },
        {
          "id": "session_time",
          "label": "שעת המפגש",
          "type": "time",
          "required": true
        },
        {
          "id": "session_duration",
          "label": "משך המפגש (בדקות)",
          "type": "single_select",
          "required": true,
          "options": [
            "30 דקות",
            "45 דקות",
            "60 דקות",
            "אחר"
          ]
        },
        {
          "id": "setting_environment",
          "label": "סביבת הפעילות",
          "type": "single_select",
          "required": true,
          "options": [
            "כיתת אם / מרחב הגן",
            "חדר טיפולים בריפוי בעיסוק",
            "חצר משחקים / מגרש ספורט",
            "מרחבי תפקוד בביה״ס (מסדרון, מדרגות, חדר אוכל, שירותים)",
            "מפגש הדרכה (צוות / הורים בלבד)"
          ]
        },
        {
          "id": "interaction_context",
          "label": "פורמט ושותפי השתתפות",
          "type": "single_select",
          "required": true,
          "options": [
            "פרטני (מטפלת-תלמיד)",
            "פרטני בליווי סייעת / משלבת",
            "התערבות משולבת במליאת הכיתה (Push-in)",
            "קבוצה ממוקדת (2-4 תלמידים)",
            "הדרכת צוות חינוכי / סייעת ללא התלמיד"
          ]
        }
      ]
    },
    {
      "section_id": "goals_and_domains",
      "section_title": "2. מטרות תל״א / תח״י ומוקדי עיסוק",
      "fields": [
        {
          "id": "worked_goals",
          "label": "מטרות תל״א / תח״י שנעבדו במפגש",
          "type": "multi_select",
          "required": true,
          "dynamic_options": "רשימת המטרות המאושרות של התלמיד מתוך תוכנית התל״א",
          "goal_progress_status": {
            "type": "single_select",
            "label": "הערכת התקדמות למטרה",
            "options": [
              "טרם נצפה שינוי",
              "בתהליך / נדרש תיווך",
              "הושג ברובו",
              "הושג במלואו (עצמאי בסביבה)"
            ]
          }
        },
        {
          "id": "focus_domains",
          "label": "מוקד העיסוק והתפקוד במפגש",
          "type": "multi_select",
          "required": true,
          "options": [
            "השתתפות בכתיבה וגרפומוטוריקה (אחיזה, הפקת קווים, עיצוב אותיות)",
            "מוטוריקה עדינה ותיאום דו-ידני (גזירה, מניפולציה, דיוק)",
            "התארגנות במרחב המחברת והשולחן (שמירה על שורות, שוליים, רווחים)",
            "התארגנות פיזית בסביבת הלמידה (הוצאת/החזרת ציוד, קלמר, ילקוט)",
            "עצמאות ב-ADL (פתיחת קופסת אוכל, בקבוק, לבוש, שירותים)",
            "ויסות תחושתי והתארגנות לישיבה וקשב",
            "תפקודים ניהוליים בעיסוק (יוזמה, תכנון רצף שלבים, הערכת זמן)",
            "משחק, תנועה והפעלת פנאי בחצר/בחדר"
          ]
        }
      ]
    },
    {
      "section_id": "clinical_observations",
      "section_title": "3. איכות ביצוע, ויסות ותמיכות (הערכה מקצועית)",
      "fields": [
        {
          "id": "sensory_arousal_state",
          "label": "רמת עוררות וויסות חושי לפעילות",
          "type": "single_select",
          "required": false,
          "options": [
            "מווסת ומגויס למשימה לאורך המפגש",
            "עוררות יתר / תנועתיות גבוהה וחיפוש גרייה תחושתית",
            "תת-עוררות / עייפות ונשמט על השולחן",
            "מוסחות גבוהה מרעש או מגירויים חזותיים בסביבה",
            "השתפר במהלך המפגש בעקבות התערבות תחושתית"
          ]
        },
        {
          "id": "motor_quality_and_force",
          "label": "איכות מוטורית וויסות כוח",
          "type": "single_select",
          "required": false,
          "options": [
            "שליטה, דיוק וויסות כוח תואמי גיל ומשימה",
            "לחץ חזק מדי על המצע (קריעת דף, שבירת חוד, עייפות מהירה)",
            "לחץ חלש מדי / קושי בהשקעת כוח לייצוב והפקה",
            "קושי בתכנון תנועה (פרקסיס) או מעבר קו אמצע",
            "התעייפות שרירית מהירה ופיצוי באמצעות מנחי גוף לא יעילים"
          ]
        },
        {
          "id": "environmental_ergonomic_adaptations",
          "label": "התאמות ארגונומיות וסביבתיות שנוסו/יושמו",
          "type": "multi_select",
          "required": false,
          "options": [
            "התאמת ישיבה (שרפרף לכפות הרגליים, כרית דינמית, הגבהת כיסא)",
            "משטח כתיבה מוגבה / לוח משופע (Slant board)",
            "מאחז עיפרון מותאם / מספריים אדפטיביים",
            "שינוי מנח גוף (שכיבה על הבטן, עמידה ליד לוח)",
            "ארגון חזותי של המשימה (דף מוגדל, מירקור שורות, צמצום גירויים)",
            "הפסקת תנועה יזומה (Heavy Work / מתיחות)"
          ]
        },
        {
          "id": "assistance_level",
          "label": "רמת תיווך נדרשת להשלמת המשימה",
          "type": "single_select",
          "required": true,
          "options": [
            "עצמאי לחלוטין (ביצע ללא סיוע חיצוני)",
            "תיווך מילולי / תזכורת והכוונה",
            "סימון חזותי (הדגשה בצבע, גבולות ברורים, מודל מוכן)",
            "הדגמה ומודלינג (צפייה במטפלת וחיקוי)",
            "תיווך פיזי חלקי (הנחיית כף יד / מגע מכוון)",
            "תיווך פיזי מלא (Hand-over-hand)"
          ]
        }
      ]
    },
    {
      "section_id": "narrative_and_carryover",
      "section_title": "4. מהלך המפגש והכללה לסביבת החיים",
      "fields": [
        {
          "id": "notes",
          "label": "תיאור מהלך המפגש וההתערבות (כתיבה חופשית)",
          "type": "long_text",
          "required": false,
          "placeholder": "תארי בקצרה: מה הילד ביצע, אילו אתגרים עלו בביצוע המטלה, כיצד הגיב לתיווך ולהתאמות, ומה נצפה בסיום..."
        },
        {
          "id": "carryover_recipient",
          "label": "ההנחיה להמשך מיועדת בעיקר ל:",
          "type": "multi_select",
          "required": true,
          "options": [
            "סייעת / משלבת כיתתית",
            "מחנכת הכיתה / גננת",
            "הורים לתרגול בבית",
            "צוות רב-מקצועי (מטפלות נוספות)"
          ]
        },
        {
          "id": "ecological_carryover_instructions",
          "label": "הנחיה יישומית להכללה בכיתה ובבית (חובת משרד החינוך)",
          "type": "text",
          "required": true,
          "placeholder": "דגש קונקרטי ליישום מחר בבוקר (לדוגמה: להקפיד על שרפרף לרגליים בזמן שיעור כתיבה, להזכיר שימוש במספריים המותאמים)"
        }
      ]
    }
  ]
} as const;
