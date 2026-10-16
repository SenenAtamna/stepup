import React from "react";
import { Link } from "react-router-dom";
import { Check, Sparkles, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DEFAULT_FREE_CHILD_LIMIT } from "@workspace/stepup-catalog";

/** Public plan facts only. Account requests are supplied separately, never during SSG. */
export default function PlanInformation({ children }: { children?: React.ReactNode }) {
  return (
    <main className="max-w-5xl mx-auto space-y-6 px-4 py-8 pb-16" dir="rtl">
      <nav aria-label="קישורים ראשיים" className="flex flex-wrap gap-4 text-primary">
        <Link to="/">StepUp — דף הבית</Link>
        <Link to="/join">פתיחת חשבון חינמי</Link>
        <Link to="/auth">כניסה למערכת</Link>
        <Link to="/privacy">מרכז הפרטיות</Link>
      </nav>
      <Card className="border-none shadow-xl overflow-hidden bg-white">
        <header className="bg-primary text-white p-8 text-center space-y-3">
          <Sparkles className="w-8 h-8 mx-auto" aria-hidden="true" />
          <h1 className="text-3xl md:text-4xl font-black">מסלולים ומחירים של StepUp</h1>
          <p>גישה חינמית קבועה לעד {DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים, והרחבה בתיאום לפי הצורך.</p>
        </header>
        <CardContent className="p-6 md:p-8 space-y-5">
          <h2 className="text-2xl font-bold">החשבון החינמי — ₪0</h2>
          <p>כל מטפל/ת יכול/ה להשתמש ב־StepUp ללא הגבלת זמן ולנהל עד {DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים.</p>
          <ul className="rounded-2xl bg-slate-50 p-5 space-y-3">
            {[
              `עד ${DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים`,
              "תיעוד, דוחות, יומן, כלים חכמים ותיק מטופל",
              "אין תאריך תפוגה לחשבון",
              "אין צורך בכרטיס אשראי או באמצעי תשלום",
            ].map((item) => (
              <li key={item} className="flex items-center gap-2 text-sm text-slate-700">
                <Check className="w-4 h-4 text-emerald-500" aria-hidden="true" />{item}
              </li>
            ))}
          </ul>
          <Button asChild><Link to="/join">פתיחת חשבון חינמי</Link></Button>
        </CardContent>
      </Card>
      <Card className="border-none shadow-xl bg-white">
        <CardContent className="p-6 md:p-8 space-y-4">
          <Users className="w-6 h-6 text-primary" aria-hidden="true" />
          <h2 className="text-xl md:text-2xl font-black text-slate-900">
            צריכים יותר מ־{DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים?
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            החשבון החינמי פתוח לשימוש עם עד {DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים.
            להרחבה אפשר לבקש מסלול חודשי או שנתי. המחיר ותנאי ההרחבה נקבעים בתיאום מול מנהל המערכת.
          </p>
          <p className="text-sm text-slate-500">ההרחבה מתבצעת בתיאום מול מנהל המערכת, ללא חיוב אוטומטי באתר.</p>
          {children ?? (
            <Button asChild variant="outline"><Link to="/auth">כניסה לשליחת בקשת הרחבה ולצפייה בסטטוס</Link></Button>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
