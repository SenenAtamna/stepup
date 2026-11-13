// Generated from this profession's JSON source by scripts/generate-ecological-questionnaires.mjs; do not edit.
export const ECO_QUESTIONNAIRE = {
  "profession_key": "emotional_therapist",
  "profession": "טיפול רגשי",
  "title": "תיעוד מפגש יומי - טיפול רגשי",
  "version": 1,
  "source": "attached_assets/Pasted--profession-title-framework-Ecologica-1788639482979_1788639482979.txt",
  "sections": [
    {
      "section_id": "context_and_environment",
      "section_title": "1. הקשר סביבתי ושותפי נוכחות (המימד האקולוגי)",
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
            "50 דקות",
            "אחר"
          ]
        },
        {
          "id": "setting_environment",
          "label": "סביבת המפגש",
          "type": "single_select",
          "required": true,
          "options": [
            "חדר טיפולים ייעודי (מרחב מוגן)",
            "חצר / מרחב פתוח מבוקר",
            "כיתת אם / מרחב ספח",
            "מפגש הדרכה / שיח צוות ללא התלמיד"
          ]
        },
        {
          "id": "interaction_context",
          "label": "פורמט הטיפול והנוכחים",
          "type": "single_select",
          "required": true,
          "options": [
            "פרטני (מטפלת-תלמיד)",
            "פרטני בליווי סייעת / משלבת לתמיכה בחרדה/מעבר",
            "קבוצה רגשית-חברתית (דינמיקה קבוצתית)",
            "מפגש דיאדי (הורה-ילד)",
            "הדרכת הורים / הדרכת צוות חינוכי"
          ]
        }
      ]
    },
    {
      "section_id": "goals_and_mediums",
      "section_title": "2. מטרות תל״א / תח״י וערוצי הבעה",
      "fields": [
        {
          "id": "worked_goals",
          "label": "מטרות תל״א / תח״י רגשיות-התנהגותיות שנעבדו",
          "type": "multi_select",
          "required": true,
          "dynamic_options": "רשימת המטרות המאושרות של התלמיד מתוך תוכנית התל״א",
          "goal_progress_status": {
            "type": "single_select",
            "label": "הערכת התקדמות למטרה",
            "options": [
              "טרם נצפה שינוי",
              "בתהליך / זקוק לתיווך וויסות צמוד",
              "הושג ברובו בחדר הטיפול",
              "הושג במלואו (מיושם באופן עצמאי בכיתה/בחצר)"
            ]
          }
        },
        {
          "id": "expression_mediums",
          "label": "ערוצי הבעה, משחק ויצירה במפגש",
          "type": "multi_select",
          "required": true,
          "options": [
            "משחק סוציו-דרמטי ובובות (עולם ייצוגי וסמלי)",
            "אומנות, ציור, פיסול וחומרים משתנים",
            "משחק קופסה מובנה (חוקים, תורות, התמודדות עם הפסד)",
            "שיח ועיבוד רגשי מילולי ישיר",
            "תנועה, פעילות גופנית ופריקה מוטורית",
            "ביבליותרפיה / סיפור טיפולי וקלפים השלכתיים",
            "טכניקות הרפיה, מיינדפולנס ונשימה"
          ]
        },
        {
          "id": "session_theme",
          "label": "תמה מרכזית / מוטיב שעלה במפגש",
          "type": "text",
          "required": false,
          "placeholder": "למשל: שליטה מול חוסר אונים, נפרדות וקשר, תחרות וכישלון, שייכות לקבוצה, גבולות"
        }
      ]
    },
    {
      "section_id": "clinical_observations",
      "section_title": "3. תהליכי ויסות, קשר וגבולות (הערכה מקצועית)",
      "fields": [
        {
          "id": "frustration_tolerance",
          "label": "ויסות רגשי והתמודדות עם גבול/תסכול",
          "type": "single_select",
          "required": true,
          "options": [
            "הכלה טובה, עמידה בכללים והתמודדות מווסתת עם אתגר/הפסד",
            "קושי קל בגמישות או חוסר שקט שחלפו בעזרת תיווך המטפלת",
            "הצפה רגשית / התפרצות כעס או בכי הדורשת הרגעה פעילה",
            "הסתגרות, נתק או הימנעות מוחלטת מכניסה לאתגר",
            "בדיקת גבולות מוגברת וקושי בקבלת מסגרת הזמן/החדר"
          ]
        },
        {
          "id": "therapeutic_alliance",
          "label": "איכות הברית והקשר הטיפולי במפגש",
          "type": "single_select",
          "required": false,
          "options": [
            "קשר פתוח, משתף, יוזם ונינוח",
            "זהיר ושמור, אך נענה להצעות ומשתף פעולה",
            "תנודתי (נע בין התקרבות לרתיעה/בדיקה)",
            "התנגדות פעילה, קושי בביסוס אמון או חרדה בולטת"
          ]
        },
        {
          "id": "supportive_interventions",
          "label": "התערבויות ויסות ותמיכה שסייעו להרגעה",
          "type": "multi_select",
          "required": false,
          "options": [
            "שיקוף רגשי ותיקוף התחושות (Naming the feeling)",
            "מתן בחירה מוגבלת לשמירה על תחושת שליטה",
            "החזקת גבול עקבי וברור (Holding & Containment)",
            "עצירה והפסקה להרפיה גופנית/נשימה",
            "שינוי פעילות מובנית לחומר מרגיע (בצק/חול/צבעי מים)",
            "הטרמה לקראת סיום המפגש (טיימר חזותי/תזכורת זמן)"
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
          "label": "תיאור מהלך המפגש ותהליכי עיבוד (כתיבה חופשית)",
          "type": "long_text",
          "required": false,
          "placeholder": "תארי בקצרה: נרטיב המשחק או היצירה, רגעי מפנה במפגש, אופן התגובה להתערבות המטפלת, ותובנות שעלו (ללא חשיפת פרטים חסויים רגישים)..."
        },
        {
          "id": "carryover_recipient",
          "label": "הדגש היישומי מיועד בעיקר ל:",
          "type": "multi_select",
          "required": true,
          "options": [
            "מחנכת הכיתה / גננת",
            "סייעת / משלבת כיתתית",
            "הורים לתמיכה בבית",
            "צוות רב-מקצועי (מטפלות נוספות בביה״ס)"
          ]
        },
        {
          "id": "ecological_carryover_instructions",
          "label": "דגש תיווך רגשי להכללה בכיתה ובסביבה הטבעית (חובת משרד החינוך)",
          "type": "text",
          "required": true,
          "placeholder": "דגש קונקרטי ליישום מחר בכיתה (לדוגמה: לזהות סימני הצפה מוקדמים בהפסקה ולאפשר פינת שקט, לאפשר בחירה בין 2 משימות להפחתת חרדה, להטרים מעברים)"
        }
      ]
    }
  ]
} as const;
