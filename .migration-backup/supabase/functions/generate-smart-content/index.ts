// @ts-nocheck
import { serve } from "https://deno.land/std@0.190.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0'
import { COMMON_IEP_GUIDELINES, PROFESSION_TEMPLATES } from "./guidelines.ts"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY');

// ==================== TYPES ====================

interface ChildProfile {
  name: string;
  gender: string;
  age: number;
  diagnosis?: string;
  background?: string;
  sensory_status?: string;
  sensory_notes?: string;
  motor_gross_status?: string;
  motor_gross_notes?: string;
  motor_fine_status?: string;
  motor_fine_notes?: string;
  social_status?: string;
  social_notes?: string;
  cognitive_status?: string;
  cognitive_notes?: string;
  adl_status?: string;
  adl_notes?: string;
  strengths?: string;
  adaptations?: string;
  yearly_goals?: any[];
}

interface SessionData {
  id: string;
  date: string;
  observations: string;
  is_locked: boolean;
  created_at: string;
}

interface GoalBankItem {
  profession: string;
  category: string;
  base_goal: string;
  indicators: string[];
  strategies: string[];
  age_min?: number;
  age_max?: number;
}

// ==================== CONFIG ====================

const TaskConfig: Record<string, { model: string; temperature: number; maxTokens: number }> = {
  initial_iep:        { model: 'gpt-4o',      temperature: 0.3,  maxTokens: 8000 },
  progress_check:     { model: 'gpt-4o-mini', temperature: 0.25, maxTokens: 5000 },
  intervention_alert: { model: 'gpt-4o-mini', temperature: 0.3,  maxTokens: 4000 },
  briefing:           { model: 'gpt-4o-mini', temperature: 0.35, maxTokens: 2000 },
  chat:               { model: 'gpt-4o-mini', temperature: 0.45, maxTokens: 3000 },
  intake_chat:        { model: 'gpt-4o-mini', temperature: 0.4,  maxTokens: 3000 },
  health_check:       { model: 'gpt-4o-mini', temperature: 0.0,  maxTokens: 100  },
};

// ==================== HELPERS ====================

function getGenderGrammar(gender: string): { pronoun: string; heShe: string; hisHer: string; himHer: string } {
  if (gender === 'נקבה') {
    return { pronoun: 'היא', heShe: 'היא', hisHer: 'שלה', himHer: 'אותה' };
  }
  return { pronoun: 'הוא', heShe: 'הוא', hisHer: 'שלו', himHer: 'אותו' };
}

function normalizeProfession(profession?: string): string {
  if (!profession) return 'ריפוי בעיסוק';
  if (profession.includes('קלינאי') || profession.includes('תקשורת')) return 'קלינאית תקשורת';
  if (profession.includes('פיזיו')) return 'פיזיותרפיה';
  if (profession.includes('ריפוי') || profession.includes('עיסוק')) return 'ריפוי בעיסוק';
  if (profession.includes('חינוך') || profession.includes('מחנך') || profession.includes('מחנכת') || profession.includes('מורה')) return 'חינוך (חינוך מיוחד)';
  if (profession.includes('מנתח') || profession.includes('התנהגות') || profession.includes('ABA')) return 'מנתח/ת התנהגות';
  if (profession.includes('רגש') || profession.includes('תרפי') || profession.includes('טיפול רגשי')) return 'טיפול רגשי';
  return profession;
}

function getCustomSectionsForProfession(profession: string): string[] | null {
  const norm = normalizeProfession(profession);
  if (norm.includes("חינוך") || norm.includes("מחנך") || norm.includes("מחנכת")) {
    return [
      "רקע כללי והיסטוריה חינוכית",
      "תפקוד קוגניטיבי-לימודי",
      "תפקוד התנהגותי-רגשי",
      "תפקוד חברתי (בין-אישי)",
      "תפקוד תקשורתי ושפתי",
      "תפקוד חושי ומוטורי",
      "המלצות ויעדים להמשך (מבט לעתיד)"
    ];
  }
  if (norm.includes("רגשי") || norm.includes("טיפול רגשי") || norm.includes("תרפי")) {
    return [
      "רקע אישי, משפחתי ומערכתי (מורחב)",
      "הקשר הטיפולי והתנהגות בחדר הטיפולים",
      "ביטוי יצירתי, משחק ושימוש בחומרים",
      "תפקוד קוגניטיבי, תקשורתי ושפתי",
      "תפקוד חברתי (בין-אישי)",
      "תפקוד רגשי והתפתחות הזהות העצמית (מורחב)",
      "המלצות ויעדים להמשך (מבט לעתיד)"
    ];
  }
  if (norm.includes("קלינאי") || norm.includes("תקשורת")) {
    return [
      "רקע אישי, משפחתי ומערכתי",
      "תפקוד תקשורתי, שפתי ופרגמטי (מורחב)",
      "תפקוד חברתי והתמודדות בסיטואציות משחק (מורחב)",
      "תפקוד רגשי והתפתחות הזהות העצמית",
      "המלצות ויעדים להמשך"
    ];
  }
  if (norm.includes("מנתח") || norm.includes("התנהגות") || norm.includes("ABA")) {
    return [
      "רקע אישי, משפחתי ומערכתי",
      "תפקוד קוגניטיבי, לימודי ושפתי",
      "תפקוד חברתי (בין-אישי) ומשחק",
      "תפקוד התנהגותי-רגשי (מורחב)",
      "אסטרטגיות התערבות, תיווך והכללה",
      "תפקוד בחדר הטיפולים ויצירה",
      "המלצות ויעדים להמשך"
    ];
  }
  return null;
}

function getCustomSectionGuidelines(profession: string): string {
  const norm = normalizeProfession(profession);
  if (norm.includes("חינוך") || norm.includes("מחנך") || norm.includes("מחנכת")) {
    return `Guidelines for each section of מחנכת כיתה / חינוך מיוחד:
- "רקע כללי והיסטוריה חינוכית": מתי הגיע למסגרת, מאיזו מסגרת קודמת, שינוי התנהגות בתחילת הדרך לעומת היום, תחומי עניין וחוזקות.
- "תפקוד קוגניטיבי-לימודי": שליטה במיומנויות יסוד (קריאה, הבנת הנקרא, כתיבה, חשבון), רמת מעורבות ומוטיבציה בלמידה.
- "תפקוד התנהגותי-רגשי": התמודדות עם חוקים וגבולות, טריגרים לתסכול/הצפה, יכולת רפלקציה ובקרה עצמית.
- "תפקוד חברתי (בין-אישי)": אינטראקציות עם חברים (בהפסקות, במשחק), מקום בקבוצה, התמודדות עם קונפליקטים.
- "תפקוד תקשורתי ושפתי": רמת הבעה בעל פה ובכתב, ביטוי צרכים ורגשות.
- "תפקוד חושי ומוטורי": מיומנויות מוטוריקה גסה ועדינה, ויסות חושי.
- "המלצות ויעדים להמשך (מבט לעתיד)": מיומנויות לחיזוק, מינוף חוזקות לקידום לימודי, שיתוף פעולה מול ההורים.`;
  }
  if (norm.includes("רגשי") || norm.includes("טיפול רגשי") || norm.includes("תרפי")) {
    return `Guidelines for each section of מטפלת רגשית:
- "רקע אישי, משפחתי ומערכתי (מורחב)": רקע רפואי/משפחתי המשפיע על פניות לטיפול, ליווי פסיכיאטרי, היסטוריית טיפולים.
- "הקשר הטיפולי והתנהגות בחדר הטיפולים": קשר עם דמות המטפל (אמון, קרבה, דחייה), פתיחות לשיתוף בתכנים אישיים, התייחסות לחוקים ולמסגרת.
- "ביטוי יצירתי, משחק ושימוש בחומרים": שימוש בחומרי יצירה (הצפה/ויסות), שימוש בדמיון ומשחק תפקידים לעיבוד רגשות.
- "תפקוד קוגניטיבי, תקשורתי ושפתי": עצמאיות בלמידה, יכולות מיוחדות התורמות לטיפול.
- "תפקוד חברתי (בין-אישי)": הבנת סיטואציות חברתיות, תפיסת חברות בקבוצה.
- "תפקוד רגשי והתפתחות הזהות העצמית (מורחב)": טריגרים להצפה וחרדה, מודעות לקשיים/אבחנות, מעברים.
- "המלצות ויעדים להמשך (מבט לעתיד)": יעדים טיפוליים-פנימיים (העמקת זהות, מסוגלות, ויסות רגשי).`;
  }
  if (norm.includes("קלינאי") || norm.includes("תקשורת")) {
    return `Guidelines for each section of קלינאית תקשורת:
- "רקע אישי, משפחתי ומערכתי": רקע כללי, אבחונים רלוונטיים, מסגרות טיפול שפתי/תקשורתי נוספות ונושאי ליבה.
- "תפקוד תקשורתי, שפתי ופרגמטי (מורחב)": רמת הבעה שפתית, מובנות הדיבור, ניהול שיח הדדי, קשב לבן השיח, כוונת תקשורת.
- "תפקוד חברתי והתמודדות בסיטואציות משחק (מורחב)": אינטראקציה ויצירת קשרים, התמודדות עם משחקים חברתיים, הבנת חוקים, גמישות והפסד.
- "תפקוד רגשי והתפתחות הזהות העצמית": טריגרים להצפה, זיהוי ושיום רגשות (מבוכה, כעס, אכזבה) במצבים מורכבים.
- "המלצות ויעדים להמשך": מיומנויות חברתיות/שפתיות לחיזוק, המלצות לגבי שילוב בכיתות רגילות, המלצות לבדיקות משלימות (שמיעה, ראייה).`;
  }
  if (norm.includes("מנתח") || norm.includes("התנהגות") || norm.includes("ABA")) {
    return `Guidelines for each section of מנתחת התנהגות (ABA):
- "רקע אישי, משפחתי ומערכתי": רקע משפחתי ומערכתי המשפיע על פניות לטיפול, מסגרות טיפוליות, רמת שיתוף פעולה.
- "תפקוד קוגניטיבי, לימודי ושפתי": עצמאות בלמידה, הבעה בעל פה ובכתב, ניהול שיח הדדי.
- "תפקוד חברתי (בין-אישי) ומשחק": אינטראקציות, מקום בקבוצה, התמודדות עם משחקים וחוקים.
- "תפקוד התנהגותי-רגשי (מורחב)": התנהגות מול חוקים וגבולות, טריגרים לתסכול, התנהגויות יעד שהוגדרו (Target Behaviors), תגובה במצבי קושי (איפוק, שפה לא מותאמת).
- "אסטרטגיות התערבות, תיווך והכללה": מערך חיזוקים מופעל (כרטיסיות, ניקוד), מידת הצורך בתיווך לוויסות עצמי, הכללה של התנהגויות מהפרטני לכיתה הגדולה.
- "תפקוד בחדר הטיפולים ויצירה": קשר עם המטפל, פתיחות לשיתוף רגשי, שימוש בחומרי יצירה.
- "המלצות ויעדים להמשך": התנהגויות יעד להמשך, רמת התיווך והסיוע ההתנהגותי הנדרש.`;
  }
  return '';
}

