/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FileText, BookOpen, Lightbulb, Download, Search, Plus, Star, ShieldCheck, Sparkles } from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import { useTherapist } from '@/hooks/use-therapist';
import { supabase } from '@/lib/supabase';
import { useNavigate } from 'react-router-dom';
import { generatePDF } from '@/utils/pdf';

const helperContent: Record<string, any> = {
  "מדריך למשתמש: StepUp Smart": {
    title: "StepUp - מדריך למשתמש וסיכום יכולות המערכת",
    instructions: `
      <div style="background: #f8fafc; padding: 25px; border-radius: 15px; margin-bottom: 25px; border: 1px solid #e2e8f0;">
        <h2 style="color: #0f172a; margin-top: 0;">ברוכים הבאים ל-StepUp</h2>
        <p>הפלטפורמה המקיפה ביותר לליווי והעצמת התהליך הטיפולי והחינוכי, המשלבת טכנולוגיה חכמה לשדרוג איכות הטיפול והלמידה, דיוק התיעוד וחיסכון משמעותי בזמן ניהולי.</p>
      </div>

      <h3 style="color: #3b82f6; border-right: 4px solid #3b82f6; padding-right: 10px;">🚀 ניהול המעקב והתהליך הטיפולי</h3>
      <ul>
        <li><strong>תיק מטופל דיגיטלי מלא:</strong> ריכוז כל המידע הרלוונטי במקום אחד - פרטים אישיים, אבחנות פורמליות, רקע רפואי והתפתחותי, וחוזקות המטופל.</li>
        <li><strong>ניתוח תחומי תפקוד (Baseline):</strong> כלי מובנה להערכת מצב המטופל בשישה תחומים קריטיים: ויסות חושי, מוטוריקה גסה ועדינה, תחום חברתי-רגשי, קוגניציה ותפקודי יומיום (ADL).</li>
        <li><strong>תיעוד מפגשים דינמי:</strong> מערכת דיווח מהירה המאפשרת מעקב אחרי מדדים קליניים משתנים כמו רמת שיתוף פעולה, מיקוד וריכוז, ורמת אנרגיה בכל מפגש.</li>
        <li><strong>ניהול מטרות שנתיות:</strong> הגדרת מטרות תל"א (תוכנית לימודים אישית) ומעקב ויזואלי אחרי קצב התקדמות המטופל לעבר השגתן.</li>
      </ul>

      <h3 style="color: #8b5cf6; border-right: 4px solid #8b5cf6; padding-right: 10px;">🧠 יכולות ניתוח חכמות ואוטומציה</h3>
      <p>המערכת כוללת מנוע ניתוח מתקדם המעבד את הנתונים הקליניים שנאספו:</p>
      <ul>
        <li><strong>הפקת תל"א אוטומטית:</strong> המערכת מנסחת טיוטה מקצועית לתוכנית טיפול שנתית המבוססת על הניתוח התפקודי ותיעודי המפגשים האחרונים, תוך התאמה אישית לצרכי הילד.</li>
        <li><strong>זיהוי מגמות ותובנות:</strong> אלגוריתם חכם המזהה שיפור עקבי או נסיגה בתחומי התפקוד השונים ומציג התראות קליניות למטפל בזמן אמת.</li>
        <li><strong>עוזר קליני אישי (Smart Chat):</strong> ממשק המאפשר למטפל לשאול שאלות מורכבות על ההיסטוריה הטיפולית של המטופל ולקבל תשובות מבוססות נתונים מתוך התיק.</li>
        <li><strong>תקציר בוקר חכם:</strong> סקירה יומית אוטומטית המציגה את לו"ז הטיפולים, דגשים למטופלים הצפויים והתראות על מטופלים שזקוקים ליצירת קשר.</li>
        <li><strong>דוחות להורים וסיכומי טיפול:</strong> הפקה מהירה של מסמכים רשמיים ומעוצבים, כולל "עדכון להורים" המנגיש את ההתקדמות בצורה חמה ומעודדת.</li>
      </ul>

      <h3 style="color: #10b981; border-right: 4px solid #10b981; padding-right: 10px;">👥 עבודת צוות וסנכרון</h3>
      <ul>
        <li><strong>צוות טיפולי וחינוכי רב-תחומי:</strong> אפשרות לשתף את תיק המטופל עם מטפלים נוספים (כמו קלינאי תקשורת, פיזיותרפיסטים או אנשי צוות חינוכי) ליצירת רצף טיפולי וסנכרון מטרות.</li>
        <li><strong>ניהול יומן מרכזי:</strong> תזמון טיפולים, ישיבות צוות ושיחות הורים עם סנכרון מלא ללו"ז המטופלים.</li>
      </ul>

      <h3 style="color: #f59e0b; border-right: 4px solid #f59e0b; padding-right: 10px;">🔒 אבטחת מידע ופרטיות המטופל</h3>
      <p>הגנה על המידע הרפואי היא בראש סדר העדיפויות שלנו:</p>
      <ul>
        <li><strong>אנונימיזציה של נתונים:</strong> כל תהליך עיבוד נתונים חכם מתבצע לאחר ניקוי אוטומטי של שמות ומספרי זהות, כך שהמידע המעובד אינו ניתן לזיהוי.</li>
        <li><strong>הפרדת נתונים מוחלטת:</strong> שימוש בטכנולוגיית Row Level Security המבטיחה שכל מטפל יכול לגשת אך ורק למידע של המטופלים שלו.</li>
        <li><strong>הצפנה מתקדמת:</strong> כל הנתונים נשמרים בשרתים מאובטחים ועוברים הצפנה מלאה במעבר ובמנוחה.</li>
      </ul>
    `
  },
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
      </ul>
    `
  },
  "פרוטוקול הערכה ראשונית": {
    title: "פרוטוקול הערכה ראשונית (Intake)",
    instructions: `
      <h3>שאלות מפתח למפגש הראשון:</h3>
      <ol>
        <li>מהי סיבת הפנייה העיקרית כפי שההורים רואים אותה?</li>
        <li>מהן החוזקות הבולטות של הילד?</li>
        <li>האם יש קשיים בשינה, אכילה או גמילה?</li>
      </ol>
    `
  },
  "טיפים לעבודה מול הורים": {
    title: "מדריך לתקשורת בונה עם הורים",
    instructions: `
      <ul>
        <li><strong>שיקוף חיובי:</strong> תמיד התחילו והתסיימו בנקודת אור על הילד.</li>
        <li><strong>שותפות:</strong> השתמשו במונח "אנחנו" - אנחנו צוות שעובד יחד.</li>
      </ul>
    `
  }
};

const HelperPages = () => {
  const [childCount, setChildCount] = React.useState(0);
  const [searchTerm, setSearchTerm] = React.useState("");
  const navigate = useNavigate();
  const { therapist, refetch: refetchTherapist } = useTherapist();

  React.useEffect(() => {
    const fetchData = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        navigate('/auth');
        return;
      }
      const { count } = await supabase
        .from('children')
        .select('*', { count: 'exact', head: true })
        .eq('therapist_id', user.id);
      setChildCount(count || 0);
    };
    fetchData();
  }, [navigate]);

  const helpers = [
    { title: "מדריך למשתמש: StepUp Smart", category: "מערכת", icon: Sparkles, color: "bg-primary/10 text-primary" },
    { title: "מדריך לבניית תל\"א אפקטיבית", category: "מדריכים", icon: BookOpen, color: "bg-blue-50 text-blue-600" },
    { title: "טבלת נורמות התפתחותיות (0-6)", category: "כלי עבודה", icon: FileText, color: "bg-purple-50 text-purple-600" },
    { title: "רעיונות לפעילויות ויסות חושי", category: "השראה", icon: Lightbulb, color: "bg-amber-50 text-amber-600" },
    { title: "פרוטוקול הערכה ראשונית", category: "טפסים", icon: ShieldCheck, color: "bg-green-50 text-green-600" },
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
      onProfileUpdate={refetchTherapist}
    >
      <div className="space-y-6 md:space-y-8">
        <header>
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900">דפי עזר ומשאבים</h1>
          <p className="text-slate-500 text-sm md:text-base">ריכוז חומרים מקצועיים, טפסים וכלים שיעזרו לך בעבודה היומיומית.</p>
        </header>

        <div className="relative max-w-md">
          <Search className="absolute right-3 top-3 h-5 w-5 text-slate-400" />
          <input
            placeholder="חיפוש דפי עזר, טפסים או מדריכים..."
            className="w-full pr-10 h-11 bg-white border border-slate-200 rounded-xl px-4 focus:ring-2 focus:ring-primary/20 outline-none text-sm"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
          {helpers.filter(h => h.title.includes(searchTerm) || h.category.includes(searchTerm)).map((helper, index) => (
            <Card key={index} className="border-none shadow-sm hover:shadow-md transition-all cursor-pointer group" onClick={() => handleDownload(helper.title)}>
              <CardHeader className="pb-2 p-4 md:p-6">
                <div className={`w-10 h-10 md:w-12 md:h-12 ${helper.color} rounded-2xl flex items-center justify-center mb-2 group-hover:scale-110 transition-transform`}>
                  <helper.icon className="w-5 h-5 md:w-6 md:h-6" />
                </div>
                <CardTitle className="text-base md:text-lg">{helper.title}</CardTitle>
                <span className="text-[10px] md:text-xs font-medium text-slate-400">{helper.category}</span>
              </CardHeader>
              <CardContent className="p-4 md:p-6 pt-0">
                <Button variant="ghost" className="w-full justify-between text-primary hover:bg-primary/5 p-0 h-auto">
                  <span className="text-xs md:text-sm">צפייה והורדה (PDF)</span>
                  <Download className="w-4 h-4" />
                </Button>
              </CardContent>
            </Card>
          ))}
          
          <Card className="border-2 border-dashed border-slate-200 bg-transparent flex items-center justify-center p-6 md:p-8">
            <div className="text-center space-y-2">
              <Plus className="w-6 h-6 md:w-8 md:h-8 text-slate-300 mx-auto" />
              <p className="text-slate-400 text-xs md:text-sm">תכנים נוספים יעלו בקרוב...</p>
            </div>
          </Card>
        </div>
      </div>
    </DashboardLayout>
  );
};

export default HelperPages;