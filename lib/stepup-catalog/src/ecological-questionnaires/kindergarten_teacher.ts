// Generated from this profession's JSON source by scripts/generate-ecological-questionnaires.mjs; do not edit.
export const ECO_QUESTIONNAIRE = {
  "schema_version": 1,
  "questionnaire_id": "kindergarten_teacher_ecological_profile",
  "version": 2,
  "profession_key": "kindergarten_teacher",
  "profession": "גננת",
  "title": "פרופיל גננת — השתתפות הילד/ה בסביבות הגן",
  "framework": "Ecological-Observational",
  "purpose": "תיעוד תרומת הגננת לתל״א אקולוגית משותפת, בנפרד מפרופילי המטפלים",
  "authoring_basis": "נכתב לפי בקשת המשתמש ליצור שאלון נפרד מתאים לגננת, במבנה טופסי ה-JSON המקצועיים הקיימים",
  "instructions": [
    "יש לתעד רק מידע שנצפה או נמסר במפורש ולציין את מקורו.",
    "אפשר לשמור פרופיל חלקי. מידע שלא נאסף נשאר חסר ואינו מעיד על קושי או על הצלחה.",
    "אין להסיק אבחנות, רמת התפתחות או המלצות טיפוליות מתוך בחירת תשובה.",
    "יש להפריד בין תצפית הגננת, דברי הילד/ה, דיווח הורים ודיווח איש צוות.",
    "השאלון אינו מעניק הרשאת ניהול: הגננת מתעדת את תרומתה בלבד; מנהלת הארגון בוחרת מקורות ויוצרת את התל״א המשותפת.",
    "האפשרויות הן תיאורים לבחירה רק אם נצפו; הן אינן ממצאים על הילד/ה ואינן בנק מטרות או התערבויות."
  ],
  "scope": [
    "organization_id",
    "child_id",
    "school_year",
    "period",
    "author_id"
  ],
  "answer_policy": {
    "default_answers": {},
    "allow_partial_save": true,
    "optional_note_per_field": true,
    "optional_note_per_section": true,
    "unknown_is_missing_evidence": true
  },
  "sections": [
    {
      "section_id": "observation_context",
      "section_title": "1. תקופת התצפית והקשר התיעוד",
      "fields": [
        {
          "id": "observation_start_date",
          "label": "מאיזה תאריך נאספו התצפיות?",
          "type": "date",
          "required": false
        },
        {
          "id": "observation_end_date",
          "label": "עד איזה תאריך נאספו התצפיות?",
          "type": "date",
          "required": false
        },
        {
          "id": "teacher_role_subtype",
          "label": "מה תפקידך ביחס לילד/ה במסגרת?",
          "type": "single_select",
          "required": false,
          "options": [
            "גננת חינוך מיוחד",
            "גננת שילוב בגן רגיל",
            "גננת בגן רגיל"
          ]
        },
        {
          "id": "attendance_context",
          "label": "מה חשוב לדעת על הנוכחות וההיכרות עם שגרת הגן בתקופה זו?",
          "type": "long_text",
          "required": false,
          "placeholder": "צייני גם אם את מובילת הגן, גננת שילוב או גננת במסגרת רגילה, והבחיני בין תצפית שלך לדיווח שקיבלת."
        },
        {
          "id": "observation_partners",
          "label": "מי נכח בפעילויות שתועדו?",
          "type": "multi_select",
          "required": false,
          "options": [
            "הגננת",
            "צוות הגן",
            "ילדים מהגן",
            "הורה או בן משפחה",
            "איש/אשת מקצוע",
            "אחר — פירוט בהערה",
            "לא תועד"
          ],
          "exclusive_options": [
            "לא תועד"
          ]
        }
      ]
    },
    {
      "section_id": "child_and_parent_voice",
      "section_title": "2. רצונות הילד/ה וקול המשפחה",
      "fields": [
        {
          "id": "child_preferences",
          "label": "באילו פעילויות, חפצים או קשרים הילד/ה בחר/ה או הביע/ה עניין?",
          "type": "long_text",
          "required": false,
          "placeholder": "צייני מה נאמר או נצפה, באיזה הקשר ומתי. הימנעי מהסקת העדפה כשלא תועדה."
        },
        {
          "id": "child_expression_mode",
          "label": "כיצד הובעו הרצון או הבחירה שתיעדת?",
          "type": "multi_select",
          "required": false,
          "options": [
            "במילים",
            "במחווה או בהצבעה",
            "באמצעות תמונה או אמצעי תקשורת",
            "בבחירה בפעילות או בחפץ",
            "בדיווח הורה או איש צוות — פירוט בהערה",
            "לא תועד"
          ],
          "exclusive_options": [
            "לא תועד"
          ]
        },
        {
          "id": "child_priorities",
          "label": "מה הילד/ה ביקש/ה לעשות, לשנות או לקבל?",
          "type": "long_text",
          "required": false,
          "placeholder": "תעדי אמירה או בקשה כפי שהובעה ואת מועד התיעוד; אין להשלים רצונות משוערים."
        },
        {
          "id": "parent_requests",
          "label": "אילו בקשות או סדרי עדיפויות נמסרו על ידי ההורים?",
          "type": "long_text",
          "required": false,
          "placeholder": "צייני שהמידע נמסר מהורה, את מועד השיחה ואת הבקשה. אין להציג דיווח הורה כתצפית בגן."
        }
      ]
    },
    {
      "section_id": "participation_and_strengths",
      "section_title": "3. השתתפות, קשרים וחוזקות שנצפו",
      "fields": [
        {
          "id": "observed_successes",
          "label": "אילו הצלחות וחוזקות נצפו במהלך שגרת הגן?",
          "type": "long_text",
          "required": false,
          "placeholder": "תארי פעולה קונקרטית, את הסביבה שבה התרחשה ואת התמיכה שניתנה, אם ניתנה."
        },
        {
          "id": "peer_participation",
          "label": "אילו דרכי השתתפות עם ילדים אחרים נצפו?",
          "type": "multi_select",
          "required": false,
          "options": [
            "בחר/ה בפעילות לצד ילדים אחרים",
            "יזם/ה פנייה לילד/ה אחר/ת",
            "נענה/תה לפנייה של ילד/ה אחר/ת",
            "השתתף/ה בפעילות משותפת",
            "ביקש/ה להתרחק או לפעול בנפרד",
            "לא נאסף מידע"
          ],
          "exclusive_options": [
            "לא נאסף מידע"
          ]
        },
        {
          "id": "communication_and_help",
          "label": "כיצד הילד/ה הביע/ה צורך, סירוב או בקשת עזרה בגן?",
          "type": "long_text",
          "required": false,
          "placeholder": "תארי מה קרה בפועל, כיצד הובע המסר וכיצד הגיבה הסביבה."
        },
        {
          "id": "daily_participation",
          "label": "מה הילד/ה עשה/תה בעצמו/ה ובמה נעזר/ה בשגרות היום?",
          "type": "long_text",
          "required": false,
          "placeholder": "צייני את הפעולה, ההקשר והסיוע שניתן בפועל. אין להסיק יכולת בסביבה שלא נצפתה."
        },
        {
          "id": "change_and_transition",
          "label": "מה נצפה במעבר בין פעילויות או בשינוי בשגרה?",
          "type": "long_text",
          "required": false,
          "placeholder": "תארי אירוע מסוים, את תגובת הילד/ה ואת פעולת הצוות, ללא ייחוס כוונות שלא נאמרו."
        }
      ]
    },
    {
      "section_id": "environments",
      "section_title": "4. תצפית נפרדת בכל אחת מסביבות הגן",
      "repeat_for_environments": true,
      "fields": [
        {
          "id": "evidence_status",
          "label": "איזה מידע נאסף בסביבה זו?",
          "type": "single_select",
          "required": false,
          "options": [
            "תצפית ישירה של הגננת",
            "דיווח בלבד — יש לציין מקור",
            "תצפית ישירה וגם דיווח",
            "טרם נאסף מידע",
            "הסביבה לא התקיימה בתקופה זו"
          ]
        },
        {
          "id": "evidence_date",
          "label": "מועד התצפית או הדיווח",
          "type": "date",
          "required": false
        },
        {
          "id": "evidence_source",
          "label": "מקור המידע וההקשר",
          "type": "text",
          "required": false
        },
        {
          "id": "participation_description",
          "label": "מה הילד/ה עשה/תה בפועל בסביבה זו?",
          "type": "long_text",
          "required": false
        },
        {
          "id": "environment_strengths",
          "label": "מה בסביבה תמך בהשתתפות, לפי התצפית?",
          "type": "long_text",
          "required": false
        },
        {
          "id": "environment_barriers",
          "label": "אילו מצבים בסביבה לוו בקושי בהשתתפות?",
          "type": "long_text",
          "required": false,
          "placeholder": "תארי את המצב והתגובה שנצפתה, בלי לקבוע קשר סיבתי שלא נבדק."
        },
        {
          "id": "supports_used",
          "label": "איזה סיוע או שינוי בסביבה ניתן בפועל?",
          "type": "long_text",
          "required": false
        },
        {
          "id": "response_to_support",
          "label": "מה נצפה לאחר הסיוע או השינוי?",
          "type": "long_text",
          "required": false,
          "placeholder": "תארי את התגובה; אם לא נבדקה או לא תועדה, השאירי חסר."
        }
      ]
    },
    {
      "section_id": "review_and_gaps",
      "section_title": "5. סיכום הגננת ונושאים לדיון הצוות",
      "fields": [
        {
          "id": "priorities_for_team_review",
          "label": "אילו נושאים מתועדים חשוב להביא לדיון הצוות?",
          "type": "long_text",
          "required": false,
          "placeholder": "קשרי כל נושא לתצפית או לדיווח. זהו נושא לדיון, לא מטרה טיפולית מאושרת."
        },
        {
          "id": "different_observations",
          "label": "האם תועדו הבדלים בין סביבות, מועדים או דיווחים?",
          "type": "long_text",
          "required": false,
          "placeholder": "הציגי כל דיווח בנפרד עם מקורו. אין לבחור גרסה נכונה ללא בירור."
        },
        {
          "id": "missing_information",
          "label": "איזה מידע עדיין חסר לצורך דיון הצוות?",
          "type": "long_text",
          "required": false
        },
        {
          "id": "formative_observations",
          "label": "מה השתנה ביחס לתצפית קודמת באותו הקשר?",
          "type": "long_text",
          "required": false,
          "placeholder": "צייני את מועדי התצפיות והמידע להשוואה. ללא תצפית קודמת אין להסיק התקדמות או נסיגה."
        }
      ]
    }
  ],
  "environments": [
    {
      "id": "table_games",
      "label": "משחקי שולחן"
    },
    {
      "id": "yard",
      "label": "חצר"
    },
    {
      "id": "group_meeting",
      "label": "מפגש קבוצתי"
    },
    {
      "id": "meal",
      "label": "ארוחה"
    },
    {
      "id": "workshop_art",
      "label": "סדנה ויצירה"
    },
    {
      "id": "toilets",
      "label": "שירותים"
    },
    {
      "id": "free_symbolic_play",
      "label": "משחק חופשי וסמלי"
    },
    {
      "id": "transitions",
      "label": "מעברים"
    },
    {
      "id": "therapy_adapted_teaching",
      "label": "טיפול והוראה מותאמת"
    },
    {
      "id": "nonroutine_activities",
      "label": "פעילויות לא שגרתיות"
    }
  ],
  "generation_boundary": {
    "clinical_knowledge_source": false,
    "infer_findings_from_options": false,
    "infer_signature_from_participation": false,
    "automatic_finalization": false,
    "rules": [
      "רק תשובות שנשמרו ונבחרו במפורש על ידי המנהלת יכולות לשמש כתרומת הגננת.",
      "יש לשמר מחברת, תפקיד, תאריך וגרסה בכל שימוש בתרומה.",
      "אין להשתמש בשאלות, באפשרויות או בהנחיות השאלון כראיות על הילד/ה.",
      "אין להשתמש בשאלון כמקור למטרות, התערבויות או התאמות מקצועיות חדשות.",
      "דיווחים חסרים או סותרים יוצגו כפער לבדיקה ולא יושלמו באמצעות AI."
    ]
  }
} as const;