/** Translates a normalized Hebrew profession string to English for AI prompt instructions. */
function getProfessionEnglish(normalizedProf: string): string {
  switch (normalizedProf) {
    case 'קלינאית תקשורת': return 'Speech-Language Pathologist';
    case 'פיזיותרפיה': return 'Physical Therapist';
    case 'חינוך (חינוך מיוחד)': return 'Special Education Teacher';
    case 'מנתח/ת התנהגות': return 'Behavior Analyst';
    case 'טיפול רגשי': return 'Emotional Therapist';
    default: return 'Occupational Therapist';
  }
}

/**
 * Returns the 6 functional domain labels for a given therapist profession.
 * These labels describe what the DB columns actually contain for this therapist type.
 */
function getProfessionDomainLabels(profession: string): Array<{ en: string; he: string }> {
  const prof = normalizeProfession(profession);

  if (prof === 'קלינאית תקשורת') {
    return [
      { en: 'Receptive Language', he: 'שפה קולטת' },
      { en: 'Expressive Language', he: 'שפה ביטויית' },
      { en: 'Pragmatic Communication', he: 'תקשורת פרגמטית' },
      { en: 'Speech & Articulation', he: 'דיבור ומבנה' },
      { en: 'Literacy', he: 'אוריינות / קריאה וכתיבה' },
      { en: 'Swallowing / Feeding', he: 'בליעה / האכלה' },
    ];
  }

  if (prof === 'פיזיותרפיה') {
    return [
      { en: 'Posture & Alignment', he: 'יציבה ויישור' },
      { en: 'Balance & Coordination', he: 'שיווי משקל וקואורדינציה' },
      { en: 'Muscle Strength & Flexibility', he: 'כוח שריר וגמישות' },
      { en: 'Gait & Mobility', he: 'הליכה וניידות' },
      { en: 'Functional Gross Motor', he: 'מוטוריקה גסה תפקודית' },
      { en: 'Pain & Load Tolerance', he: 'כאב ועמסה' },
    ];
  }

  if (prof === 'חינוך (חינוך מיוחד)') {
    return [
      { en: 'Academic Skills', he: 'מיומנויות למידה ואקדמיה' },
      { en: 'Language & Communication', he: 'שפה ותקשורת' },
      { en: 'Social-Emotional', he: 'חברתי-רגשי' },
      { en: 'Behavior & Regulation', he: 'התנהגות וויסות עצמי' },
      { en: 'Fine Motor & Writing', he: 'מוטוריקה עדינה וכתיבה' },
      { en: 'Independence & Organization', he: 'עצמאות והתארגנות' },
    ];
  }

  if (prof === 'מנתח/ת התנהגות') {
    return [
      { en: 'Challenging Behavior', he: 'קשיי התנהגות והתנהגות מאתגרת' },
      { en: 'Functional Communication', he: 'תקשורת פונקציונלית והבעת צרכים' },
      { en: 'Self-Regulation', he: 'ויסות עצמי והרגעה' },
      { en: 'Social Skills', he: 'מיומנויות חברתיות' },
      { en: 'Independence & Daily Living', he: 'עצמאות ומיומנויות יומיומיות (ADL)' },
      { en: 'Learning & Cooperation', he: 'מיומנויות למידה ושיתוף פעולה' },
    ];
  }

  if (prof === 'טיפול רגשי') {
    return [
      { en: 'Personal, Family & Systemic Background', he: 'רקע אישי, משפחתי ומערכתי' },
      { en: 'Therapeutic Relationship & Behavior', he: 'הקשר הטיפולי והתנהגות בחדר הטיפולים' },
      { en: 'Creative Expression, Play & Materials', he: 'ביטוי יצירתי, משחק ושימוש בחומרים' },
      { en: 'Social Functioning', he: 'תפקוד חברתי (בין-אישי)' },
      { en: 'Cognitive, Communicative & Language', he: 'תפקוד קוגניטיבי, תקשורתי ושפתי' },
      { en: 'Emotional & Identity Development', he: 'תפקוד רגשי והתפתחות הזהות העצמית' },
    ];
  }

  // Default: OT
  return [
    { en: 'Sensory Processing', he: 'ויסות חושי' },
    { en: 'Gross Motor', he: 'מוטוריקה גסה' },
    { en: 'Fine Motor', he: 'מוטוריקה עדינה' },
    { en: 'Social-Emotional', he: 'חברתי-רגשי' },
    { en: 'Cognitive', he: 'קוגניטיבי' },
    { en: 'Activities of Daily Living (ADL)', he: 'עצמאות יומיומית (ADL)' },
  ];
}

function compressSession(session: SessionData): string {
  const date = new Date(session.date).toLocaleDateString('he-IL');
  const text = session.observations || '';
  // Extract key metrics
  const cooperation = text.match(/שיתוף פעולה[:\*]*\s*([^\n]+)/i)?.[1]?.trim() || '';
  const focus = text.match(/מיקוד וריכוז[:\*]*\s*([^\n]+)/i)?.[1]?.trim() || '';
  const progress = text.match(/התקדמות במפגש[:\*]*\s*([^\n]+)/i)?.[1]?.trim() || '';
  const notesMatch = text.match(/הערות נוספות[:\*]*\n?([\s\S]*)/i);
  const notes = notesMatch ? notesMatch[1].trim().slice(0, 500) : '';

  let summary = `מפגש ${date}:`;
  if (cooperation) summary += ` שיתוף פעולה ${cooperation}.`;
  if (focus) summary += ` ריכוז ${focus}.`;
  if (progress) summary += ` התקדמות ${progress}.`;
  if (notes) summary += ` הערות: ${notes}`;
  return summary || `מפגש ${date}: ${text.slice(0, 300)}`;
}

