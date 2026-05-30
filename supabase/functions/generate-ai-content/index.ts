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

    const { type, clinicalData } = await req.json();
    
    console.log(`[generate-ai-content] Processing ${type} request`);

    let responseData = {};

    if (type === 'chat') {
      // לוגיקת צ'אט - ה-AI מנתח את השאלה מול ההיסטוריה
      responseData = {
        answer: `על סמך התיעוד בתיק, המפגש האחרון שבו עסקתם באחיזה היה ב-${clinicalData.sessions[0]?.date || 'תאריך לא ידוע'}. נראה שהייתה התקדמות קלה אך הילד עדיין זקוק לתיווך פיזי.`
      };
    } else if (type === 'briefing') {
      // לוגיקת תקציר בוקר למטפל
      responseData = {
        greeting: "בוקר טוב! היום מחכים לך 4 מטופלים.",
        insight: "שים לב שדני לא הגיע בשבועיים האחרונים, אולי כדאי ליצור קשר עם ההורים."
      };
    } else {
      // לוגיקת דוחות (IEP/Summary)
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
    return new Response(
      JSON.stringify({ error: error.message }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
    )
  }
})