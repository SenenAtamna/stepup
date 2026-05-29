"use client";

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FileText, BookOpen, Lightbulb, Download, Search, Plus, Star, ShieldCheck } from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import { Therapist } from '@/lib/models';
import { supabase } from '@/lib/supabase';
import { useNavigate } from 'react-router-dom';
import { generatePDF } from '@/utils/pdf';

const helperContent: Record<string, any> = {
  "מדריך לבניית תל\"א אפקטיבית": {
    title: "מדריך לבניית תוכנית לימודים אישית (תל\"א)",
    instructions: `
      <h3>שלבי העבודה המומלצים:</h3>
      <ul>
        <li><strong>שלב 1: איסוף נתונים</strong> - תצפיות בבית הספר/גן, שאלונים להורים ושיחות עם הצוות החינוכי.</li>
        <li><strong>שלב 2: הגדרת מוקדי כוח וקושי</strong> - זיהוי היכולות הקיימות אל מול הפערים התפקודיים.</li>
        <li><strong>שלב 3: ניסוח מטרות SMART</strong> - מטרות ספציפיות, מדידות, ברות-השגה, רלוונטיות ותחומות בזמן.</li>
        <li><strong>שלב 4: קביעת מדדי הצלחה</strong> - איך נדע שהמטרה הושגה? (למשל: "ב-80% מהזדמנויות").</li>
      </ul>
      <p>טיפ: מומלץ להגדיר בין 3 ל-5 מטרות שנתיות מרכזיות כדי לשמור על מיקוד.</p>
    `
  },
  "טבלת נורמות התפתחותיות (0-6)": {
    title: "טבלת נורמות התפתחותיות מקוצרת",
    instructions: `
      <table style="width: 100%; border-collapse: collapse; margin-top: 20px;">
        <tr style="background: #f1f5f9;">
          <th style="border: 1px solid #cbd5e1; padding: 8px;">גיל</th>
          <th style="border: 1px solid #cbd5e1; padding: 8px;">אבני דרך מרכזיות</th>
        </tr>
        <tr>
          <td style="border: 1px solid #cbd5e1; padding: 8px;">0-6 חודשים</td>
          <td style="border: 1px solid #cbd5e1; padding: 8px;">הרמת ראש, עקיבה חזותית, הושטת ידיים לחפצים.</td>
        </tr>
        <tr>
          <td style="border: 1px solid #cbd5e1; padding: 8px;">6-12 חודשים</td>
          <td style="border: 1px solid #cbd5e1; padding: 8px;">ישיבה עצמאית, זחילה, אחיזת פינצטה ראשונית.</td>
        </tr>
        <tr>
          <td style="border: 1px solid #cbd5e1; padding: 8px;">1-2 שנים</td>
          <td style="border: 1px solid #cbd5e1; padding: 8px;">הליכה, מילים ראשונות, בניית מגדל מ-2 קוביות.</td>
        </tr>
        <tr>
          <td style="border: 1px solid #cbd5e1; padding: 8px;">3-4 שנים</td>
          <td style="border: 1px solid #cbd5e1; padding: 8px;">גזירה במספריים, ציור עיגול, טיפוס במדרגות.</td>
        </tr>
      </table>
    `
  },
  "רעיונות לפעילויות ויסות חושי": {
    title: "בנק פעילויות לוויסות חושי",
    instructions: `
      <h3>פעילויות "עבודה כבדה" (Heavy Work):</h3>
      <ul>
        <li>דחיפת קיר או "מלחמה" עם כרית.</li>
        <li>נשיאת תיק גב עם מעט משקל בבית.</li>
        <li>זחילה ב"מנהרה" או מתחת לשולחן.</li>
      </ul>
      <h3>פעילויות הרגעה (Calming):</h3>
      <ul>
        <li>"חיבוק דב" חזק או עטיפה בשמיכה כבדה.</li>
        <li>נשיפות דרך קש (בועות סבון או ציור בצבעי מים).</li>
        <li>פינת "מרגוע" עם תאורה עמומה וכריות.</li>
      </ul>
    `
  },
  "פרוטוקול הערכה ראשונית": {
    title: "פרוטוקול הערכה ראשונית (Intake)",
    instructions: `
      <h3>שאלות מפתח למפגש הראשון:</h3>
      <ol>
        <li>מהי סיבת הפנייה העיקרית כפי שההורים רואים אותה?</li>
        <li>מהן החוזקות הבולטות של הילד? (מה הוא אוהב לעשות?)</li>
        <li>האם יש קשיים בשינה, אכילה או גמילה?</li>
        <li>איך הילד מגיב לשינויים בשגרה או למעברים?</li>
        <li>מהן הציפיות של ההורים מהתהליך הטיפולי?</li>
      </ol>
    `
  },
  "דף מעקב תרופתי למטופל": {
    title: "דף מעקב תרופתי והתנהגותי",
    instructions: `
      <p>דף זה נועד למילוי על ידי ההורים כדי לעקוב אחר השפעת טיפול תרופתי (למשל קשב וריכוז).</p>
      <div style="border: 1px solid #000; height: 200px; margin-top: 20px; padding: 10px;">
        טבלת מעקב שבועית: תאריך | שעה | מינון | תופעות לוואי | רמת ריכוז (1-10)
      </div>
    `
  },
  "טיפים לעבודה מול הורים": {
    title: "מדריך לתקשורת בונה עם הורים",
    instructions: `
      <ul>
        <li><strong>שיקוף חיובי:</strong> תמיד התחילו והתסיימו בנקודת אור על הילד.</li>
        <li><strong>שותפות:</strong> השתמשו במונח "אנחנו" - אנחנו צוות שעובד יחד למען הילד.</li>
        <li><strong>משימות קטנות:</strong> אל תעמיסו בשיעורי בית. תנו משימה אחת פשוטה ומשחקית לשבוע.</li>
        <li><strong>אמפתיה:</strong> זכרו שההורים עוברים תהליך רגשי לא פשוט.</li>
      </ul>
    `
  }
};

