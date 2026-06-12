// @ts-nocheck
import { serve } from "https://deno.land/std@0.190.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0'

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
  initial_iep: { model: 'gpt-4o', temperature: 0.5, maxTokens: 8000 },
  progress_check: { model: 'gpt-4o-mini', temperature: 0.25, maxTokens: 5000 },
  intervention_alert: { model: 'gpt-4o-mini', temperature: 0.3, maxTokens: 4000 },
  briefing: { model: 'gpt-4o-mini', temperature: 0.4, maxTokens: 2000 },
  chat: { model: 'gpt-4o-mini', temperature: 0.5, maxTokens: 3000 },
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
  const map: Record<string, string> = {
    'ריפוי בעיסוק': 'ריפוי בעיסוק',
    'קלינאית תקשורת': 'קלינאית תקשורת',
    'קלינאי תקשורת': 'קלינאית תקשורת',
    'מחנך': 'מחנך',
    'מחנכת': 'מחנך',
  };
  return map[profession] || profession;
}

function compressSession(session: SessionData): string {
  const date = new Date(session.date).toLocaleDateString('he-IL');
  const text = session.observations || '';
  // Extract key metrics
  const cooperation = text.match(/שיתוף פעולה[:\*]*\s*([^\n]+)/i)?.[1]?.trim() || '';
  const focus = text.match(/מיקוד וריכוז[:\*]*\s*([^\n]+)/i)?.[1]?.trim() || '';
  const progress = text.match(/התקדמות במפגש[:\*]*\s*([^\n]+)/i)?.[1]?.trim() || '';
  const notesMatch = text.match(/הערות נוספות[:\*]*\n?([\s\S]*)/i);
  const notes = notesMatch ? notesMatch[1].trim().slice(0, 200) : '';

  let summary = `מפגש ${date}:`;
  if (cooperation) summary += ` שיתוף פעולה ${cooperation}.`;
  if (focus) summary += ` ריכוז ${focus}.`;
  if (progress) summary += ` התקדמות ${progress}.`;
  if (notes) summary += ` הערות: ${notes}`;
  return summary || `מפגש ${date}: ${text.slice(0, 300)}`;
}

