import React from "react";
import { Link } from "react-router-dom";
import {
  BrainCircuit,
  Database,
  Download,
  HeartPulse,
  LockKeyhole,
  School,
  Share2,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AdminWhatsAppHelp } from "@/components/AdminWhatsAppHelp";
import { BrandMark, StepUpWordmark } from "@/components/BrandMark";
import {
  GoogleAdsTrackingPreferences,
  MetaTrackingPreferences,
} from "@/components/MetaTrackingConsent";
import { ClinicalWorkDisclaimer } from "@/components/ClinicalWorkDisclaimer";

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
        <h3 className="pt-2 font-semibold text-slate-800">
          תנאי שימוש בכלי AI ושקיפות לגבי התוצרים
        </h3>
        <ClinicalWorkDisclaimer />
      </>
    ),
  },
];

export default function PrivacyCenter() {
  return (
    <div className="min-h-screen bg-white font-sans" dir="rtl">
      <nav className="sticky top-0 z-50 flex items-center justify-between gap-2 border-b border-slate-100 bg-white/80 px-4 py-3 backdrop-blur-md md:px-6 md:py-4">
        <Link
          to="/"
          className="flex shrink-0 items-center gap-2 rounded-lg text-lg font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 md:text-xl"
        >
          <BrandMark className="h-8 w-8 md:h-9 md:w-9" />
          <StepUpWordmark className="text-lg md:text-xl" />
        </Link>
        <div className="flex items-center gap-2">
          <AdminWhatsAppHelp variant="nav" preset="join" />
          <Button asChild variant="ghost" className="hidden rounded-full px-4 text-sm md:inline-flex">
            <Link to="/join">הצטרפות</Link>
          </Button>
          <Button asChild className="rounded-full px-4 text-sm md:px-6 md:text-base">
            <Link to="/auth">כניסה</Link>
          </Button>
        </div>
      </nav>

      <main>
        <header className="border-b border-slate-100 bg-slate-50 px-4 py-12 md:py-16">
          <div className="mx-auto max-w-5xl">
            <div className="mx-auto max-w-3xl text-center">
              <div className="mb-5 inline-flex items-center justify-center rounded-full bg-primary/10 p-2">
                <ShieldCheck className="ml-2 h-5 w-5 text-primary" />
                <span className="px-2 text-xs font-medium text-primary md:text-sm">
                  פרטיות ברורה לפני שמתחילים
                </span>
              </div>
              <h1 className="text-3xl font-extrabold leading-tight text-slate-900 sm:text-4xl md:text-5xl">
                אתם שולטים במה שנכנס
                <br />
                <span className="text-primary">ומה שנשלח.</span>
              </h1>
              <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-slate-600 md:text-lg">
                כאן מוסבר בקצרה מי יכול לגשת למידע, מה אפשר לשתף, מה אפשר להוריד
                או למחוק, ואיך הפעולות החכמות מטופלות. התוכן מתאר את ההתנהגות
                הקיימת במערכת — לא הבטחה למדיניות שאינה מיושמת.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Button asChild size="lg" className="h-12 rounded-2xl px-8 text-base shadow-lg shadow-primary/20">
                  <Link to="/join">פתיחת חשבון חינמי</Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="h-12 rounded-2xl px-8 text-base">
                  <Link to="/">חזרה לדף הבית</Link>
                </Button>
              </div>
            </div>
          </div>
        </header>

        <section className="bg-white px-4 py-12 md:py-16">
          <div className="mx-auto grid max-w-5xl gap-5 md:grid-cols-2 md:gap-6">
            {sections.map((section) => {
              const Icon = section.icon;
              return (
                <Card key={section.title} className="rounded-3xl border-slate-100 bg-slate-50 shadow-none">
                  <CardHeader className="p-6 pb-3 md:p-8 md:pb-3">
                    <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h2 className="text-lg font-bold text-slate-900">{section.title}</h2>
                  </CardHeader>
                  <CardContent className="space-y-3 p-6 pt-0 text-sm leading-7 text-slate-600 md:p-8 md:pt-0">
                    {section.children}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>

        <section className="bg-white px-4 pb-12 md:pb-16">
          <div className="mx-auto max-w-5xl rounded-3xl border border-slate-100 bg-white p-6 shadow-sm md:p-8">
            <h2 className="text-lg font-bold text-slate-900">מדידת פרסום של Google Ads</h2>
            <p className="mt-3 text-sm leading-7 text-slate-600">
              רק לאחר אישור נשלחת מדידת צפייה בדף הבית, בעמוד ההצטרפות או בעמוד המחירים
              באתר StepUp. Google Ads מקבלת כתובת ציבורית נקייה של העמוד, ללא פרמטרים
              מהכתובת, וכן עשויה לקבל נתונים טכניים של הדפדפן. לא נשלחים ערכי טופס,
              פרטי זהות או מידע רפואי וקליני. אפשר לשנות את ההעדפה בכל עת; היא נפרדת
              מהעדפת Meta שמופיעה בהמשך.
            </p>
            <GoogleAdsTrackingPreferences />
          </div>
        </section>

        <section className="bg-white px-4 pb-12 md:pb-16">
          <div className="mx-auto max-w-5xl rounded-3xl border border-slate-100 bg-white p-6 shadow-sm md:p-8">
            <h2 className="text-lg font-bold text-slate-900">מדידת פרסום של Meta</h2>
            <p className="mt-3 text-sm leading-7 text-slate-600">
              רק לאחר אישור נמדדים ביקורים בעמודי השיווק וההרשמה הציבוריים. לא נשלחים
              פרטי הרשמה, פרטי קשר או מידע טיפולי. אפשר לשנות את ההעדפה בכל עת.
            </p>
            <MetaTrackingPreferences />
          </div>
        </section>

        <section className="bg-white px-4 pb-12 md:pb-16">
          <div className="mx-auto max-w-5xl rounded-3xl border border-slate-100 bg-slate-50 p-6 md:p-8">
            <h2 className="text-lg font-bold text-slate-900">עדכונים במייל</h2>
            <p className="mt-3 text-sm leading-7 text-slate-600">
              ההרשמה לעדכונים על חידושים ויכולות ב-STEPUP היא לבחירתך, נפרדת
              מהודעות שירות ב-WhatsApp או ב-SMS ומהודעות חשבון חיוניות, ואפשר
              לבטל אותה בכל עת. הבחירה האישית נשמרת רק לאחר הצטרפות מפורשת או
              ביטול מפורש בהגדרות החשבון.
            </p>
            <Button asChild variant="outline" className="mt-4 min-h-11">
              <Link to="/auth">כניסה לניהול העדפות העדכונים במייל</Link>
            </Button>
          </div>
        </section>

        <section className="bg-primary/5 px-4 py-12">
          <div className="mx-auto max-w-3xl rounded-3xl border border-primary/10 bg-white p-6 shadow-sm md:p-8">
            <div className="flex items-start gap-3 text-sm leading-7 text-slate-700">
              <HeartPulse className="mt-1 h-5 w-5 shrink-0 text-primary" />
              <p>
                פרטיות טובה מתחילה גם בבחירה של המידע שמזינים: השתמשו בשם בדוי
                כשאפשר, שתפו רק עם מי שצריך, ובדקו כל מסמך לפני הורדה או שליחה.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="space-y-3 border-t border-slate-100 px-4 py-8 text-center text-xs text-slate-400 md:py-10 md:text-sm">
        <div className="flex items-center justify-center gap-3 text-slate-500">
          <span className="inline-flex items-center gap-1">
            <HeartPulse className="h-3.5 w-3.5 text-primary" /> מרפאות
          </span>
          <span className="inline-flex items-center gap-1">
            <School className="h-3.5 w-3.5 text-primary" /> בתי ספר
          </span>
        </div>
        <div className="flex flex-col items-center gap-2">
          <AdminWhatsAppHelp variant="link" />
          <Link to="/privacy" className="text-primary hover:underline">
            מרכז הפרטיות
          </Link>
        </div>
        <p>© 2026 StepUp - כל הזכויות שמורות</p>
      </footer>
    </div>
  );
}