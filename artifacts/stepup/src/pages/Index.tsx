"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Link, useNavigate } from "react-router-dom";
import {
  HeartPulse,
  FileText,
  Check,
  Sparkles,
  Users,
  School,
  BookOpen,
  LockKeyhole,
  Share2,
  ShieldCheck,
} from "lucide-react";
import { AdminWhatsAppHelp } from "@/components/AdminWhatsAppHelp";
import { BrandMark } from "@/components/BrandMark";
import { APP_PROFESSION_LABELS } from "@/utils/profession-form-config";
import { DEFAULT_FREE_CHILD_LIMIT, MULTI_PATIENT_PRICING_COPY } from "@/lib/admin-catalog";
import { trackEvent } from "@/lib/analytics";

const Index = () => {
  const navigate = useNavigate();

  const goToJoin = (location: string) => {
    trackEvent("landing_cta_click", { location, destination: "signup" });
    navigate("/join");
  };

  const goToAuth = (location: string) => {
    trackEvent("landing_cta_click", { location, destination: "login" });
    navigate("/auth");
  };

  useEffect(() => {
    const revealElements = Array.from(
      document.querySelectorAll<HTMLElement>("[data-reveal]"),
    );
    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    if (prefersReducedMotion || !("IntersectionObserver" in window)) {
      revealElements.forEach((element) => element.classList.add("is-visible"));
      return;
    }

    revealElements.forEach((element, index) => {
      element.classList.add("scroll-reveal");
      element.style.setProperty(
        "--reveal-delay",
        `${Math.min(index % 3, 2) * 70}ms`,
      );
    });

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -48px" },
    );

    revealElements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="min-h-screen bg-white font-sans" dir="rtl">
      <nav className="border-b border-slate-100 py-3 md:py-4 px-4 md:px-6 flex items-center justify-between sticky top-0 bg-white/80 backdrop-blur-md z-50 gap-2">
        <Link
          to="/"
          className="flex items-center gap-2 text-primary font-bold text-lg md:text-xl shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          <BrandMark className="h-8 w-8 md:h-9 md:w-9" />
          <span>StepUp</span>
        </Link>
        <div className="flex items-center gap-2">
          <AdminWhatsAppHelp variant="nav" preset="join" />
          <Button
            variant="ghost"
            className="hidden md:inline-flex rounded-full px-4 text-sm"
            onClick={() => document.getElementById("pricing")?.scrollIntoView({ behavior: "smooth" })}
          >
            תמחור
          </Button>
          <Button
            variant="ghost"
            className="hidden md:inline-flex rounded-full px-4 text-sm"
            onClick={() => document.getElementById("privacy")?.scrollIntoView({ behavior: "smooth" })}
          >
            פרטיות
          </Button>
          <Button
            variant="ghost"
            className="hidden sm:inline-flex rounded-full px-4 text-sm"
            onClick={() => goToJoin("nav")}
          >
            הצטרפות
          </Button>
          <Button onClick={() => goToAuth("nav")} className="rounded-full px-4 md:px-6 text-sm md:text-base">
            כניסה
          </Button>
        </div>
      </nav>

      <header className="bg-slate-50 border-b border-slate-100 py-12 md:py-20 px-4">
        <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
          <div className="landing-hero-copy space-y-5 md:space-y-6 text-center lg:text-right">
            <div className="landing-hero-item inline-flex items-center justify-center p-2 bg-primary/10 rounded-full">
              <Sparkles className="w-5 h-5 text-primary ml-2" />
              <span className="text-primary font-medium px-2 text-xs md:text-sm">
                למטפלים ולאנשי חינוך
              </span>
            </div>
            <h1 className="landing-hero-item text-3xl sm:text-4xl md:text-5xl font-extrabold text-slate-900 leading-tight">
              יום עבודה ברור.
              <br />
              <span className="text-primary">תל״א וסיכום בלחיצה.</span>
            </h1>
            <p className="landing-hero-item text-base md:text-lg text-slate-600 max-w-xl mx-auto lg:mx-0">
              StepUp מרכזת מטופלים, פגישות ודפי עזר בעברית. מתיק הילד מפיקים סיכום טיפול ועדכון להורים — בלי לבחור תבניות ובלי מונחים באנגלית.
            </p>
            <p className="landing-hero-item text-sm text-slate-500">
              חשבון חינמי קבוע לעד {DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים, ללא תשלום וללא תאריך תפוגה.
            </p>
            <div className="landing-hero-item flex flex-wrap justify-center lg:justify-start gap-3">
              <Button
                size="lg"
                className="text-base px-8 h-12 rounded-2xl shadow-lg shadow-primary/20"
                onClick={() => goToJoin("hero")}
              >
                פתיחת חשבון חינמי
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="text-base px-8 h-12 rounded-2xl"
                onClick={() => goToAuth("hero")}
              >
                כניסה למערכת
              </Button>
            </div>
            <p className="landing-hero-item text-xs text-slate-400 flex items-center justify-center lg:justify-start gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              הנתונים נשמרים בישראל, בהתאם להגנת מידע רפואי
            </p>
          </div>
          <div className="landing-hero-product">
            <ProductPreview />
          </div>
        </div>
      </header>

      <section data-reveal className="landing-deferred landing-deferred--short py-10 px-4 bg-white border-b border-slate-100">
        <div className="max-w-5xl mx-auto flex flex-wrap justify-center gap-2">
          {APP_PROFESSION_LABELS.map((label) => (
            <span
              key={label}
              className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs md:text-sm text-slate-600"
            >
              {label}
            </span>
          ))}
        </div>
      </section>

      <section data-reveal className="landing-deferred landing-deferred--medium py-12 md:py-16 px-4 bg-white">
        <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-5 md:gap-6">
          {[
            {
              icon: Users,
              title: "יום עבודה ברור",
              text: "מטופלים, יומן פגישות ודפי עזר — בלי ספירות, ניסיון או תבניות מיותרות על המסך.",
            },
            {
              icon: FileText,
              title: "תל״א וסיכומים במקום אחד",
              text: "מתיק הילד מפיקים סיכום טיפול כקובץ ועדכון קצר להורים, לפי המקצוע והחומר שכבר תיעדתם.",
            },
            {
              icon: BookOpen,
              title: "דפי עזר בעברית",
              text: "הנחיות ושאלות לפי מקצוע, מתוך המסמכים המקצועיים שלכם — לא מונחים טכניים באנגלית.",
            },
          ].map((item) => (
            <div data-reveal key={item.title} className="rounded-3xl bg-slate-50 border border-slate-100 p-6 md:p-8">
              <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mb-4">
                <item.icon className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-lg text-slate-900">{item.title}</h3>
              <p className="text-sm text-slate-500 mt-2 leading-relaxed">{item.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section data-reveal id="privacy" className="landing-deferred landing-deferred--large py-12 md:py-16 px-4 bg-slate-50 border-y border-slate-100">
        <div className="max-w-5xl mx-auto">
          <div className="max-w-2xl mx-auto text-center mb-8">
            <p className="text-sm font-semibold text-primary mb-2">פרטיות ברורה לפני שמתחילים</p>
            <h2 className="text-2xl md:text-3xl font-bold text-slate-900">אתם שולטים במה שנכנס ומה שנשלח</h2>
            <p className="text-sm md:text-base text-slate-500 mt-3 leading-relaxed">
              StepUp מציגה בצורה ברורה מי יכול לגשת למידע, מה אפשר לשתף ואיך להשתמש בשם בדוי
              כשאין צורך בשם מלא.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-5">
            {[
              {
                icon: LockKeyhole,
                title: "גישה לפי הרשאות",
                text: "המידע נגיש לפי החשבון, הרשאות השיתוף והקישורים שנשלחו בפועל.",
              },
              {
                icon: ShieldCheck,
                title: "שם בדוי כשאפשר",
                text: "אפשר להשתמש בראשי תיבות, בכינוי או במזהה פנימי במקום שם מלא.",
              },
              {
                icon: Share2,
                title: "שיתוף בשליטתכם",
                text: "משתפים רק את המסמך הנדרש, עם הנמען המתאים, ואפשר לבטל שיתוף.",
              },
            ].map((item) => (
              <div data-reveal key={item.title} className="rounded-3xl bg-white border border-slate-200 p-5 md:p-6 shadow-sm">
                <div className="w-11 h-11 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mb-4">
                  <item.icon className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-lg text-slate-900">{item.title}</h3>
                <p className="text-sm text-slate-500 mt-2 leading-relaxed">{item.text}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 flex justify-center">
            <Button variant="outline" className="rounded-2xl" onClick={() => navigate("/privacy")}>
              למרכז הפרטיות המלא
            </Button>
          </div>
        </div>
      </section>

      <section data-reveal id="pricing" className="landing-deferred landing-deferred--large py-8 md:py-16 px-4 bg-slate-50 border-y border-slate-100">
        <div className="max-w-5xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-8">
            <p className="text-sm font-semibold text-primary mb-2">תמחור פשוט וברור</p>
            <h2 className="text-2xl md:text-3xl font-bold text-slate-900">מתחילים בחינם, בלי הפתעות</h2>
            <p className="text-sm md:text-base text-slate-500 mt-3">
              כל מטפל/ת יכול/ה להשתמש ב-StepUp ללא תשלום וללא תאריך תפוגה.
            </p>
          </div>

             <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-5 max-w-5xl mx-auto items-start">
              <div data-reveal className="rounded-3xl bg-white border border-primary/20 shadow-sm overflow-hidden">
                 <div className="grid grid-cols-1 sm:grid-cols-[0.9fr_1.4fr] h-auto sm:h-full">
               <div className="bg-primary text-white p-5 md:p-8 text-center flex flex-col items-center justify-center">
                <span className="text-sm text-white/80">המסלול הנוכחי</span>
                <p className="text-5xl font-black mt-2">₪0</p>
                <p className="text-white/80 mt-1">חינם לתמיד</p>
                <Button
                  variant="secondary"
                  className="mt-6 rounded-2xl px-6"
                   onClick={() => goToJoin("pricing")}
                >
                  פתיחת חשבון חינמי
                </Button>
              </div>

               <div className="p-5 md:p-8 space-y-3 md:space-y-4">
                <h3 className="text-xl font-bold text-slate-900">כל מה שצריך כדי להתחיל</h3>
                <div className="space-y-3">
                  {[
                    `עד ${DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים`,
                    "תיעוד, דוחות, יומן, כלים חכמים ותיק מטופל",
                    "ללא כרטיס אשראי או אמצעי תשלום",
                    "ללא תאריך תפוגה",
                  ].map((item) => (
                    <div key={item} className="flex items-center gap-2 text-sm text-slate-700">
                      <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                      {item}
                    </div>
                  ))}
                </div>

                 <div className="rounded-2xl bg-amber-50 border border-amber-100 p-3 md:p-4 flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                   <p className="text-sm leading-5 md:leading-6 text-slate-700">
                    חוששים לפרטיות? אפשר להשתמש בראשי תיבות או בכינוי במקום בשם האמיתי של המטופל.
                    זה מפחית חשיפה, אך לא הופך מידע טיפולי לאנונימי.
                  </p>
                </div>
              </div>
             </div>
              </div>
              <div data-reveal className="rounded-3xl bg-white border border-slate-200 shadow-sm p-5 md:p-8 flex flex-col">
               <div className="flex items-center justify-between gap-3">
                 <div>
                   <p className="text-sm font-semibold text-primary">ליותר מ־{DEFAULT_FREE_CHILD_LIMIT} מטופלים</p>
                   <h3 className="text-xl font-bold text-slate-900 mt-1">הרחבת חשבון</h3>
                 </div>
                 <Users className="w-7 h-7 text-primary" />
               </div>
                <div className="grid grid-cols-2 gap-3 mt-4 md:mt-6">
                 <div className="rounded-2xl bg-slate-50 p-4 text-center">
                   <p className="text-2xl font-black text-slate-900">{MULTI_PATIENT_PRICING_COPY.monthly.split(" ")[0]}</p>
                   <p className="text-xs text-slate-500 mt-1">לחודש</p>
                 </div>
                 <div className="rounded-2xl bg-slate-50 p-4 text-center">
                   <p className="text-2xl font-black text-slate-900">{MULTI_PATIENT_PRICING_COPY.yearly.split(" ")[0]}</p>
                   <p className="text-xs text-slate-500 mt-1">לשנה</p>
                 </div>
               </div>
                <p className="text-sm text-slate-600 leading-relaxed mt-4 md:mt-5">
                 המחיר מיועד לחשבונות שצריכים לנהל יותר מ־{DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים.
                 {MULTI_PATIENT_PRICING_COPY.annualSavings}
               </p>
                <p className="text-xs text-slate-500 mt-2 md:mt-3">
                 {MULTI_PATIENT_PRICING_COPY.adminManaged}
               </p>
                 <div className="pt-4 md:pt-6">
                 <AdminWhatsAppHelp preset="upgrade" label="בקשת הרחבה מול מנהל המערכת" />
               </div>
             </div>
            </div>
          </div>
      </section>

        <section data-reveal className="landing-deferred landing-deferred--medium py-12 px-4 bg-primary/5">
         <div data-reveal className="max-w-3xl mx-auto bg-white rounded-3xl p-6 md:p-8 shadow-sm border border-primary/10">
          <h2 className="text-2xl md:text-3xl font-bold text-slate-900 mb-2">הצטרפות למערכת</h2>
          <p className="text-sm text-slate-500 mb-4">
            פותחים חשבון חינמי קבוע לשימוש עם עד {DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים, ללא תשלום וללא תאריך תפוגה.
          </p>
          <div className="space-y-3">
            {[
              "נרשמים עם שם, אימייל, טלפון, מקצוע וסיסמה אישית",
              "נכנסים מיד עם האימייל והסיסמה שבחרתם",
              `מתחילים עם חשבון חינמי קבוע לעד ${DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים`,
            ].map((text) => (
              <div key={text} className="flex items-center gap-2 text-sm md:text-base text-slate-700">
                <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                {text}
              </div>
            ))}
          </div>
           <Button className="mt-6" onClick={() => goToJoin("bottom")}>
            הרשמה ופתיחת חשבון
          </Button>
          <div className="mt-4">
            <AdminWhatsAppHelp preset="join" />
          </div>
        </div>
      </section>

      <footer className="py-8 md:py-10 border-t border-slate-100 text-center text-slate-400 text-xs md:text-sm px-4 space-y-2">
        <div className="flex items-center justify-center gap-3 text-slate-500">
          <span className="inline-flex items-center gap-1">
            <HeartPulse className="w-3.5 h-3.5 text-primary" /> מרפאות
          </span>
          <span className="inline-flex items-center gap-1">
            <School className="w-3.5 h-3.5 text-primary" /> בתי ספר
          </span>
        </div>
        <div className="flex flex-col items-center gap-2">
          <AdminWhatsAppHelp variant="link" />
          <button
            type="button"
            className="text-primary hover:underline"
            onClick={() => navigate("/privacy")}
          >
            מרכז הפרטיות
          </button>
        </div>
        <p>© 2026 StepUp - כל הזכויות שמורות</p>
      </footer>
    </div>
  );
};

function ProductPreview() {
  return (
    <div className="relative mx-auto w-full max-w-md">
      <div className="rounded-3xl border border-slate-200 bg-white shadow-xl shadow-slate-200/80 overflow-hidden">
        <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between">
          <span className="text-sm font-bold">תיק ילד</span>
          <span className="text-[11px] text-slate-300">תל״א וסיכומים</span>
        </div>
        <div className="p-4 space-y-3 bg-slate-50">
          <div className="rounded-2xl bg-white border border-slate-100 p-3">
            <p className="text-sm font-bold text-slate-900">נועה כהן</p>
            <p className="text-xs text-slate-500 mt-0.5">כיתה ב׳ · ריפוי בעיסוק</p>
          </div>
          <div className="flex gap-2">
            <span className="flex-1 text-center text-xs font-bold py-2 rounded-xl bg-primary text-white">
              תל״א וסיכומים
            </span>
            <span className="flex-1 text-center text-xs font-medium py-2 rounded-xl bg-white text-slate-500 border border-slate-200">
              פגישות
            </span>
          </div>
          <div className="rounded-2xl bg-white border border-slate-100 p-3 space-y-2">
            <div className="w-full h-10 rounded-xl bg-primary text-white text-sm font-bold flex items-center justify-center">
              הפק סיכום טיפול
            </div>
            <div className="w-full h-10 rounded-xl bg-white border border-slate-200 text-slate-800 text-sm font-bold flex items-center justify-center">
              עדכון להורים
            </div>
            <p className="text-[11px] text-slate-400 text-center">לחיצה אחת, לפי המקצוע והתיעוד</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Index;
