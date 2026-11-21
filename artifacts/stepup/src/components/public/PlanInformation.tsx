import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { invokeApi } from "@/lib/apiClient";

type PublicPlan = {
  id: string;
  name: string;
  plan_type: "personal" | "team" | "institutional";
  price_incl_vat: number;
  billing_cycle: "monthly" | "annual";
  max_seats: number | null;
  max_children: number | null;
  features: string[];
};

/** Only shows catalog prices after the server confirms public visibility. */
export default function PlanInformation({ children }: { children?: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [visible, setVisible] = useState(false);
  const [plans, setPlans] = useState<PublicPlan[]>([]);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let active = true;
    void invokeApi("pricing-plans", {}, { method: "GET", allowAnon: true }).then(({ data, error }) => {
      if (!active) return;
      if (error) {
        setLoadError(true);
        setVisible(false);
        setPlans([]);
      } else {
        setVisible(data?.visible === true);
        setPlans(Array.isArray(data?.plans) ? data.plans : []);
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const money = (value: number) =>
    new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 2 }).format(value);

  return (
    <main className="max-w-5xl mx-auto space-y-6 px-4 py-8 pb-16" dir="rtl">
      <nav
        aria-label="קישורים ראשיים"
        className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap"
      >
        <Button asChild type="button" variant="outline" className="min-h-11 w-full whitespace-normal sm:w-auto">
          <Link to="/">StepUp — דף הבית</Link>
        </Button>
        <Button asChild type="button" variant="outline" className="min-h-11 w-full whitespace-normal sm:w-auto">
          <Link to="/join">פתיחת חשבון חינמי</Link>
        </Button>
        <Button asChild type="button" className="min-h-11 w-full whitespace-normal sm:w-auto">
          <Link to="/auth">כניסה למערכת</Link>
        </Button>
        <Button asChild type="button" variant="outline" className="min-h-11 w-full whitespace-normal sm:w-auto">
          <Link to="/privacy">מרכז הפרטיות</Link>
        </Button>
      </nav>
      {loading ? (
        <Card className="border-none shadow-xl bg-white">
          <CardContent className="flex items-center justify-center gap-3 py-16 text-sm text-slate-600" role="status">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            טוען את פרטי המסלולים…
          </CardContent>
        </Card>
      ) : !visible ? (
        <Card className="border-none shadow-xl overflow-hidden bg-white">
          <header className="bg-primary text-white p-8 text-center space-y-3">
            <Sparkles className="w-8 h-8 mx-auto" aria-hidden="true" />
            <h1 className="text-3xl md:text-4xl font-black">מסלולים והרשאות ב-StepUp</h1>
          </header>
          <CardContent className="p-6 md:p-8 space-y-4 text-center">
            <h2 className="text-xl font-bold text-slate-900">
              {loadError ? "לא ניתן לטעון כרגע את פרטי המסלולים" : "פרטי המחירון אינם מוצגים כרגע"}
            </h2>
            <p className="text-sm leading-6 text-slate-600">
              {loadError
                ? "אפשר לנסות שוב מאוחר יותר או לפנות למנהל/ת המערכת."
                : "אפשר לפנות למנהל/ת המערכת לקבלת מידע על מסלולים ורישיונות."}
            </p>
            <div className="flex flex-col justify-center gap-2 sm:flex-row">
              {loadError ? (
                <Button type="button" variant="outline" onClick={() => window.location.reload()}>ניסיון חוזר</Button>
              ) : null}
              <Button asChild><Link to="/join">פתיחת חשבון</Link></Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card className="border-none shadow-xl overflow-hidden bg-white">
        <header className="bg-primary text-white p-8 text-center space-y-3">
          <Sparkles className="w-8 h-8 mx-auto" aria-hidden="true" />
          <h1 className="text-3xl md:text-4xl font-black">מסלולים ומחירים של StepUp</h1>
          <p>כל המסלולים והמחירים הפעילים שמפורסמים על ידי STEPUP.</p>
        </header>
        <CardContent className="p-5 md:p-8">
          {plans.length ? (
            <div
              className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 lg:grid-cols-3"
              data-testid="public-plans-grid"
            >
              {plans.map((plan, index) => {
                const centerLastCard =
                  plans.length % 2 === 1 && index === plans.length - 1;
                return (
                  <article
                    key={plan.id}
                    className={`h-fit rounded-2xl border border-slate-200 bg-white p-5 shadow-sm ${
                      centerLastCard
                        ? "md:col-span-2 md:mx-auto md:w-1/2 lg:col-span-1 lg:mx-0 lg:w-auto"
                        : ""
                    }`}
                  >
                    <p className="text-xs font-bold text-primary">
                      {plan.plan_type === "personal" ? "מסלול אישי" : plan.plan_type === "team" ? "מסלול צוותי" : "מסלול מוסדי"}
                    </p>
                    <h2 className="mt-2 text-xl font-bold text-slate-900">{plan.name}</h2>
                    <p className="mt-4 text-3xl font-black text-slate-900">
                      {money(plan.price_incl_vat)}
                      <span className="mr-1 text-sm font-normal text-slate-500">/{plan.billing_cycle === "annual" ? "שנה" : "חודש"} · כולל מע״מ</span>
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2 text-xs text-slate-600">
                      {plan.max_seats !== null ? <span className="rounded-full bg-slate-100 px-3 py-1">עד {plan.max_seats} מושבים</span> : null}
                      {plan.max_children !== null ? <span className="rounded-full bg-slate-100 px-3 py-1">עד {plan.max_children} תלמידים/ילדים</span> : null}
                    </div>
                    {plan.features.length ? (
                      <ul className="mt-4 space-y-2">
                        {plan.features.map((feature, index) => (
                          <li key={`${plan.id}-${index}`} className="flex items-start gap-2 text-sm text-slate-700">
                            <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />{feature}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-600">אין כרגע מסלולים פעילים לפרסום.</p>
          )}
          <div className="mt-5 space-y-3 rounded-xl bg-slate-50 p-4">
            <p className="text-xs leading-5 text-slate-600">הצגת מחירון אינה מפעילה רכישה או חיוב אוטומטי. לקבלת פרטים על הצטרפות או רישיון, התחברו לחשבון.</p>
            {children ?? <Button asChild variant="outline"><Link to="/auth">כניסה לבקשת מסלול</Link></Button>}
          </div>
        </CardContent>
      </Card>
      )}
    </main>
  );
}