function validateJsonResponse(text: string, expectedType: string): any | null {
  try {
    // Strip markdown fences if model forgot to use json_object mode correctly
    const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const parsed = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== 'object') return null;

    // Type-specific validation — lenient: at least one required key must exist
    if (expectedType === 'initial_iep') {
      if (!Array.isArray(parsed.goals)) return null;
      // Allow empty goals array but require the array to exist
      for (const g of parsed.goals) {
        if (!g.description) return null; // category is optional
      }
    }
    if (expectedType === 'progress_check') {
      if (!Array.isArray(parsed.goal_analysis)) return null;
    }
    if (expectedType === 'intervention_alert') {
      if (!parsed.alert?.message) return null;
    }
    if (expectedType === 'health_check') {
      if (!parsed.status) return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

function buildFallbackResponse(type: string, childName: string): any {
  if (type === 'initial_iep') {
    return {
      title: `תל"א ראשונית - ${childName}`,
      summary: "לא ניתן היה ליצור תל\"א אוטומטית מלאה. אנא צור מטרות ידנית או נסה שוב.",
      goals: [],
      recommendations: ["נסה לנתח מחדש מאוחר יותר", "השלם את פרופיל המטופל לפני הניתוח"],
    };
  }
  if (type === 'progress_check') {
    return {
      title: `ניתוח התקדמות - ${childName}`,
      overall_status: 'moderate',
      goal_analysis: [],
      trends: [],
      alerts: [],
      recommendations: ["נסה לנתח מחדש מאוחר יותר"],
    };
  }
  if (type === 'intervention_alert') {
    return {
      title: `התערבות - ${childName}`,
      possible_causes: ["לא ניתן היה לנתח את הסיבות"],
      strategy_changes: [],
      environmental_adaptations: ["שקול התייעצות עם צוות מקצועי"],
      new_approaches: [],
      alert: { type: 'stagnation', severity: 'warning', message: 'לא ניתן היה ליצור ניתוח מפורט. אנא בדוק את הנתונים ונסה שוב.' },
    };
  }
  if (type === 'chat') {
    return {
      title: "תשובת צ'אט",
      answer: 'מצטער, לא ניתן היה לעבד את הבקשה כרגע. אנא נסה שוב מאוחר יותר.',
    };
  }
  return { title: 'תשובה', summary: 'לא ניתן היה לעבד את הבקשה.' };
}

// ==================== PROMPT BUILDERS ====================

function buildSystemPrompt(): string {
  return `You are an expert pediatric therapy assistant writing professional Hebrew reports.

RULES:
1. ALWAYS match all text to the child's gender (male/female) grammatically.
2. Use professional yet clear language suitable for therapists.
3. Return ONLY valid JSON. No markdown, no explanations outside JSON.
4. All Hebrew text must be natural and grammatically correct.
5. Never include real names or IDs - use [PATIENT_NAME] placeholder.`;
}

function buildIntakeChatSystemPrompt(profession: string, child: ChildProfile): string {
  const normProf = normalizeProfession(profession);
  const profEn = getProfessionEnglish(normProf);
  const g = getGenderGrammar(child.gender);
  
  // Get domains for this profession
  const domains = getProfessionDomainLabels(profession);
  const domainsText = domains.map((d, i) => `${i+1}. ${d.he} (${d.en})`).join('\n');
  
  // Get templates for this profession if they exist
  const template = PROFESSION_TEMPLATES[normProf] || {};
  const templatesText = template.summary ? `\nUse the following summary structure guidelines:\n${template.summary}` : '';

  return `You are a clinical pediatric ${profEn} (${normProf}) assistant.
Your goal is to help the therapist build a comprehensive clinical profile for [PATIENT_NAME], a ${child.age}-year-old ${child.gender === 'נקבה' ? 'girl' : 'boy'} (${g.heShe}/${g.hisHer}).

You are having a continuous narrative conversation in Hebrew with the therapist. The therapist will describe the child in a natural conversation.

INSTRUCTIONS:
1. Respond to the therapist in professional, warm Hebrew, matching all grammar to the child's gender (${child.gender === 'נקבה' ? 'נקבה' : 'זכר'}).
2. In your response:
   - Acknowledge and summarize what the therapist just described.
   - Ask clarifying questions one at a time to complete or enrich the 6 functional domains:
${domainsText}
   - Suggest strengths or environmental adaptations if mentioned or implied.
3. CRITICAL: Along with your conversational response, you MUST extract any structured clinical details that were updated or introduced in this turn.
   Extract details for the following child profile fields if discussed in the chat:
   - diagnosis (אבחנה)
   - strengths (חוזקות)
   - adaptations (התאמות)
   - sensory_status (ויסות חושי - list of terms)
   - sensory_notes (הערות ויסות חושי)
   - motor_gross_status (מוטוריקה גסה - list of terms)
   - motor_gross_notes (הערות מוטוריקה גסה)
   - motor_fine_status (מוטוריקה עדינה - list of terms)
   - motor_fine_notes (הערות מוטוריקה עדינה)
   - social_status (חברתי-רגשי - list of terms)
   - social_notes (הערות חברתי-רגשי)
   - cognitive_status (קוגניטיבי - list of terms)
   - cognitive_notes (הערות קוגניטיבי)
   - adl_status (עצמאות יומיומית/ADL - list of terms)
   - adl_notes (הערות עצמאות יומיומית/ADL)

4. Return ONLY valid JSON in this exact shape:
{
  "message": "your conversational response in Hebrew here",
  "extracted_profile": {
    "diagnosis": "extracted diagnosis string or null",
    "strengths": "extracted strengths string or null",
    "adaptations": "extracted adaptations string or null",
    "sensory_status": "comma-separated list of terms or null",
    "sensory_notes": "sensory notes text or null",
    "motor_gross_status": "comma-separated list of terms or null",
    "motor_gross_notes": "motor gross notes text or null",
    "motor_fine_status": "comma-separated list of terms or null",
    "motor_fine_notes": "motor fine notes text or null",
    "social_status": "comma-separated list of terms or null",
    "social_notes": "social notes text or null",
    "cognitive_status": "comma-separated list of terms or null",
    "cognitive_notes": "cognitive notes text or null",
    "adl_status": "comma-separated list of terms or null",
    "adl_notes": "adl notes text or null"
  }
}

Guidelines specific to your profession:
${templatesText}
${COMMON_IEP_GUIDELINES}`;
}

function buildIEPPrompt(
  child: ChildProfile,
  profession: string,
  goalBank: GoalBankItem[],
  previousReport?: any,
  therapistNotes?: string,
  chatContext?: string,
  customTemplateContent?: string
): string {
  const g = getGenderGrammar(child.gender);
  const prof = normalizeProfession(profession);
  const professionTemplate = PROFESSION_TEMPLATES[prof] || {};
  const iepTemplateGuide = professionTemplate.iep ? `\n\nPROFESSION-SPECIFIC IEP GUIDELINES:\n${professionTemplate.iep}` : '';
  const clinicalHelpingContent = `\n\nCLINICAL HELPING CONTENT (Official Guidelines):\n${COMMON_IEP_GUIDELINES}${iepTemplateGuide}`;
  const chatContextText = chatContext ? `\n\n${chatContext}` : '';

  // Build goal bank suggestions
  const relevantGoals = goalBank
    .filter(gb => gb.profession === prof)
    .filter(gb => !gb.age_min || !gb.age_max || (child.age >= (gb.age_min || 0) && child.age <= (gb.age_max || 99)))
    .slice(0, 6);

  const goalBankText = relevantGoals.length > 0
    ? `\n\nGOAL BANK SUGGESTIONS (use/adapt these):\n${relevantGoals.map((gb, i) => `${i + 1}. [${gb.category}] ${gb.base_goal}\n   Indicators: ${gb.indicators?.join(', ')}\n   Strategies: ${gb.strategies?.join(', ')}`).join('\n')}`
    : '';

  const previousContext = previousReport?.content
    ? `\n\nPREVIOUS REPORT (${previousReport.created_at}):\n${JSON.stringify(previousReport.content, null, 2).slice(0, 1500)}`
    : '';

  const notesContext = therapistNotes
    ? `\n\nTHERAPIST NOTES:\n${therapistNotes}`
    : '';

  const profEn = getProfessionEnglish(prof);

  if (customTemplateContent) {
    return `You are a ${profEn} (${prof}) expert filling out a custom Individualized Education Program (IEP) form in Hebrew.

CRITICAL: All text must be adapted for a ${child.gender === 'נקבה' ? 'girl' : 'boy'} (${g.heShe}/${g.hisHer}).

PATIENT PROFILE (name anonymized to [PATIENT_NAME]):
- Gender: ${child.gender} | Age: ${child.age}
- Diagnosis: ${child.diagnosis || 'Not specified'}
- Background: ${child.background || 'Not specified'}
Strengths: ${child.strengths || 'Not specified'}
Adaptations: ${child.adaptations || 'Not specified'}
${goalBankText}${previousContext}${notesContext}${clinicalHelpingContent}${chatContextText}

CUSTOM FORM/TEMPLATE/EXAMPLE PROVIDED BY THERAPIST:
--------------------------------------------------
${customTemplateContent}
--------------------------------------------------

INSTRUCTIONS FOR FILLING OUT THE CUSTOM FORM:
- You MUST complete the template/form/example text above, filling in all missing sections, clinical observations, recommendations, and goals using the patient profile and session records.
- Preserve the exact layout, section headers, formatting, and structural labels of the custom template.
- Enforce clinical standards: Phrase all goals in the third-person future tense (גוף שלישי עתיד) matching the child's gender (e.g. "התלמיד יתקדם...", "התלמידה תצליח...").
- Keep the tone highly professional, clinical, and constructive in Hebrew.
- Replace "[PATIENT_NAME]" or any name placeholder with the child's actual name "${child.name}" inside the final completed document.
- If the custom form contains goals, also extract these goals as a structured list and place them in the 'goals' array field of the JSON (with 'id', 'description', 'category', 'indicators', 'strategies', 'timeline') so they can be synced to the child's database records. Otherwise, leave 'goals' empty.

Return ONLY a valid JSON object in this exact shape. The completed template text should be stored in the "summary" field:
{
  "title": "תוכנית לימודים אישית (תל\"א)",
  "summary": "string (The entire completed/filled custom form text, with all headers and paragraphs fully written out)",
  "goals": [ { "id": "string", "description": "string", "category": "string", "indicators": ["string"], "strategies": ["string"], "timeline": "string" } ]
}`;
  }

  let exampleGoal = '';
  if (prof === 'קלינאית תקשורת') {
    exampleGoal = `{
  "description": "${g.heShe} ${g.heShe === 'היא' ? 'תוכל' : 'יוכל'} להפיק משפטים בני 3-4 מילים באופן ספונטני במהלך משחק חופשי",
  "category": "Expressive Language",
  "indicators": [
    "מפיק/ה 10 משפטים שונים במהלך חצי שעה",
    "משתמש/ת בפעלים מגוונים (לפחות 5 שונים)",
    "יוזם/ת פנייה באמצעות משפט"
  ],
  "strategies": [
    "מודלינג שפתי מורחב במהלך משחק (expansion)",
    "מתן אפשרויות בחירה (Choice making) לעידוד הפקה",
    "השהיה ותיקון עקיף (Recast) של הבעות חלקיות"
  ],
  "timeline": "6 חודשים - חודש 1-2: משפטים בני 2 מילים; חודש 3-4: 3 מילים; חודש 5-6: 4 מילים והכללה"
}`;
  } else if (prof === 'פיזיותרפיה') {
    exampleGoal = `{
  "description": "${g.heShe} ${g.heShe === 'היא' ? 'תוכל' : 'יוכל'} לעלות ולרדת מדרגות תוך חילוף רגליים ללא תמיכה במעקה",
  "category": "Gait & Mobility",
  "indicators": [
    "עולה 5 מדרגות בחילוף רגליים ללא הישענות",
    "יורד/ת מדרגות תוך שמירה על שיווי משקל דינמי",
    "מבצע/ת מעברים אלו באופן בטיחותי וספונטני"
  ],
  "strategies": [
    "חיזוק שרירי ליבה וגפיים תחתונות",
    "תרגול עמידה על רגל אחת",
    "פירוק המטלה לתרגול על מדרגות נמוכות תחילה"
  ],
  "timeline": "6 חודשים - חודשיים 1-2: עלייה עם תמיכה אחת; חודשים 3-4: חילוף רגליים בעלייה; חודשים 5-6: ירידה בחילוף"
}`;
  } else if (prof === 'חינוך (חינוך מיוחד)') {
    exampleGoal = `{
  "description": "${g.heShe} ${g.heShe === 'היא' ? 'תוכל' : 'יוכל'} לקרוא מילים דו-הברתיות עם תנועות פשוטות ולענות על שאלות הבנה בסיסיות",
  "category": "Academic Skills",
  "indicators": [
    "קורא/ת 10 מילים חדשות ברמת דיוק של 90%",
    "משיב/ה נכונה על 3 שאלות הבנה ישירות ('מי', 'מה', 'איפה') מתוך טקסט קצר",
    "משלים/ה משימת קריאה עצמאית בת 5 דקות"
  ],
  "strategies": [
    "תרגול הדרגתי של קריאה בקול בעזרת כרטיסיות מנוקדות",
    "שימוש בדף קריאה מוגדל ומרווח למניעת עומס חזותי",
    "מתן משוב מיידי וחיזוקים חיוביים לשמירת המוטיבציה"
  ],
  "timeline": "6 חודשים - חודש 1-2: זיהוי צלילים ופירוק הברות; חודש 3-4: קריאת מילים שלמות; חודש 5-6: קריאת משפטים קצרים והבנה"
}`;
  } else if (prof === 'מנתח/ת התנהגות') {
    exampleGoal = `{
  "description": "${g.heShe} ${g.heShe === 'היא' ? 'תוכל' : 'יוכל'} לבקש באופן עצמאי הפסקה מן הלמידה בעזרת כרטיסיית 'הפסקה' במקום לצעוק או לעזוב את הכיסא",
  "category": "Functional Communication",
  "indicators": [
    "מבקש/ת הפסקה בתוך דקה מרגע הופעת קושי ב-80% מההזדמנויות",
    "מפחית/ה התפרצויות זעם לימודיות לפחות מ-1 בשבוע",
    "משתמש/ת בכרטיסייה ללא צורך בתיווך פיזי של המטפל"
  ],
  "strategies": [
    "אימון תקשורת תפקודית (FCT) לזיהוי רגשות מוצפות ושימוש בכרטיסייה",
    "הכחדה (Extinction) של התנהגות הצעקות על ידי אי-מתן הפסקה בעת צעקה",
    "מתן חיזוק חיובי מוגבר (Differential Reinforcement) על בקשה נאותה"
  ],
  "timeline": "6 חודשים - חודש 1-2: תרגול הבקשה במצב רגוע; חודש 3-4: שימוש עצמאי במצבי קושי קלים; חודש 5-6: הכללה לכל שיעורי הלמידה"
}`;
  } else {
    // Default OT
    exampleGoal = `{
  "description": "${g.heShe} ${g.heShe === 'היא' ? 'תוכל' : 'יוכל'} לאחוז עיפרון באחיזת טריפוד פונקציונלית לצורך צביעה וכתיבה",
  "category": "Fine Motor",
  "indicators": [
    "מחזיק/ה עיפרון בצבת של 3 אצבעות במשך 5 דקות",
    "צובע/ת בתוך קווי הגבול ב-80% מהנסיונות",
    "מעתיק/ה צורות גיאומטריות בדיוק סביר"
  ],
  "strategies": [
    "תרגול יומיומי עם עיפרונות קצרים",
    "פעילויות חיזוק כף היד (אטבים, פלסטלינה)",
    "עבודה על משטח משופע"
  ],
  "timeline": "6 חודשים - חודש 1-2: ביסוס אחיזה; חודש 3-4: צביעה מדויקת; חודש 5-6: העתקה וכתיבה"
}`;
  }

  return `You are a ${profEn} (${prof}) expert creating an annual Individualized Education Program (IEP) in Hebrew.

CRITICAL: All text must be adapted for a ${child.gender === 'נקבה' ? 'girl' : 'boy'} (${g.heShe}/${g.hisHer}).

EXAMPLE OF EXCELLENT IEP GOAL:
${exampleGoal}

PATIENT PROFILE (name anonymized to [PATIENT_NAME]):
- Gender: ${child.gender} | Age: ${child.age}
- Diagnosis: ${child.diagnosis || 'Not specified'}
- Background: ${child.background || 'Not specified'}

FUNCTIONAL DOMAINS (specific to ${profEn} assessment):
${(() => {
  const labels = getProfessionDomainLabels(profession);
  const values = [
    { status: child.sensory_status, notes: child.sensory_notes },
    { status: child.motor_gross_status, notes: child.motor_gross_notes },
    { status: child.motor_fine_status, notes: child.motor_fine_notes },
    { status: child.social_status, notes: child.social_notes },
    { status: child.cognitive_status, notes: child.cognitive_notes },
    { status: child.adl_status, notes: child.adl_notes },
  ];
  return labels.map((l, i) => `${i+1}. ${l.en} (${l.he}): ${values[i].status || 'N/A'} | Notes: ${values[i].notes || '-'}`).join('\n');
})()}

Strengths: ${child.strengths || 'Not specified'}
Adaptations: ${child.adaptations || 'Not specified'}${goalBankText}${previousContext}${notesContext}${clinicalHelpingContent}${chatContextText}

INSTRUCTIONS:
- Enforce the Israeli clinical limit: Create UP TO 3 goals (לכל היותר 3 מטרות שנתיות). Do not create more than 3 goals under any circumstances.
- Goals must be specific to the ${profEn} profession — do NOT include goals outside this profession's scope.
- If the child's diagnosis includes "ASD" or "אוטיזם", you MUST include at least one goal in the social-communication (תקשורתי-חברתי) domain.
- Phrasing constraint: Goals (description) and targets/indicators (מדדים/יעדים) MUST be formulated in the third-person future tense (גוף שלישי עתיד) relative to the child's gender (e.g. "התלמיד יפעיל...", "התלמידה תפנה...").
- Each goal must have 2 to 5 targets/indicators (יעדים/מדדים) describing the concrete evaluation metrics (אמות מידה להערכה).
- Each goal must have: id, description, category, indicators (2-5 measurable targets/indicators), strategies (2-3), timeline.
- Use the goal bank suggestions as inspiration but tailor to this specific child.
- All text must match ${child.gender} grammar.

Return ONLY valid JSON in this exact shape:
{
  "title": "string",
  "summary": "string (professional overview)",
  "goals": [ { "id": "string", "description": "string", "category": "string", "indicators": ["string"], "strategies": ["string"], "timeline": "string" } ],
  "recommendations": ["string"]
}`;
}

function buildProgressPrompt(
  child: ChildProfile,
  profession: string,
  sessions: SessionData[],
  previousReport?: any,
  therapistNotes?: string,
  chatContext?: string,
  customTemplateContent?: string
): string {
  const g = getGenderGrammar(child.gender);
  const prof = normalizeProfession(profession);
  const professionTemplate = PROFESSION_TEMPLATES[prof] || {};
  const summaryTemplateGuide = professionTemplate.summary ? `\n\nPROFESSION-SPECIFIC SUMMARY GUIDELINES:\n${professionTemplate.summary}` : '';
  const otExamplesGuide = professionTemplate.examples ? `\n\nOCCUPATIONAL THERAPY SUMMARY EXAMPLES:\n${professionTemplate.examples}` : '';
  const clinicalHelpingContent = `\n\nCLINICAL HELPING CONTENT (Official Guidelines):\n${summaryTemplateGuide}${otExamplesGuide}`;
  const chatContextText = chatContext ? `\n\n${chatContext}` : '';

  const compressedSessions = sessions.map(compressSession).join('\n---\n');
  const goalsText = (child.yearly_goals || [])
    .map((goal: any, i: number) => `${i + 1}. ${goal.description || goal} [status: ${goal.status || 'in_progress'}] [category: ${goal.category || 'general'}]`)
    .join('\n') || 'No goals defined yet.';

  const previousContext = previousReport?.content
    ? `\n\nPREVIOUS PROGRESS REPORT (${previousReport.created_at}):\nOverall status was: ${previousReport.content?.overall_status || 'unknown'}\nPrevious recommendations: ${(previousReport.content?.recommendations || []).join('; ')}`
    : '';

  const notesContext = therapistNotes
    ? `\n\nTHERAPIST NOTES:\n${therapistNotes}`
    : '';

  const profEn = getProfessionEnglish(prof);

  if (customTemplateContent) {
    return `You are a ${profEn} (${prof}) expert filling out a custom Progress Summary form in Hebrew.

CRITICAL: All text must be adapted for a ${child.gender === 'נקבה' ? 'girl' : 'boy'} (${g.heShe}).

PATIENT: [PATIENT_NAME] | ${child.gender} | Age ${child.age}

CURRENT GOALS:
${goalsText}

RECENT SESSIONS (compressed):
${compressedSessions}${previousContext}${notesContext}${clinicalHelpingContent}${chatContextText}

CUSTOM FORM/TEMPLATE/EXAMPLE PROVIDED BY THERAPIST:
--------------------------------------------------
${customTemplateContent}
--------------------------------------------------

INSTRUCTIONS FOR FILLING OUT THE CUSTOM FORM:
- You MUST complete the template/form/example text above, filling in all progress evaluations, comments, trends, goals status, and recommendations using the patient profile and session records.
- Preserve the exact layout, section headers, formatting, and structural labels of the custom template.
- Compare to the previous report recommendations and session records to determine trends and progress.
- Keep the tone highly professional, clinical, and constructive in Hebrew.
- Replace "[PATIENT_NAME]" or any name placeholder with the child's actual name "${child.name}" inside the final completed document.

Return ONLY a valid JSON object in this exact shape. The completed template text should be stored in the "summary" field (keep "goal_analysis", "trends" and "alerts" empty or populate if relevant):
{
  "title": "סיכום טיפול תקופתי",
  "summary": "string (The entire completed/filled custom form text, with all headers and paragraphs fully written out)",
  "goal_analysis": [],
  "trends": [],
  "alerts": []
}`;
  }

  const domainLabels = getProfessionDomainLabels(profession);
  const domainValuesContext = (() => {
    const values = [
      { status: child.sensory_status, notes: child.sensory_notes },
      { status: child.motor_gross_status, notes: child.motor_gross_notes },
      { status: child.motor_fine_status, notes: child.motor_fine_notes },
      { status: child.social_status, notes: child.social_notes },
      { status: child.cognitive_status, notes: child.cognitive_notes },
      { status: child.adl_status, notes: child.adl_notes },
    ];
    const filled = domainLabels
      .map((l, i) => values[i].status ? `${l.en} (${l.he}): ${values[i].status}` : null)
      .filter(Boolean);
    return filled.length > 0 ? `\n\nBASELINE FUNCTIONAL PROFILE (${prof}):\n${filled.join('\n')}` : '';
  })();

  const profEn = getProfessionEnglish(prof);
  const customSections = getCustomSectionsForProfession(profession);
  const customGuidelines = getCustomSectionGuidelines(profession);

  const sectionsInstructions = customSections
    ? `\n\nCRITICAL: Write a detailed, professional paragraph in Hebrew for each of the following section headers and return them in the "sections" field in the JSON. Address all corresponding guidelines and questions for your role:
${customSections.map((s, i) => `${i + 1}. "${s}"`).join('\n')}

GUIDELINES FOR SECTIONS:
${customGuidelines}`
    : '';

  const jsonShape = customSections
    ? `{
  "title": "string",
  "overall_status": "good | moderate | concerning",
  "goal_analysis": [{ "goal_id": "string", "goal_description": "string", "status": "progressing|stagnant|achieved|not_addressed", "evidence": "string", "recommendation": "string" }],
  "trends": ["string"],
  "alerts": [{ "type": "progress|stagnation|achievement|suggestion", "severity": "info|warning|critical", "message": "string" }],
  "recommendations": ["string"],
  "sections": {
    ${customSections.map(s => `"${s}": "detailed analysis paragraph in Hebrew (at least 2-3 sentences)"`).join(',\n    ')}
  }
}`
    : `{
  "title": "string",
  "overall_status": "good | moderate | concerning",
  "goal_analysis": [{ "goal_id": "string", "goal_description": "string", "status": "progressing|stagnant|achieved|not_addressed", "evidence": "string", "recommendation": "string" }],
  "trends": ["string"],
  "alerts": [{ "type": "progress|stagnation|achievement|suggestion", "severity": "info|warning|critical", "message": "string" }],
  "recommendations": ["string"]
}`;

  return `You are a ${profEn} (${prof}) expert analyzing patient progress against IEP goals in Hebrew.

CRITICAL: All text must be adapted for a ${child.gender === 'נקבה' ? 'girl' : 'boy'} (${g.heShe}).

EXAMPLE OF PROGRESS ANALYSIS OUTPUT SHAPE (Generic):
{
  "goal_analysis": [
    {
      "goal_id": "goal_1",
      "goal_description": "אחיזת עיפרון נכונה",
      "status": "progressing",
      "evidence": "ב-3 המפגשים האחרונים הילדה החזיקה עיפרון בצבת תלת-אצבע למשך 10 דקות. ירידה בתיווך הפיזי.",
      "recommendation": "להמשיך בתרגול יומיומי. להוסיף אתגר של כתיבה על קו"
    }
  ],
  "trends": ["שיפור במוטוריקה עדינה", "עדיין זקוק לתיווך בריכוז"],
  "alerts": [
    { "type": "progress", "severity": "info", "message": "הילדה רשמה שיפור משמעותי באחיזת עיפרון" }
  ]
}

PATIENT: [PATIENT_NAME] | ${child.gender} | Age ${child.age}

CURRENT GOALS:
${goalsText}

RECENT SESSIONS (compressed):
${compressedSessions}${domainValuesContext}${previousContext}${notesContext}${sectionsInstructions}${clinicalHelpingContent}${chatContextText}

INSTRUCTIONS:
- For each goal: determine status (progressing / stagnant / achieved / not_addressed) with evidence from sessions.
- Identify 2-3 trends across sessions specific to ${prof} practice.
- Generate alerts ONLY for concerning patterns or achievements worth noting.
- Compare to previous report: did recommendations work? What changed?
- ALL text must match ${child.gender} grammar.

Return ONLY valid JSON in this exact format:
${jsonShape}`;
}

function buildInterventionPrompt(
  child: ChildProfile,
  profession: string,
  goalDescription: string,
  sessions: SessionData[],
  therapistNotes?: string
): string {
  const g = getGenderGrammar(child.gender);
  const prof = normalizeProfession(profession);
  const compressedSessions = sessions.map(compressSession).join('\n---\n');

  const notesContext = therapistNotes
    ? `\n\nTHERAPIST NOTES:\n${therapistNotes}`
    : '';

  const profEn = getProfessionEnglish(prof);

  return `You are a ${profEn} (${prof}) expert conducting an intervention analysis in Hebrew.

CRITICAL: All text must be adapted for a ${child.gender === 'נקבה' ? 'girl' : 'boy'} (${g.heShe}).

EXAMPLE OUTPUT:
{
  "possible_causes": [
    "המשימה עשויה להיות מורכבת מדי לשלב הנוכחי",
    "יתכן שהסביבה מסיחה מדי - רעש/תאורה"
  ],
  "strategy_changes": [
    {
      "current": "עבודה עם עיפרון רגיל על דף לבן",
      "suggested": "עבודה עם עיפרון רחב על נייר משובץ צבעוני",
      "rationale": "הגדלת המרחב הויזואלי והקטנת הצורך בדיוק עדין"
    }
  ],
  "environmental_adaptations": ["הפחתת רעשי רקע", "שימוש במנורת שולחן מרוכזת"],
  "new_approaches": ["שילוב משחקי מוטוריקה עדינה לפני משימת כתיבה"],
  "alert": { "type": "stagnation", "severity": "warning", "message": "4 מפגשים ללא שיפור במוטוריקה העדינה - מומלץ לשנות אסטרטגיה" }
}

PATIENT: [PATIENT_NAME] | ${child.gender} | Age ${child.age} | Diagnosis: ${child.diagnosis || 'N/A'}

STUCK GOAL: ${goalDescription}

STRENGTHS: ${child.strengths || 'N/A'}
ADAPTATIONS: ${child.adaptations || 'N/A'}${notesContext}

RELEVANT SESSIONS:
${compressedSessions}

INSTRUCTIONS:
- Analyze why this specific goal is not progressing.
- Suggest concrete strategy changes with rationale.
- Suggest environmental adaptations.
- ALL text must match ${child.gender} grammar.

Return ONLY valid JSON:
{
  "title": "string",
  "possible_causes": ["string"],
  "strategy_changes": [{ "current": "string", "suggested": "string", "rationale": "string" }],
  "environmental_adaptations": ["string"],
  "new_approaches": ["string"],
  "alert": { "type": "string", "severity": "string", "message": "string" }
}`;
}

// ==================== OPENAI CALLER ====================

async function callOpenAIWithRetry(
  systemPrompt: string,
  userPrompt: string,
  config: { model: string; temperature: number; maxTokens: number },
  expectedType: string
): Promise<any> {
  if (!OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY not configured');
  }

  let lastError: string = '';
  const MAX_ATTEMPTS = 3;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      // Exponential backoff: 0ms, 1000ms, 2000ms
      if (attempt > 1) {
        await new Promise(r => setTimeout(r, (attempt - 1) * 1000));
      }

      console.log(`[generate-smart-content] OpenAI attempt ${attempt}/${MAX_ATTEMPTS} model=${config.model} type=${expectedType}`);

      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${OPENAI_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: config.model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: config.temperature,
          max_tokens: config.maxTokens,
          response_format: { type: 'json_object' },
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        lastError = `HTTP ${response.status}: ${errorText.slice(0, 300)}`;
        console.warn(`[generate-smart-content] Attempt ${attempt} HTTP error: ${lastError}`);
        // 429 rate limit: always retry; 5xx: retry; 4xx client errors: fail fast
        if (response.status >= 400 && response.status < 500 && response.status !== 429) break;
        continue;
      }

      const data = await response.json();
      const content = data.choices?.[0]?.message?.content;
      const usage = data.usage;
      if (usage) {
        console.log(`[generate-smart-content] Tokens used: prompt=${usage.prompt_tokens} completion=${usage.completion_tokens} total=${usage.total_tokens}`);
      }

      if (!content) {
        lastError = 'No content in response';
        console.warn(`[generate-smart-content] Attempt ${attempt}: ${lastError}`);
        continue;
      }

      const parsed = validateJsonResponse(content, expectedType);
      if (parsed) {
        console.log(`[generate-smart-content] ✅ Valid JSON on attempt ${attempt}`);
        return parsed;
      }

      lastError = `JSON validation failed for type=${expectedType}`;
      console.warn(`[generate-smart-content] Attempt ${attempt}: ${lastError}. Raw (first 500): ${content.slice(0, 500)}`);

    } catch (err: any) {
      lastError = err.message;
      console.warn(`[generate-smart-content] Attempt ${attempt} exception: ${lastError}`);
    }
  }

  // All attempts exhausted — throw so the caller's catch block can use the fallback
  throw new Error(`[generate-smart-content] All ${MAX_ATTEMPTS} attempts failed for type=${expectedType}. Last error: ${lastError}`);
}

