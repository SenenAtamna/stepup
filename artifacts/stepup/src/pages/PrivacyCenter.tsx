import React from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BrainCircuit,
  Database,
  Download,
  HeartPulse,
  LockKeyhole,
  Share2,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

type PrivacySection = {
  title: string;
  icon: React.ElementType;
  children: React.ReactNode;
};

const sections: PrivacySection[] = [
  {
    title: "מי יכול לראות את המידע?",
    icon: LockKeyhole,
    children: (
      <>
        <p>
          המידע המקצועי נשמר בחשבון StepUp שלך ונגיש למטפל/ת, למשתמשים ששיתפו
          איתם באופן מפורש, או למי שקיבל קישור שיתוף זמני שנשלח על ידך. מדיניות
          הגישה במסד הנתונים מגבילה מטפל/ת לרשומות שבבעלות החשבון ולרשומות ששיתפו
          איתו באופן מפורש.
        </p>
        <p>
          פעולות מערכת מסוימות, כמו יצירת מסמך או ניהול שיתוף, עוברות דרך שרת
          StepUp בעל הרשאות פנימיות. הרשאות אלה משמשות לביצוע הפעולה שביקשת, ולא
          משנות את העובדה שהגישה למידע באפליקציה מוגבלת לפי הרשאות.
        </p>
      </>
    ),
  },
  {
    title: "איך משתמשים בשם בדוי?",
    icon: ShieldCheck,
    children: (
      <>
        <p>
          אפשר להזין למטופל/ת שם בדוי, ראשי תיבות או מזהה פנימי במקום שם מלא. זו
          בחירה של המטפל/ת ולא הגנה שמערכת StepUp אוכפת.
        </p>
        <p>
          מומלץ לבחור מזהה שאינו מאפשר זיהוי מיותר, ולשמור את הקישור בין המזהה
          לזהות האמיתית רק במערכת או במקום מאובטח שמותר לפי הנהלים שלך.
        </p>
      </>
    ),
  },
  {
    title: "שיתוף מידע",
    icon: Share2,
    children: (
      <>
        <p>
          שיתוף אינו פתוח כברירת מחדל. הוא מתחיל בהזמנה מפורשת של בעל/ת התיק,
          באמצעות כתובת האימייל של איש/ת הצוות או דרך קישור למסמך/דוח.
        </p>
        <p>
          הזמנות שיתוף ניתנות לביטול או לשלילה, וקישורי שיתוף זמניים פוקעים.
          לפני שליחה חשוב לוודא שהנמען/ת מורשה/ית לקבל את המידע ושנשלח רק הדוח
          הנדרש.
        </p>
      </>
    ),
  },
  {
    title: "הורדה וייצוא",
    icon: Download,
    children: (
      <>
        <p>
          ניתן להפיק מהמערכת מסמכים מקצועיים להורדה, כולל דוחות וקובצי תל"א
          בפורמטים שהמסך מציע (PDF או Word, לפי סוג המסמך).
        </p>
        <p>
          זהו ייצוא של המסמך שבחרת, לא ייצוא מלא של כל נתוני החשבון. לאחר הורדה
          או שליחה, האחריות לשמירת הקובץ, לנמענים ולמחיקת עותקים מקומיים היא שלך.
        </p>
      </>
    ),
  },
  {
    title: "מחיקה",
    icon: Trash2,
    children: (
      <>
        <p>
          אפשר למחוק רשומות ולקבצים מהמקומות שבהם המערכת מציגה פעולת מחיקה.
          מחיקת מטופל מוחקת גם רשומות הקשורות אליו לפי קשרי הנתונים של המערכת.
        </p>
        <p>
          מפגש שננעל אינו ניתן למחיקה או לעריכה רגילה, כדי לשמור על שלמות
          התיעוד. אין כרגע כפתור למחיקת חשבון מלא מתוך StepUp; לבקשה כזו יש
          לפנות למנהל/ת המערכת ולציין את החשבון המבוקש.
        </p>
      </>
    ),
  },
  {
    title: "גיבויים ושחזור",
    icon: Database,
    children: (
      <>
        <p>
          StepUp לא מציגה למטפל/ת מסך גיבוי או שחזור, ולא מבטיחה כאן תדירות,
          תקופת שמירה או שחזור של גיבויי תשתית. לכן אין להסתמך על המערכת כעותק
          גיבוי יחיד למסמכים שהורדו.
        </p>
        <p>
          במקרה של צורך בשחזור או אירוע מידע, יש לפנות למנהל/ת המערכת. אין
          להעלות מידע שלא נדרש לעבודה הטיפולית.
        </p>
      </>
    ),
  },
  {
    title: "מה המערכת החכמה עושה עם המידע?",
    icon: BrainCircuit,
    children: (
      <>
        <p>
          פעולות חכמות נשלחות מ-StepUp לשרת האפליקציה, ולא ישירות מהדפדפן לספק
          חיצוני. לפני השליחה השרת מצמצם ומחליף פרטים מזהים של המטופל/ת, כולל שם
          ופרטים מזהים נפוצים, גם בהנחיות וגם בנתוני הקלט.
        </p>
        <p>
          המערכת החכמה מחזירה הצעה או מסמך לעיבוד בתוך StepUp. היא אינה מקור סמכות
          קלינית, והמטפל/ת אחראי/ת לבדוק את התוצאה לפני שימוש או שיתוף. אין
          להכניס למערכת מידע שאינו נחוץ לתוצאה.
        </p>
      </>
    ),
  },
];

