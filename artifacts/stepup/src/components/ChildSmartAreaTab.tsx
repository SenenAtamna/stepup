import React from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Sparkles } from "lucide-react";

type ChildSmartAreaTabProps = {
  childId: string;
};

const previewItems = [
  "הצעות עבודה מותאמות לילד על בסיס הפרופיל, המטרות והמפגשים",
  "שמירת תזכורות קצרות ונוחות להמשך העבודה במפגש הבא",
  "תובנות חכמות ורעיונות תיווך — זמינים מתי שתרצו, לגמרי לבחירתכם",
];

export function ChildSmartAreaTab({ childId }: ChildSmartAreaTabProps) {
  const headingId = `child-smart-area-heading-${childId}`;

  return (
    <section
      dir="rtl"
      aria-labelledby={headingId}
      className="outline-none"
      data-testid="child-smart-area-tab"
    >
      <Card className="overflow-hidden border-teal-100 bg-gradient-to-br from-white via-teal-50/40 to-cyan-50/50 shadow-sm">
        <CardContent className="space-y-5 p-5 md:p-7">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-100 text-teal-800">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <Badge
              variant="outline"
              className="border-teal-200 bg-white/80 text-teal-800"
            >
              בקרוב ב-STEPUP
            </Badge>
          </div>

          <div className="space-y-2">
            <h2
              id={headingId}
              className="text-xl font-bold leading-8 text-slate-900 md:text-2xl"
            >
              אזור חכם — מותאם אישית לכל ילד
            </h2>
            <p className="max-w-3xl text-sm leading-7 text-slate-600 md:text-base">
              כאן ירוכזו בקרוב רעיונות ותובנות קצרות ואופציונליות שיעזרו לכם
              לדייק את העבודה בתיק, בלי להעמיס:
            </p>
          </div>

          <ul className="space-y-3">
            {previewItems.map((item) => (
              <li key={item} className="flex items-start gap-3 text-sm leading-7 text-slate-700 md:text-base">
                <span
                  aria-hidden="true"
                  className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-600"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <p
            role="status"
            className="rounded-xl border border-teal-100 bg-white/80 px-4 py-3 text-sm leading-6 text-teal-900"
          >
            הפיצ׳ר נמצא בפיתוח ויעלה בקרוב — אין צורך בפעולה מצדכם.
          </p>
        </CardContent>
      </Card>
    </section>
  );
}