const HelperPages = () => {
  const [therapist, setTherapist] = React.useState<Therapist | null>(null);
  const [childCount, setChildCount] = React.useState(0);
  const navigate = useNavigate();

  React.useEffect(() => {
    const fetchData = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        navigate('/auth');
        return;
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();

      if (profile) {
        setTherapist(new Therapist({
          id: profile.id,
          name: profile.full_name,
          email: user.email,
          id_number: profile.id_number
        }));
      }

      const { count } = await supabase
        .from('children')
        .select('*', { count: 'exact', head: true });
      setChildCount(count || 0);
    };
    fetchData();
  }, [navigate]);

  const helpers = [
    { title: "מדריך לבניית תל\"א אפקטיבית", category: "מדריכים", icon: BookOpen, color: "bg-blue-50 text-blue-600" },
    { title: "טבלת נורמות התפתחותיות (0-6)", category: "כלי עבודה", icon: FileText, color: "bg-purple-50 text-purple-600" },
    { title: "רעיונות לפעילויות ויסות חושי", category: "השראה", icon: Lightbulb, color: "bg-amber-50 text-amber-600" },
    { title: "פרוטוקול הערכה ראשונית", category: "טפסים", icon: ShieldCheck, color: "bg-green-50 text-green-600" },
    { title: "דף מעקב תרופתי למטופל", category: "טפסים", icon: FileText, color: "bg-red-50 text-red-600" },
    { title: "טיפים לעבודה מול הורים", category: "מדריכים", icon: Star, color: "bg-indigo-50 text-indigo-600" },
  ];

  const handleDownload = (title: string) => {
    const content = helperContent[title] || { title, instructions: "התוכן בבנייה..." };
    generatePDF('worksheet', content, `${title}.pdf`);
  };

  return (
    <DashboardLayout 
      therapist={therapist} 
      childCount={childCount} 
      trialDaysLeft={null}
      onProfileUpdate={() => {}}
    >
      <div className="space-y-8">
        <header>
          <h1 className="text-3xl font-bold text-slate-900">דפי עזר ומשאבים</h1>
          <p className="text-slate-500">ריכוז חומרים מקצועיים, טפסים וכלים שיעזרו לך בעבודה היומיומית.</p>
        </header>

        <div className="relative max-w-md">
          <Search className="absolute right-3 top-3 h-5 w-5 text-slate-400" />
          <input 
            placeholder="חיפוש דפי עזר, טפסים או מדריכים..." 
            className="w-full pr-10 h-11 bg-white border border-slate-200 rounded-xl px-4 focus:ring-2 focus:ring-primary/20 outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {helpers.map((helper, index) => (
            <Card key={index} className="border-none shadow-sm hover:shadow-md transition-all cursor-pointer group" onClick={() => handleDownload(helper.title)}>
              <CardHeader className="pb-2">
                <div className={`w-12 h-12 ${helper.color} rounded-2xl flex items-center justify-center mb-2 group-hover:scale-110 transition-transform`}>
                  <helper.icon className="w-6 h-6" />
                </div>
                <CardTitle className="text-lg">{helper.title}</CardTitle>
                <span className="text-xs font-medium text-slate-400">{helper.category}</span>
              </CardHeader>
              <CardContent>
                <Button variant="ghost" className="w-full justify-between text-primary hover:bg-primary/5 p-0 h-auto">
                  <span className="text-sm">צפייה והורדה (PDF)</span>
                  <Download className="w-4 h-4" />
                </Button>
              </CardContent>
            </Card>
          ))}
          
          <Card className="border-2 border-dashed border-slate-200 bg-transparent flex items-center justify-center p-8">
            <div className="text-center space-y-2">
              <Plus className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-slate-400 text-sm">תכנים נוספים יעלו בקרוב...</p>
            </div>
          </Card>
        </div>
      </div>
    </DashboardLayout>
  );
};

export default HelperPages;