export default function PrivacyCenter() {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 md:px-8 md:py-10" dir="rtl">
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2 font-bold text-primary">
            <span className="rounded-lg bg-primary p-1.5">
              <HeartPulse className="h-4 w-4 text-white" />
            </span>
            StepUp
          </Link>
          <Button asChild variant="outline" size="sm">
            <Link to="/auth">
              כניסה למערכת
              <ArrowRight className="mr-2 h-4 w-4" />
            </Link>
          </Button>
        </header>

        <section className="rounded-3xl bg-slate-900 p-6 text-white shadow-sm md:p-10">
          <div className="flex items-start gap-4">
            <div className="rounded-2xl bg-primary/20 p-3">
              <ShieldCheck className="h-7 w-7 text-primary" />
            </div>
            <div className="space-y-2">
              <p className="text-sm font-semibold text-primary">מרכז פרטיות</p>
              <h1 className="text-2xl font-bold md:text-4xl">מידע ברור לפני שמתחילים</h1>
              <p className="max-w-2xl text-sm leading-7 text-slate-300 md:text-base">
                 כאן מוסבר בקצרה מי יכול לגשת למידע, מה אפשר לשתף, מה אפשר להוריד
                 או למחוק, ואיך הפעולות החכמות מטופלות. התוכן מתאר את ההתנהגות
                הקיימת במערכת — לא הבטחה למדיניות שאינה מיושמת.
              </p>
            </div>
          </div>
        </section>

        <div className="grid gap-4 md:grid-cols-2">
          {sections.map((section) => {
            const Icon = section.icon;
            return (
              <Card key={section.title} className="border-slate-200 shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <Icon className="h-5 w-5 text-primary" />
                    {section.title}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm leading-7 text-slate-600">
                  {section.children}
                </CardContent>
              </Card>
            );
          })}
        </div>

        <Card className="border-primary/20 bg-primary/5 shadow-none">
          <CardContent className="flex items-start gap-3 p-5 text-sm leading-7 text-slate-700">
            <HeartPulse className="mt-1 h-5 w-5 shrink-0 text-primary" />
            <p>
              פרטיות טובה מתחילה גם בבחירה של המידע שמזינים: השתמשו בשם בדוי
              כשאפשר, שתפו רק עם מי שצריך, ובדקו כל מסמך לפני הורדה או שליחה.
            </p>
          </CardContent>
        </Card>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5 text-xs text-slate-500">
          <span>מרכז הפרטיות זמין תמיד גם מתוך ההגדרות.</span>
          <Link to="/join" className="font-semibold text-primary hover:underline">
            חזרה להרשמה
          </Link>
        </footer>
      </div>
    </main>
  );
}