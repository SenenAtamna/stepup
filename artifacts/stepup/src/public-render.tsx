import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Link, StaticRouter } from "react-router-dom";
import Index from "@/pages/Index";
import PrivacyCenter from "@/pages/PrivacyCenter";
import PlanInformation from "@/components/public/PlanInformation";
import { SignupPlanCopy } from "@/components/public/SignupPlanCopy";
export { publicRoutes } from "@/public-routes";

/** Intentionally excludes AuthProvider, API clients, and all account/patient screens. */
export function renderPublicRoute(path: string) {
  const pages: Record<string, React.ReactNode> = {
    "/": <Index />,
    "/privacy": <PrivacyCenter />,
    "/pricing": <PlanInformation />,
    "/install": (
      <main className="mx-auto max-w-5xl space-y-5 px-4 py-8 pb-16" dir="rtl">
        <h1 className="text-3xl font-bold">כך מוסיפים את StepUp למסך הבית</h1>
        <p>מדריך פתוח לכולם להתקנה ב-Safari באייפון וב-Chrome ב-Android.</p>
        <figure className="mx-auto flex max-w-sm flex-col items-center gap-3 rounded-xl border border-[#E6F4F1] bg-[#F4F8F7] p-2">
          <img
            src="/pwa-guide/ios-step-1.webp"
            alt="דף StepUp ב-Safari, עם תפריט הדפדפן בסרגל התחתון"
            className="mx-auto block max-h-[38dvh] w-auto max-w-full rounded-lg object-contain shadow-sm"
          />
          <figcaption>שלב 1: פתיחת תפריט Safari</figcaption>
        </figure>
        <ol className="mx-auto grid max-w-xl gap-2">
          <li>פותחים את תפריט Safari.</li>
          <li>בוחרים Share.</li>
          <li>פותחים את כל הפעולות ב-View More.</li>
          <li>בוחרים Add to Home Screen.</li>
          <li>משאירים את השם StepUp ומקישים Add.</li>
          <li>פותחים את StepUp ממסך הבית.</li>
        </ol>
        <nav aria-label="קישורים ראשיים" className="flex flex-wrap gap-4">
          <Link to="/auth">כניסה למערכת</Link>
          <Link to="/join">פתיחת חשבון חינם</Link>
          <Link to="/">דף הבית</Link>
        </nav>
      </main>
    ),
    "/join": (
      <main className="max-w-3xl mx-auto p-8 space-y-5" dir="rtl">
        <h1 className="text-3xl font-bold">הצטרפות ל-StepUp</h1>
        <SignupPlanCopy />
        <p>פותחים חשבון ומרכזים במקום אחד את תיקי המטופלים, המפגשים והמסמכים המקצועיים.</p>
        <p>לאחר ההרשמה יש לאמת את כתובת האימייל כדי להתחיל לעבוד.</p>
        <nav aria-label="קישורים ראשיים" className="flex flex-wrap gap-4">
          <Link to="/">דף הבית</Link>
          <Link to="/auth">כניסה למערכת</Link>
          <Link to="/pricing">מסלולים ומחירים</Link>
          <Link to="/privacy">מרכז הפרטיות</Link>
        </nav>
      </main>
    ),
  };
  if (!(path in pages)) throw new Error(`Not a public route: ${path}`);
  return renderToStaticMarkup(
    <StaticRouter location={path}><div id="public-content">{pages[path]}</div></StaticRouter>,
  );
}
