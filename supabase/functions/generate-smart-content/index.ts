import { serve } from "https://deno.land/std@0.190.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY');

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

function getGenderGrammar(gender: string): { pronoun: string; suffix: string; verbPast: string; verbPresent: string; adj: string } {
  if (gender === 'נקבה') {
    return {
      pronoun: 'היא',
      suffix: 'ת',
      verbPast: 'ה',
      verbPresent: 'ת',
      adj: 'מוכשרת',
    };
  }
  return {
    pronoun: 'הוא',
    suffix: '',
    verbPast: '',
    verbPresent: '',
    adj: 'מוכשר',
  };
}

function buildInitialIEPPrompt(child: ChildProfile, profession: string): string {
  const g = getGenderGrammar(child.gender);
  const professionMap: Record<string, string> = {
    'ריפוי בעיסוק': 'ריפוי בעיסוק',
    'קלינאית תקשורת': 'קלינאית תקשורת',
    'קלינאי תקשורת': 'קלינאי תקשורת',
    'מחנך': 'חינוך',
    'מחנכת': 'חינוך',
  };
  const profHebrew = professionMap[profession] || profession || 'ריפוי בעיסוק';

  return `אתה מומחה ב${profHebrew} המכין תוכנית לימודים אישית (תל"א) שנתית.

הנחיות קריטיות:
- התאם את כל הטקסט ל${child.gender === 'נקבה' ? 'ילדה' : 'ילד'} (${g.pronoun}). השתמש בצורות נקבה/זכר בהתאם.
- התאם את המטרות למקצוע: ${profHebrew}.
- המטרות חייבות להיות מדידות, ברות-השגה, ורלוונטיות לפרופיל.

פרופיל המטופל (שם מוחלף ב-[PATIENT_NAME]):
- מין: ${child.gender}
- גיל: ${child.age}
- אבחנה: ${child.diagnosis || 'לא צוין'}
- רקע רפואי/התפתחותי: ${child.background || 'לא צוין'}

תחומי תפקוד:
1. חושי: ${child.sensory_status || 'לא צוין'} | הערות: ${child.sensory_notes || '-'}
2. מוטוריקה גסה: ${child.motor_gross_status || 'לא צוין'} | הערות: ${child.motor_gross_notes || '-'}
3. מוטוריקה עדינה: ${child.motor_fine_status || 'לא צוין'} | הערות: ${child.motor_fine_notes || '-'}
4. חברתי: ${child.social_status || 'לא צוין'} | הערות: ${child.social_notes || '-'}
5. קוגניטיבי: ${child.cognitive_status || 'לא צוין'} | הערות: ${child.cognitive_notes || '-'}
6. תפקודי יומיום (ADL): ${child.adl_status || 'לא צוין'} | הערות: ${child.adl_notes || '-'}

חוזקות: ${child.strengths || 'לא צוין'}
התאמות סביבתיות: ${child.adaptations || 'לא צוין'}

אנא החזר JSON בלבד ללא טקסט נוסף, בפורמט הבא:
{
  "title": "כותרת התל\"א",
  "summary": "סיכום קצר של הפרופיל והגישה הטיפולית",
  "goals": [
    {
      "id": "goal_1",
      "description": "תיאור המטרה",
      "category": "קטגוריה (sensory/motor_gross/motor_fine/social/cognitive/adl)",
      "indicators": ["אינדיקטור מדיד 1", "אינדיקטור מדיד 2"],
      "strategies": ["אסטרטגיה 1", "אסטרטגיה 2"],
      "timeline": "צפי לחצי שנה/שנה"
    }
  ],
  "recommendations": ["המלצה 1", "המלצה 2"]
}`;
}

function buildProgressCheckPrompt(
  child: ChildProfile,
  profession: string,
  sessions: SessionData[]
): string {
  const g = getGenderGrammar(child.gender);
  const profHebrew = profession || 'ריפוי בעיסוק';
  const goalsText = (child.yearly_goals || [])
    .map((g: any, i: number) => `${i + 1}. ${g.description || g} (סטטוס: ${g.status || 'בתהליך'})`)
    .join('\n') || 'לא הוגדרו מטרות';

  const sessionsText = sessions
    .map((s: SessionData, i: number) => {
      const date = new Date(s.date).toLocaleDateString('he-IL');
      return `מפגש ${i + 1} (${date}):\n${s.observations}`;
    })
    .join('\n\n---\n\n');

  return `אתה מומחה ב${profHebrew} המבצע ניתוח התקדמות מול תל"א.

הנחיות קריטיות:
- התאם את כל הטקסט ל${child.gender === 'נקבה' ? 'ילדה' : 'ילד'} (${g.pronoun}).
- נתח את ההתקדמות לאורך המפגשים והשווה למטרות שהוגדרו.

פרטי המטופל:
- שם: [PATIENT_NAME]
- מין: ${child.gender}
- גיל: ${child.age}

מטרות תל"א:
${goalsText}

מפגשים אחרונים:
${sessionsText}

אנא החזר JSON בלבד ללא טקסט נוסף, בפורמט הבא:
{
  "title": "ניתוח התקדמות - [PATIENT_NAME]",
  "overall_status": "good | moderate | concerning",
  "goal_analysis": [
    {
      "goal_id": "מזהה המטרה או ריק",
      "goal_description": "תיאור המטרה",
      "status": "progressing | stagnant | achieved | not_addressed",
      "evidence": "ראיות מהמפגשים",
      "recommendation": "המלצה"
    }
  ],
  "trends": ["מגמה 1", "מגמה 2"],
  "alerts": [
    {
      "type": "progress | stagnation | achievement | suggestion",
      "severity": "info | warning | critical",
      "message": "תוכן ההתראה"
    }
  ],
  "recommendations": ["המלצה 1", "המלצה 2"]
}`;
}