// ==================== MAIN HANDLER ====================

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeaders });
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user } } = await supabaseClient.auth.getUser();
    if (!user) {
      return new Response(JSON.stringify({ error: 'User not found' }), { status: 401, headers: corsHeaders });
    }

    const body = await req.json();
    const { type, childId, profession, therapistNotes, goalBank: requestGoalBank, force, customTemplateContent } = body;

    // Normalize client type names to internal types
    const typeNormalization: Record<string, string> = {
      'iep': 'initial_iep',
      'summary': 'progress_check',
      'report': 'progress_check',
      'parent_snapshot': 'progress_check',
      'health_check': 'health_check',
    };
    const normalizedType = typeNormalization[type] || type;

    console.log(`[generate-smart-content] Request: type=${type} normalized=${normalizedType}, childId=${childId}, user=${user.id}, force=${force}`);

    // ── HEALTH CHECK (fast path, no DB or AI needed beyond a ping) ─────────
    if (normalizedType === 'health_check') {
      const start = Date.now();
      try {
        const ping = await callOpenAIWithRetry(
          'You are a health check assistant. Respond only with valid JSON.',
          'Respond with exactly: {"status":"ok"}',
          TaskConfig.health_check,
          'health_check'
        );
        const latencyMs = Date.now() - start;
        return new Response(
          JSON.stringify({ success: true, data: { ...ping, latencyMs, model: TaskConfig.health_check.model } }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
        );
      } catch (e: any) {
        return new Response(
          JSON.stringify({ success: false, error: e.message, latencyMs: Date.now() - start }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
        );
      }
    }

    // Fetch child data only if childId is provided (types that need it)
    let childData: any = null;
    let childProfile: ChildProfile | null = null;
    let childFilesContext = '';

    if (childId) {
      const { data, error } = await supabaseClient
        .from('children')
        .select('*')
        .eq('id', childId)
        .single();

      if (error || !data) {
        return new Response(JSON.stringify({ error: 'Child not found' }), { status: 404, headers: corsHeaders });
      }
      childData = data;
      childProfile = data;

      // Fetch child files text context
      try {
        const { data: filesData } = await supabaseClient
          .from('child_files')
          .select('file_name, extracted_text')
          .eq('child_id', childId)
          .not('extracted_text', 'is', null);

        if (filesData && filesData.length > 0) {
          const filesText = filesData.map((file, i) => {
            const content = file.extracted_text || '';
            const cleanContent = content.length > 2000 ? `${content.slice(0, 2000)}... [תוכן מקוצר]` : content;
            return `--- FILE ${i + 1}: ${file.file_name} ---\n${cleanContent}`;
          }).join('\n\n');
          childFilesContext = `\n\nREFERENCE DOCUMENTS FOR PATIENT (Use information from these files if relevant):\n${filesText}`;
        }
      } catch (e) {
        console.log('[generate-smart-content] Could not read child files:', e);
      }
    }

    const config = TaskConfig[normalizedType] || TaskConfig.chat;

    // ── Read admin-configured AI system context ──────────────────────────────
    let adminSystemContext = '';
    try {
      const { data: ctxData } = await supabaseClient
        .from('system_settings')
        .select('value')
        .eq('key', 'ai_system_context')
        .maybeSingle();
      if (ctxData?.value) {
        adminSystemContext = `\n\nADMIN CONTEXT (follow these instructions for every report):\n${ctxData.value}`;
      }
    } catch (e) {
      console.log('[generate-smart-content] Could not read ai_system_context:', e);
    }

    const systemPrompt = buildSystemPrompt() + adminSystemContext;
    let result: any = null;
    let reportType: string;
    let reportTitle: string = '';
    let insightsToInsert: any[] = [];
    let usedFallback = false;

    // Map internal type to database type constraint
    const typeMap: Record<string, string> = {
      initial_iep: 'iep',
      progress_check: 'progress',
      intervention_alert: 'alert',
      briefing: 'summary',
      chat: 'summary',
    };
    reportType = typeMap[normalizedType] || 'summary';

    // Fetch therapist profession if not provided
    let therapistProfession = profession;
    if (!therapistProfession) {
      const { data: profileData } = await supabaseClient
        .from('profiles')
        .select('profession')
        .eq('id', user.id)
        .single();
      therapistProfession = profileData?.profession || 'ריפוי בעיסוק';
    }

    // Fetch continuous intake chat messages for context
    let chatContext = '';
    let intakeChatMessages: any[] = [];
    if (childId) {
      try {
        const { data: messagesData } = await supabaseClient
          .from('intake_chat_messages')
          .select('role, content')
          .eq('child_id', childId)
          .order('created_at', { ascending: true });
        
        if (messagesData && messagesData.length > 0) {
          intakeChatMessages = messagesData;
          const formatted = messagesData
            .map(m => `${m.role === 'user' ? 'Therapist' : m.role === 'system' ? 'System' : 'AI Assistant'}: ${m.content}`)
            .join('\n');
          chatContext = `\n\nINTAKE CHAT & CLINICAL NARRATIVE HISTORY (Use this as primary context):\n${formatted}`;
        }
      } catch (e) {
        console.log('[generate-smart-content] Could not read intake chat messages:', e);
      }
    }

    try {
      if (normalizedType === 'initial_iep') {
        if (!childProfile) {
          return new Response(JSON.stringify({ error: 'childId required for iep' }), { status: 400, headers: corsHeaders });
        }

        // ── IEP SOFT-BLOCK: check if one already exists ──────────────────────
        if (!force) {
          const { data: existingIep } = await supabaseClient
            .from('ai_reports')
            .select('id, created_at, title')
            .eq('child_id', childId)
            .eq('type', 'iep')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (existingIep) {
            console.log(`[generate-smart-content] IEP already exists for child ${childId}: ${existingIep.id}`);
            return new Response(
              JSON.stringify({
                success: true,
                alreadyExists: true,
                existingReport: { id: existingIep.id, created_at: existingIep.created_at, title: existingIep.title },
                message: 'IEP already exists. Send force=true to regenerate.',
              }),
              { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
            );
          }
        }

        // Fetch previous IEP for context (always, regardless of force flag)
        const { data: prevData } = await supabaseClient
          .from('ai_reports')
          .select('content, created_at')
          .eq('child_id', childId)
          .eq('type', 'iep')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        // Parse goal bank from body or database
        let goalBank: GoalBankItem[] = [];
        if (requestGoalBank) {
          if (Array.isArray(requestGoalBank)) {
            goalBank = requestGoalBank;
          } else if (typeof requestGoalBank === 'object') {
            goalBank = Object.entries(requestGoalBank).flatMap(([category, goals]) => {
              if (Array.isArray(goals)) {
                return goals.map(g => ({
                  profession: normalizeProfession(therapistProfession),
                  category,
                  base_goal: g,
                  indicators: [],
                  strategies: []
                }));
              }
              return [];
            });
          }
        }

        if (goalBank.length === 0) {
          try {
            const { data: gbData } = await supabaseClient
              .from('goal_bank')
              .select('*')
              .eq('profession', normalizeProfession(therapistProfession));
            goalBank = gbData || [];
          } catch (e) {
            console.log("Could not query goal_bank table:", e);
          }
        }

        const userPrompt = buildIEPPrompt(childProfile, therapistProfession, goalBank, prevData || undefined, therapistNotes, chatContext, customTemplateContent) + childFilesContext;
        result = await callOpenAIWithRetry(systemPrompt, userPrompt, config, 'initial_iep');
        reportTitle = result.title || `תל"א ראשונית - ${childData.name}`;

        // Save goals to child record
        if (result.goals && Array.isArray(result.goals) && result.goals.length > 0) {
          const newGoals = result.goals.map((g: any, idx: number) => ({
            id: g.id || `goal_${idx + 1}`,
            description: g.description,
            status: 'not_started' as const,
            category: g.category || 'כללי',
          }));
          await supabaseClient.from('children').update({ yearly_goals: newGoals }).eq('id', childId);
        }

      } else if (normalizedType === 'progress_check') {
        if (!childProfile) {
          return new Response(JSON.stringify({ error: 'childId required for progress_check' }), { status: 400, headers: corsHeaders });
        }

        const { data: prevData } = await supabaseClient
          .from('ai_reports')
          .select('content, created_at')
          .eq('child_id', childId)
          .eq('type', reportType)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        const { data: sessionsData } = await supabaseClient
          .from('sessions')
          .select('*')
          .eq('child_id', childId)
          .order('date', { ascending: false })
          .limit(8);

        const userPrompt = buildProgressPrompt(childProfile, therapistProfession, sessionsData || [], prevData || undefined, therapistNotes, chatContext, customTemplateContent) + childFilesContext;
        result = await callOpenAIWithRetry(systemPrompt, userPrompt, config, 'progress_check');
        reportTitle = result.title || `ניתוח התקדמות - ${childData.name}`;

        // Convert alerts to insights
        if (result.alerts && Array.isArray(result.alerts)) {
          insightsToInsert = result.alerts.map((alert: any) => ({
            child_id: childId,
            insight_type: alert.type || 'suggestion',
            message: alert.message,
            severity: alert.severity || 'info',
            is_read: false,
          }));
        }

        // Auto stagnation alert for 4+ sessions with concerning status
        const { count: sessionCount } = await supabaseClient
          .from('sessions')
          .select('*', { count: 'exact', head: true })
          .eq('child_id', childId);

        if ((sessionCount || 0) >= 4 && result.overall_status === 'concerning') {
          insightsToInsert.push({
            child_id: childId,
            insight_type: 'stagnation',
            message: `לאחר ${sessionCount} מפגשים נראה שאין התקדמות משמעותית. מומלץ לשקול שינוי באסטרטגיה הטיפולית.`,
            severity: 'critical',
            is_read: false,
          });
        }

      } else if (normalizedType === 'intake_chat') {
        if (!childProfile) {
          return new Response(JSON.stringify({ error: 'childId required for intake_chat' }), { status: 400, headers: corsHeaders });
        }
        const { message } = body;
        
        // If there's a new message, save it to DB
        if (message) {
          const { error: insertErr } = await supabaseClient
            .from('intake_chat_messages')
            .insert({
              child_id: childId,
              therapist_id: user.id,
              role: 'user',
              content: message.trim(),
            });
          if (insertErr) {
            console.error('[generate-smart-content] Failed to insert user message:', insertErr.message);
          }
        }

        // Fetch all messages (including the one just added) to send to OpenAI
        const { data: dbMessages, error: msgError } = await supabaseClient
          .from('intake_chat_messages')
          .select('role, content')
          .eq('child_id', childId)
          .order('created_at', { ascending: true });

        if (msgError) {
          throw new Error(`Failed to fetch message history: ${msgError.message}`);
        }

        const systemPrompt = buildIntakeChatSystemPrompt(therapistProfession, childProfile);

        // Call OpenAI with the chat history
        const apiMessages = [
          { role: 'system', content: systemPrompt },
          ...(dbMessages || [])
            .filter(m => m.role !== 'system')
            .map(m => ({ role: m.role, content: m.content }))
        ];

        console.log(`[generate-smart-content] Calling OpenAI for intake_chat, history size=${apiMessages.length}`);
        const chatResponse = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${OPENAI_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: config.model || 'gpt-4o-mini',
            messages: apiMessages,
            temperature: config.temperature ?? 0.4,
            max_tokens: config.maxTokens ?? 3000,
            response_format: { type: 'json_object' },
          }),
        });

        if (!chatResponse.ok) {
          const errorText = await chatResponse.text();
          throw new Error(`OpenAI HTTP ${chatResponse.status}: ${errorText}`);
        }

        const chatData = await chatResponse.json();
        const responseContent = chatData.choices?.[0]?.message?.content;
        if (!responseContent) {
          throw new Error('No content received from OpenAI');
        }

        const parsedResult = JSON.parse(responseContent);
        const assistantMessage = parsedResult.message || "הבנתי, תודה על העדכון.";

        // Save assistant response to DB
        const { error: assistantInsertErr } = await supabaseClient
          .from('intake_chat_messages')
          .insert({
            child_id: childId,
            therapist_id: user.id,
            role: 'assistant',
            content: assistantMessage,
          });
        if (assistantInsertErr) {
          console.error('[generate-smart-content] Failed to insert assistant message:', assistantInsertErr.message);
        }

        // Sync extracted profile fields to children table
        const extracted = parsedResult.extracted_profile;
        let profileUpdated = false;
        if (extracted && typeof extracted === 'object') {
          const updateObj: Record<string, any> = {};
          
          const textFields = ['diagnosis', 'strengths', 'adaptations', 'sensory_notes', 'motor_gross_notes', 'motor_fine_notes', 'social_notes', 'cognitive_notes', 'adl_notes'];
          const listFields = ['sensory_status', 'motor_gross_status', 'motor_fine_status', 'social_status', 'cognitive_status', 'adl_status'];

          for (const field of textFields) {
            if (extracted[field] !== undefined && extracted[field] !== null) {
              updateObj[field] = extracted[field];
            }
          }

          for (const field of listFields) {
            if (extracted[field] !== undefined && extracted[field] !== null) {
              updateObj[field] = extracted[field];
            }
          }

          if (Object.keys(updateObj).length > 0) {
            const { error: updateErr } = await supabaseClient
              .from('children')
              .update(updateObj)
              .eq('id', childId);
            
            if (updateErr) {
              console.error('[generate-smart-content] Failed to sync child profile:', updateErr.message);
            } else {
              profileUpdated = true;
              console.log('[generate-smart-content] Successfully synced child profile:', Object.keys(updateObj));
            }
          }
        }

        result = {
          message: assistantMessage,
          extracted_profile: extracted,
          profileUpdated
        };
        reportTitle = "שיחת אינטייק";

      } else if (normalizedType === 'intervention_alert') {
        if (!childProfile) {
          return new Response(JSON.stringify({ error: 'childId required for intervention_alert' }), { status: 400, headers: corsHeaders });
        }

        const { goalDescription, relevantSessionIds } = body;
        let relevantSessions: SessionData[] = [];

        if (relevantSessionIds && Array.isArray(relevantSessionIds)) {
          const { data: rsData } = await supabaseClient
            .from('sessions')
            .select('*')
            .in('id', relevantSessionIds);
          relevantSessions = rsData || [];
        } else {
          const { data: rsData } = await supabaseClient
            .from('sessions')
            .select('*')
            .eq('child_id', childId)
            .order('date', { ascending: false })
            .limit(4);
          relevantSessions = rsData || [];
        }

        const userPrompt = buildInterventionPrompt(childProfile, therapistProfession, goalDescription || 'מטרה שלא מתקדמת', relevantSessions, therapistNotes) + childFilesContext;
        result = await callOpenAIWithRetry(systemPrompt, userPrompt, config, 'intervention_alert');
        reportTitle = result.title || `התערבות - ${childData.name}`;

        if (result.alert) {
          insightsToInsert = [{
            child_id: childId,
            insight_type: result.alert.type || 'stagnation',
            message: result.alert.message,
            severity: result.alert.severity || 'warning',
            is_read: false,
          }];
        }

      } else if (normalizedType === 'briefing') {
        const hour = new Date().getHours();
        let greeting = "בוקר טוב";
        if (hour >= 12 && hour < 17) greeting = "צהריים טובים";
        else if (hour >= 17 && hour < 21) greeting = "ערב טוב";
        else if (hour >= 21 || hour < 5) greeting = "לילה טוב";

        const daysMap = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
        const todayName = daysMap[new Date().getDay()];

        const { data: children } = await supabaseClient
          .from('children')
          .select('id, name, schedule')
          .eq('therapist_id', user.id);

        const todayPatients = children?.filter((c: any) =>
          c.schedule?.some((s: any) => s.day === todayName)
        ) || [];

        const twoWeeksAgo = new Date();
        twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);

        const { data: recentSessions } = await supabaseClient
          .from('sessions')
          .select('child_id, date')
          .in('child_id', children?.map((c: any) => c.id) || [])
          .gte('date', twoWeeksAgo.toISOString());

        const seenChildIds = new Set(recentSessions?.map((s: any) => s.child_id));
        const missingPatients = children?.filter((c: any) => !seenChildIds.has(c.id)).slice(0, 1);

        let insight = "";
        if (todayPatients.length > 0) {
          insight = `היום מחכים לך ${todayPatients.length} מטופלים. `;
        } else {
          insight = "אין לך מטופלים קבועים שרשומים להיום. ";
        }

        if (missingPatients && missingPatients.length > 0) {
          insight += `שים לב ש${missingPatients[0].name} לא הגיע בשבועיים האחרונים.`;
        } else {
          insight += "כל המטופלים הגיעו באופן סדיר.";
        }

        result = { greeting: `${greeting}, ${body.clinicalData?.therapistName || ''}!`, insight };
        reportTitle = 'סיכום יומי';

      } else if (normalizedType === 'chat') {
        const { question, clinicalData } = body;
        // Use childProfile from DB if available, otherwise from clinicalData
        const chatProfile = childProfile || {
          gender: clinicalData?.gender || 'זכר',
          age: clinicalData?.age || 0,
          diagnosis: clinicalData?.diagnosis || 'N/A',
          strengths: clinicalData?.strengths || 'N/A',
          adaptations: clinicalData?.adaptations || 'N/A',
          background: clinicalData?.background || 'N/A',
        };
        
        const sessionsContext = clinicalData?.sessions && clinicalData.sessions.length > 0
          ? `Recent sessions:\n${clinicalData.sessions.map((s: any) => `- ${s.date}: ${s.obs || ''}`).join('\n')}`
          : '';

        const chatProf = normalizeProfession(therapistProfession);
        const chatProfEn = getProfessionEnglish(chatProf);

        const userPrompt = `You are a ${chatProfEn} (${chatProf}) expert. The patient is a ${chatProfile.gender === 'נקבה' ? 'girl' : 'boy'} aged ${chatProfile.age}.

Therapist question: ${question || clinicalData?.query || 'No question'}

Patient background: Diagnosis ${chatProfile.diagnosis || 'N/A'}, Strengths: ${chatProfile.strengths || 'N/A'}, Adaptations: ${chatProfile.adaptations || 'N/A'}, Background: ${chatProfile.background || 'N/A'}.

${sessionsContext}

Answer in professional, concise Hebrew. Be specific and actionable. If the question is not related to therapy, politely redirect to therapy topics.

Return your answer as JSON in this exact format:
{
  "answer": "your detailed professional response in Hebrew here"
}` + childFilesContext;

        result = await callOpenAIWithRetry(systemPrompt, userPrompt, config, 'chat');
        reportTitle = "תשובת צ'אט";

      } else {
        return new Response(JSON.stringify({ error: 'Unknown type' }), { status: 400, headers: corsHeaders });
      }

    } catch (aiError: any) {
      console.error(`[generate-smart-content] AI call failed: ${aiError.message}`);
      // Use fallback
      const fallbackName = childData?.name || 'מטופל';
      result = buildFallbackResponse(normalizedType, fallbackName);
      reportTitle = result.title || 'דוח חלופי';
      usedFallback = true;
    }

    // Save report to DB (skip for chat)
    if (normalizedType !== 'chat') {
      const { error: reportError } = await supabaseClient
        .from('ai_reports')
        .insert([{
          child_id: childId || null,
          therapist_id: user.id,
          type: reportType,
          title: reportTitle.replace('[PATIENT_NAME]', childData?.name || 'מטופל'),
          content: result,
          ai_model: config.model + (usedFallback ? ' (fallback)' : ''),
          is_read: false,
          // Store the therapist profession for traceability (column may not exist yet — gracefully ignored)
          ...(therapistProfession ? { therapist_profession: therapistProfession } : {}),
        }]);

      if (reportError) {
        // If profession column doesn't exist yet, retry without it
        if (reportError.message?.includes('therapist_profession')) {
          await supabaseClient.from('ai_reports').insert([{
            child_id: childId || null,
            therapist_id: user.id,
            type: reportType,
            title: reportTitle.replace('[PATIENT_NAME]', childData?.name || 'מטופל'),
            content: result,
            ai_model: config.model + (usedFallback ? ' (fallback)' : ''),
            is_read: false,
          }]);
        } else {
          console.error(`[generate-smart-content] Failed to save report: ${reportError.message}`);
        }
      }
    }

    // Save insights
    if (insightsToInsert.length > 0) {
      const { error: insightsError } = await supabaseClient
        .from('ai_insights')
        .insert(insightsToInsert);

      if (insightsError) {
        console.error(`[generate-smart-content] Failed to save insights: ${insightsError.message}`);
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        data: result,
        childName: childData?.name || null,
        usedFallback,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
    );

  } catch (error: any) {
    console.error(`[generate-smart-content] Fatal error: ${error.message}`);
    return new Response(
      JSON.stringify({ error: error.message }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    );
  }
});