function validateJsonResponse(text: string, expectedType: string): any | null {
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object') return null;

    // Type-specific validation
    if (expectedType === 'initial_iep') {
      if (!Array.isArray(parsed.goals) || parsed.goals.length === 0) return null;
      for (const g of parsed.goals) {
        if (!g.description || !g.category) return null;
      }
    }
    if (expectedType === 'progress_check') {
      if (!Array.isArray(parsed.goal_analysis)) return null;
    }
    if (expectedType === 'intervention_alert') {
      if (!parsed.alert || !parsed.alert.message) return null;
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

function buildIEPPrompt(
  child: ChildProfile,
  profession: string,
  goalBank: GoalBankItem[],
  previousReport?: any,
  therapistNotes?: string
): string {
  const g = getGenderGrammar(child.gender);
  const prof = normalizeProfession(profession);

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

  return `You are a ${prof} expert creating an annual Individualized Education Program (IEP) in Hebrew.

CRITICAL: All text must be adapted for a ${child.gender === 'נקבה' ? 'girl' : 'boy'} (${g.heShe}/${g.hisHer}).

EXAMPLE OF EXCELLENT IEP GOAL:
{
  "description": "הילדה תוכל לאחוז עיפרון בצבת תלת-אצבע באופן עצמאי לצורך צביעה וכתיבה",
  "category": "motor_fine",
  "indicators": [
    "מחזיקה עיפרון בצבת של 3 אצבעות במשך 5 דקות רצופות",
    "צובעת בתוך קווי הגבול ב-80% מהנסיונות",
    "כותבת את שמה ב-3 אותיות ללא עזרה"
  ],
  "strategies": [
    "תרגול יומיומי עם עיפרונות קצרים ורחבים",
    "פעילויות חיזוק שרירי כף היד (פלסטלינה, לישה)",
    "שימוש במכחולים וכלי צבע לפני מעבר לעיפרון"
  ],
  "timeline": "6 חודשים - שלב ראשון: אחיזה נכונה; שלב שני: דיוק בצביעה; שלב שלישי: כתיבה"
}

PATIENT PROFILE (name anonymized to [PATIENT_NAME]):
- Gender: ${child.gender} | Age: ${child.age}
- Diagnosis: ${child.diagnosis || 'Not specified'}
- Background: ${child.background || 'Not specified'}

FUNCTIONAL DOMAINS:
1. Sensory: ${child.sensory_status || 'N/A'} | Notes: ${child.sensory_notes || '-'}
2. Gross Motor: ${child.motor_gross_status || 'N/A'} | Notes: ${child.motor_gross_notes || '-'}
3. Fine Motor: ${child.motor_fine_status || 'N/A'} | Notes: ${child.motor_fine_notes || '-'}
4. Social: ${child.social_status || 'N/A'} | Notes: ${child.social_notes || '-'}
5. Cognitive: ${child.cognitive_status || 'N/A'} | Notes: ${child.cognitive_notes || '-'}
6. ADL: ${child.adl_status || 'N/A'} | Notes: ${child.adl_notes || '-'}

Strengths: ${child.strengths || 'Not specified'}
Adaptations: ${child.adaptations || 'Not specified'}${goalBankText}${previousContext}${notesContext}

INSTRUCTIONS:
- Create 3-5 measurable annual goals relevant to ${prof}.
- Each goal must have: id, description, category, indicators (2-3 measurable), strategies (2-3), timeline.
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
  therapistNotes?: string
): string {
  const g = getGenderGrammar(child.gender);
  const prof = normalizeProfession(profession);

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

  return `You are a ${prof} expert analyzing patient progress against IEP goals in Hebrew.

CRITICAL: All text must be adapted for a ${child.gender === 'נקבה' ? 'girl' : 'boy'} (${g.heShe}).

EXAMPLE OF PROGRESS ANALYSIS OUTPUT:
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
${compressedSessions}${previousContext}${notesContext}

INSTRUCTIONS:
- For each goal: determine status (progressing / stagnant / achieved / not_addressed) with evidence from sessions.
- Identify 2-3 trends across sessions.
- Generate alerts ONLY for concerning patterns or achievements worth noting.
- Compare to previous report: did recommendations work? What changed?
- ALL text must match ${child.gender} grammar.

Return ONLY valid JSON:
{
  "title": "string",
  "overall_status": "good | moderate | concerning",
  "goal_analysis": [{ "goal_id": "string", "goal_description": "string", "status": "progressing|stagnant|achieved|not_addressed", "evidence": "string", "recommendation": "string" }],
  "trends": ["string"],
  "alerts": [{ "type": "progress|stagnation|achievement|suggestion", "severity": "info|warning|critical", "message": "string" }],
  "recommendations": ["string"]
}`;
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

  return `You are a ${prof} expert conducting an intervention analysis in Hebrew.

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

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      console.log(`[generate-smart-content] OpenAI attempt ${attempt} with ${config.model}`);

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
        lastError = `HTTP ${response.status}: ${errorText}`;
        console.warn(`[generate-smart-content] Attempt ${attempt} failed: ${lastError}`);
        if (attempt === 1) continue;
        break;
      }

      const data = await response.json();
      const content = data.choices?.[0]?.message?.content;

      if (!content) {
        lastError = 'No content in response';
        console.warn(`[generate-smart-content] Attempt ${attempt}: ${lastError}`);
        if (attempt === 1) continue;
        break;
      }

      const parsed = validateJsonResponse(content, expectedType);
      if (parsed) {
        console.log(`[generate-smart-content] Successfully parsed JSON on attempt ${attempt}`);
        return parsed;
      }

      lastError = 'JSON validation failed';
      console.warn(`[generate-smart-content] Attempt ${attempt}: ${lastError}. Raw: ${content.slice(0, 500)}`);
      if (attempt === 1) continue;

    } catch (err: any) {
      lastError = err.message;
      console.warn(`[generate-smart-content] Attempt ${attempt} exception: ${lastError}`);
      if (attempt === 1) continue;
    }
  }

  throw new Error(`OpenAI failed after retries: ${lastError}`);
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
    const { type, childId, profession, therapistNotes } = body;

    // Normalize client type names to internal types
    const typeNormalization: Record<string, string> = {
      'iep': 'initial_iep',
      'summary': 'progress_check',
      'report': 'progress_check',
      'parent_snapshot': 'progress_check',
    };
    const normalizedType = typeNormalization[type] || type;

    console.log(`[generate-smart-content] Request: type=${type} normalized=${normalizedType}, childId=${childId}, user=${user.id}`);

    // Fetch child data only if childId is provided (types that need it)
    let childData: any = null;
    let childProfile: ChildProfile | null = null;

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
    }

    const config = TaskConfig[normalizedType] || TaskConfig.chat;
    const systemPrompt = buildSystemPrompt();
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

    try {
      if (normalizedType === 'initial_iep') {
        if (!childProfile) {
          return new Response(JSON.stringify({ error: 'childId required for iep' }), { status: 400, headers: corsHeaders });
        }

        // Fetch previous report of same type for context
        const { data: prevData } = await supabaseClient
          .from('ai_reports')
          .select('content, created_at')
          .eq('child_id', childId)
          .eq('type', reportType)
          .order('created_at', { ascending: false })
          .limit(1)
          .single();

        // Fetch goal bank if relevant
        const { data: gbData } = await supabaseClient
          .from('goal_bank')
          .select('*')
          .eq('profession', normalizeProfession(therapistProfession));
        const goalBank: GoalBankItem[] = gbData || [];

        const userPrompt = buildIEPPrompt(childProfile, therapistProfession, goalBank, prevData || undefined, therapistNotes);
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
          .single();

        const { data: sessionsData } = await supabaseClient
          .from('sessions')
          .select('*')
          .eq('child_id', childId)
          .order('date', { ascending: false })
          .limit(8);

        const userPrompt = buildProgressPrompt(childProfile, therapistProfession, sessionsData || [], prevData || undefined, therapistNotes);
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

        const userPrompt = buildInterventionPrompt(childProfile, therapistProfession, goalDescription || 'מטרה שלא מתקדמת', relevantSessions, therapistNotes);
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

        const userPrompt = `You are a ${normalizeProfession(therapistProfession)} expert. The patient is a ${chatProfile.gender === 'נקבה' ? 'girl' : 'boy'} aged ${chatProfile.age}.

Therapist question: ${question || clinicalData?.query || 'No question'}

Patient background: Diagnosis ${chatProfile.diagnosis || 'N/A'}, Strengths: ${chatProfile.strengths || 'N/A'}, Adaptations: ${chatProfile.adaptations || 'N/A'}, Background: ${chatProfile.background || 'N/A'}.

${sessionsContext}

Answer in professional, concise Hebrew. Be specific and actionable. If the question is not related to therapy, politely redirect to therapy topics.

Return your answer as JSON in this exact format:
{
  "answer": "your detailed professional response in Hebrew here"
}`;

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
        }]);

      if (reportError) {
        console.error(`[generate-smart-content] Failed to save report: ${reportError.message}`);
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