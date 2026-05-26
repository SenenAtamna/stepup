// @ts-nocheck
import { serve } from "https://deno.land/std@0.190.0/http/server.ts"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Templates for different document types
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
        <p>${data.summaryText}</p>
      </div>
    </div>
  `,
  worksheet: (data) => `
    <div dir="rtl" style="font-family: sans-serif; padding: 40px; border: 2px solid #e2e8f0; border-radius: 20px;">
      <div style="text-align: center; margin-bottom: 30px;">
        <h1 style="color: #3b82f6;">דף עבודה: ${data.title}</h1>
        <p>שם התלמיד: _________________</p>
      </div>
      <div style="min-height: 400px; border: 1px dashed #cbd5e1; padding: 20px;">
        ${data.instructions}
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
    const { type, data, filename } = await req.json()
    
    console.log(`[generate-pdf] Generating ${type} for:`, filename);

    const templateFunc = templates[type] || templates.report;
    const htmlContent = templateFunc(data);

    // In production, this HTML would be sent to a PDF engine like Puppeteer or Gotenberg
    // For now, we return the generated HTML structure as a confirmation
    return new Response(
      JSON.stringify({ 
        message: "PDF content generated successfully", 
        type,
        filename,
        htmlPreview: htmlContent,
        status: "success"
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200 
      }
    )
  } catch (error) {
    console.error("[generate-pdf] Error:", error.message);
    return new Response(
      JSON.stringify({ error: error.message }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400 
      }
    )
  }
})