function buildInterventionAlertPrompt(
  child: ChildProfile,
  profession: string,
  goalDescription: string,
  relevantSessions: SessionData[]
): string {
  const g = getGenderGrammar(child.gender);
  const profHebrew = profession || 'ריפוי בעיסוק';
  const sessionsText = relevantSessions
    .map((s: SessionData, i: number) => {
      const date = new Date(s.date).toLocaleDateString('he-IL');
      return `מפגש ${i + 1} (${date}):\n${s.observations}`;
    })
    .join('\n\n---\n\n');

  return `אתה מומחה ב${profHebrew} המבצע ניתוח התערבות כשאין התקדמות במטרה.

הנחיות קריטיות:
- התאם את כל הטקסט ל${child.gender === 'נקבה' ? 'ילדה' : 'ילד'} (${g.pronoun}).
- נתח מדוע המטרה לא מתקדמת והצע שינויים אסטרטגיים.

פרטי המטופל:
- שם: [PATIENT_NAME]
- מין: ${child.gender}
- גיל: ${child.age}
- אבחנה: ${child.diagnosis || 'לא צוין'}

המטרה שלא מתקדמת: ${goalDescription}

מפגשים רלוונטיים:
${sessionsText}

אנא החזר JSON בלבד ללא טקסט נוסף, בפורמט הבא:
{
  "title": "התערבות - ${goalDescription}",
  "possible_causes": ["סיבה 1", "סיבה 2"],
  "strategy_changes": [
    {
      "current": "האסטרטגיה הנוכחית",
      "suggested": "האסטרטגיה המוצעת",
      "rationale": "הנמקה"
    }
  ],
  "environmental_adaptations": ["התאמה 1", "התאמה 2"],
  "new_approaches": ["גישה חדשה 1", "גישה חדשה 2"],
  "alert": {
    "type": "stagnation",
    "severity": "warning | critical",
    "message": "הודעת התראה למטפל"
  }
}`;
}

