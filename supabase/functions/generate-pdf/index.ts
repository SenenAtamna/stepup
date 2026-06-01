// @ts-nocheck
import { serve } from "https://deno.land/std@0.190.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const templates = {
  iep: (data) => `
    <div dir="rtl" style="font-family: sans-serif; padding: 40px;">
      <h1 style="color: #1e293b; border-bottom: 2px solid #3b82f6; padding-bottom: 10px;">תוכנית לימודים אישית (תל"א) - ${data.childName}</h1>
      <div style="margin-top: 20px; background: #f8fafc; padding: 20px; border-radius: 10px;">
        <h3>פרטי המטופל</h3>
        <p>שם: ${data.childName}</p>
        <p>גיל: ${data.age}</p>
        <p>אבחנה: ${data.diagnosis}</p>
      </div>
      <div style="margin-top: 30px;">
        <h3>מטרות שנתיות</h3>
        <ul>${data.goals.map(g => `<li>${g}</li>`).join('')}</ul>
      </div>
    </div>
  `,
  summary: (data) => `
    <div dir="rtl" style="font-family: sans-serif; padding: 40px;">
      <h1 style="color: #1e293b;">סיכום טיפול תקופתי</h1>
      <p>עבור: ${data.childName}</p>
      <p>תאריך: ${new Date().toLocaleDateString('he-IL')}</p>
      <div style="margin-top: 20px;">
        <h3>תמצית המפגשים</h3>
        <p style="white-space: pre-wrap;">${data.summaryText}</p>
      </div>
    </div>
  `,
  parent_snapshot: (data) => `
    <div dir="rtl" style="font-family: sans-serif; padding: 40px; background: #fff; border-radius: 20px;">
      <div style="text-align: center; margin-bottom: 40px;">
        <div style="display: inline-block; background: #3b82f6; color: white; padding: 10px 25px; border-radius: 50px; font-weight: bold; margin-bottom: 15px;">
          עדכון להורים: איך היה בטיפול?
        </div>
        <h1 style="color: #1e293b; margin: 0;">ההתקדמות של ${data.childName}</h1>
        <p style="color: #64748b;">סיכום תקופתי קצר ומעודד</p>
      </div>

      <div style="background: #f0f9ff; border: 1px solid #bae6fd; padding: 25px; border-radius: 20px; margin-bottom: 30px;">
        <h3 style="color: #0369a1; margin-top: 0;">מה השגנו לאחרונה? 🌟</h3>
        <p style="color: #334155; line-height: 1.6; font-size: 16px;">${data.summaryText}</p>
      </div>

      <div style="display: grid; grid-template-cols: 1fr 1fr; gap: 20px; margin-bottom: 30px;">
        <div style="background: #f0fdf4; border: 1px solid #bbf7d0; padding: 20px; border-radius: 20px;">
          <h4 style="color: #15803d; margin-top: 0;">נקודות אור 💡</h4>
          <p style="font-size: 14px; color: #166534;">${data.strengths || 'הילד מראה מוטיבציה גבוהה ושיתוף פעולה נהדר במשימות.'}</p>
        </div>
        <div style="background: #fefce8; border: 1px solid #fef08a; padding: 20px; border-radius: 20px;">
          <h4 style="color: #a16207; margin-top: 0;">טיפ קטן לבית 🏠</h4>
          <p style="font-size: 14px; color: #854d0e;">${data.homeTip || 'מומלץ להמשיך ולתרגל משחקי כדור קלים לשיפור התיאום.'}</p>
        </div>
      </div>

      <div style="text-align: center; color: #94a3b8; font-size: 12px; margin-top: 50px; border-top: 1px solid #f1f5f9; padding-top: 20px;">
        מופק באהבה על ידי StepUp - בשיתוף עם המטפל/ת שלך
      </div>
    </div>
  `,
  worksheet: (data) => `
    <div dir="rtl" style="font-family: sans-serif; padding: 40px; border: 1px solid #e2e8f0; border-radius: 10px;">
      <div style="text-align: center; margin-bottom: 30px; border-bottom: 2px solid #3b82f6; padding-bottom: 15px;">
        <h1 style="color: #3b82f6; margin-bottom: 5px;">${data.title}</h1>
        <p style="color: #64748b; font-size: 14px;">משאב מקצועי באדיבות StepUp</p>
      </div>
      <div style="line-height: 1.6; color: #334155;">
        ${data.instructions}
      </div>
      <div style="margin-top: 50px; border-top: 1px solid #e2e8f0; padding-top: 10px; font-size: 12px; color: #94a3b8; text-align: center;">
        כל הזכויות שמורות ל-StepUp - פלטפורמה לצוות פרא-רפואי
      </div>
    </div>
  `,
  report: (data) => `
    <div dir="rtl" style="font-family: sans-serif; padding: 40px;">
      <h1 style="text-align: center;">דוח התקדמות מקצועי</h1>
      <div style="margin-top: 40px;">
        <h3>ניתוח תפקודי</h3>
        <p>${data.analysis}</p>
      </div>
    </div>
  `
};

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

    const { data: { user }, error: authError } = await supabaseClient.auth.getUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Invalid session' }), { status: 401, headers: corsHeaders });
    }

    const { type, data, filename } = await req.json();
    const templateFunc = templates[type] || templates.report;
    const htmlContent = templateFunc(data);

    return new Response(
      JSON.stringify({ 
        message: "PDF content generated successfully", 
        type,
        filename,
        htmlPreview: htmlContent,
        status: "success"
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
    )
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 })
  }
})