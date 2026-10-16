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