async function callOpenAI(systemPrompt: string, userPrompt: string): Promise<any> {
  if (!OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY not configured');
  }

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.4,
      max_tokens: 4000,
      response_format: { type: 'json_object' },
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`OpenAI API error: ${response.status} - ${errorText}`);
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('No content in OpenAI response');
  }

  return JSON.parse(content);
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: corsHeaders,
      });
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user } } = await supabaseClient.auth.getUser();
    if (!user) {
      return new Response(JSON.stringify({ error: 'User not found' }), {
        status: 401,
        headers: corsHeaders,
      });
    }

    const body = await req.json();
    const { type, childId, profession } = body;

    console.log(`[generate-smart-content] type=${type} childId=${childId} user=${user.id}`);

    // Fetch child data
    const { data: childData, error: childError } = await supabaseClient
      .from('children')
      .select('*')
      .eq('id', childId)
      .single();

    if (childError || !childData) {
      console.error(`[generate-smart-content] Child not found: ${childError?.message}`);
      return new Response(JSON.stringify({ error: 'Child not found' }), {
        status: 404,
        headers: corsHeaders,
      });
    }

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

    const childProfile: ChildProfile = childData;
    const systemPrompt = `אתה עוזר מקצועי מומחה בטיפול בילדים. אתה כותב בעברית שוטפת ומקצועית. תמיד תתאים את הטקסט למין הילד/ה (זכר/נקבה) ולמקצוע המטפל/ת. החזר תמיד JSON תקין בלבד.`;

    let result: any;
    let reportType: string;
    let reportTitle: string;
    let insightsToInsert: any[] = [];

    if (type === 'initial_iep') {
      const userPrompt = buildInitialIEPPrompt(childProfile, therapistProfession);
      result = await callOpenAI(systemPrompt, userPrompt);
      reportType = 'iep';
      reportTitle = result.title || `תל"א ראשונית - [PATIENT_NAME]`;

      // If OpenAI returned goals, save them to child record
      if (result.goals && Array.isArray(result.goals) && result.goals.length > 0) {
        const newGoals = result.goals.map((g: any, idx: number) => ({
          id: g.id || `goal_${idx + 1}`,
          description: g.description,
          status: 'not_started' as const,
          category: g.category || 'כללי',
        }));

        const { error: updateError } = await supabaseClient
          .from('children')
          .update({ yearly_goals: newGoals })
          .eq('id', childId);

        if (updateError) {
          console.error(`[generate-smart-content] Failed to update goals: ${updateError.message}`);
        }
      }
    } else if (type === 'progress_check') {
      // Fetch recent sessions (last 8)
      const { data: sessionsData } = await supabaseClient
        .from('sessions')
        .select('*')
        .eq('child_id', childId)
        .order('date', { ascending: false })
        .limit(8);

      const userPrompt = buildProgressCheckPrompt(
        childProfile,
        therapistProfession,
        sessionsData || []
      );
      result = await callOpenAI(systemPrompt, userPrompt);
      reportType = 'progress';
      reportTitle = result.title || `ניתוח התקדמות - [PATIENT_NAME]`;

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

      // Check for stagnation across 4+ sessions
      const { count: sessionCount } = await supabaseClient
        .from('sessions')
        .select('*', { count: 'exact', head: true })
        .eq('child_id', childId);

      if ((sessionCount || 0) >= 4 && result.overall_status === 'concerning') {
        insightsToInsert.push({
          child_id: childId,
          insight_type: 'stagnation',
          message: `נראה שאין התקדמות משמעותית לאחר ${sessionCount} מפגשים. מומלץ לשקול שינוי באסטרטגיה הטיפולית.`,
          severity: 'critical',
          is_read: false,
        });
      }
    } else if (type === 'intervention_alert') {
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

      const userPrompt = buildInterventionAlertPrompt(
        childProfile,
        therapistProfession,
        goalDescription || 'מטרה שלא מתקדמת',
        relevantSessions
      );
      result = await callOpenAI(systemPrompt, userPrompt);
      reportType = 'alert';
      reportTitle = result.title || `התערבות - [PATIENT_NAME]`;

      if (result.alert) {
        insightsToInsert = [{
          child_id: childId,
          insight_type: result.alert.type || 'stagnation',
          message: result.alert.message,
          severity: result.alert.severity || 'warning',
          is_read: false,
        }];
      }
    } else if (type === 'briefing') {
      // Keep existing briefing logic but improved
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
        insight += `שים לב ש${missingPatients[0].name} לא הגיע בשבועיים האחרונים, אולי כדאי ליצור קשר עם ההורים.`;
      } else {
        insight += "כל המטופלים שלך הגיעו באופן סדיר לאחרונה. כל הכבוד!";
      }

      result = {
        greeting: `${greeting}, ${body.clinicalData?.therapistName || ''}!`,
        insight: insight,
      };
      reportType = 'summary';
      reportTitle = 'סיכום יומי';
    } else if (type === 'chat') {
      // Simple chat response
      const { question } = body;
      const userPrompt = `אתה עוזר מקצועי ל${therapistProfession}. המטופל הוא ${childProfile.gender === 'נקבה' ? 'ילדה' : 'ילד'} בגיל ${childProfile.age}.

שאלת המטפל: ${question || 'אין שאלה'}

פרטי המטופל: אבחנה ${childProfile.diagnosis || 'לא צוין'}, חוזקות: ${childProfile.strengths || 'לא צוין'}.

אנא ענה בעברית, באופן מקצועי ותמציתי.`;

      result = await callOpenAI(systemPrompt, userPrompt);
      reportType = 'summary';
      reportTitle = "תשובת צ\u0027אט";
    } else {
      return new Response(JSON.stringify({ error: 'Unknown type' }), {
        status: 400,
        headers: corsHeaders,
      });
    }

    // Save report to DB (skip for chat and briefing if no meaningful content)
    if (type !== 'chat') {
      const { data: reportData, error: reportError } = await supabaseClient
        .from('ai_reports')
        .insert([{
          child_id: childId,
          therapist_id: user.id,
          type: reportType,
          title: reportTitle.replace('[PATIENT_NAME]', childData.name),
          content: result,
          ai_model: 'gpt-4o-mini',
          is_read: false,
        }])
        .select()
        .single();

      if (reportError) {
        console.error(`[generate-smart-content] Failed to save report: ${reportError.message}`);
      } else {
        console.log(`[generate-smart-content] Report saved: ${reportData.id}`);
      }
    }

    // Save insights
    if (insightsToInsert.length > 0) {
      const { error: insightsError } = await supabaseClient
        .from('ai_insights')
        .insert(insightsToInsert);

      if (insightsError) {
        console.error(`[generate-smart-content] Failed to save insights: ${insightsError.message}`);
      } else {
        console.log(`[generate-smart-content] Saved ${insightsToInsert.length} insights`);
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        data: result,
        childName: childData.name,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
    );
  } catch (error: any) {
    console.error(`[generate-smart-content] Error: ${error.message}`);
    return new Response(
      JSON.stringify({ error: error.message }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    );
  }
})
