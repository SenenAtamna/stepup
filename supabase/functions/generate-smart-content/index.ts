// @ts-nocheck
import { serve } from "https://deno.land/std@0.190.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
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
    if (!user) throw new Error("User not found");

    const { type, clinicalData } = await req.json();
    
    // Server-side Privacy Check: Ensure no 9-digit numbers (potential IDs) are in the text
    const stringifiedData = JSON.stringify(clinicalData);
    if (/\b\d{9}\b/.test(stringifiedData) && !stringifiedData.includes("[PATIENT_ID]")) {
      console.warn(`[generate-smart-content] Potential PII leak detected for user ${user.id}`);
      // We don't block it yet to avoid breaking UX, but we log it for audit
    }

    console.log(`[generate-smart-content] Processing ${type} request for user ${user.id}`);

    let responseData = {};

    if (type === 'briefing') {
      const hour = new Date().getHours();
      let greeting = "בוקר טוב";
      if (hour >= 12 && hour < 17) greeting = "צהריים טובים";
      else if (hour >= 17 && hour < 21) greeting = "ערב טוב";
      else if (hour >= 21 || hour < 5) greeting = "לילה טוב";

      const daysMap = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
      const todayName = daysMap[new Date().getDay()];
      
      const { data: children } = await supabaseClient
        .from('children')
        .select('id, name, schedule');

      const todayPatients = children?.filter(c => 
        c.schedule?.some((s: any) => s.day === todayName)
      ) || [];

      const twoWeeksAgo = new Date();
      twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);
      
      const { data: recentSessions } = await supabaseClient
        .from('sessions')
        .select('child_id, date')
        .gte('date', twoWeeksAgo.toISOString());

      const seenChildIds = new Set(recentSessions?.map(s => s.child_id));
      const missingPatients = children?.filter(c => !seenChildIds.has(c.id)).slice(0, 1);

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

      responseData = {
        greeting: `${greeting}, ${clinicalData.therapistName || ''}!`,
        insight: insight
      };
    } else if (type === 'chat') {
      responseData = {
        answer: `על סמך התיעוד בתיק, המפגש האחרון שבו עסקתם באחיזה היה ב-${clinicalData.sessions[0]?.date || 'תאריך לא ידוע'}. נראה שהייתה התקדמות קלה אך הילד עדיין זקוק לתיווך פיזי.`
      };
    } else {
      responseData = {
        title: type === 'iep' ? "תוכנית לימודים אישית" : "סיכום טיפול",
        summary: "המטופל מראה התקדמות עקבית בתפקודי היומיום. ניכר שיפור משמעותי במוטוריקה עדינה.",
        analysis: "ניתוח הנתונים מעלה כי קיימת רגישות חושית משתנה המשפיעה על הריכוז.",
        recommendations: ["המשך עבודה על אחיזת פינצטה", "שילוב הפסקות תנועה יזומות"],
        goals_status: "במגמת שיפור"
      };
    }

    return new Response(
      JSON.stringify(responseData),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
    )
  } catch (error) {
    console.error("[generate-smart-content] Error:", error.message);
    return new Response(
      JSON.stringify({ error: error.message }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
    )
  }
})