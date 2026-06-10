"use client";

import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { HeartPulse, ClipboardCheck, BrainCircuit, FileText, Check, Star, ShieldCheck } from "lucide-react";

const Index = () => {
  const navigate = useNavigate();

  const scrollToPricing = () => {
    const element = document.getElementById('pricing');
    element?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-white font-sans" dir="rtl">
      {/* Navigation Bar */}
      <nav className="border-b border-slate-100 py-3 md:py-4 px-4 md:px-6 flex items-center justify-between sticky top-0 bg-white/80 backdrop-blur-md z-50">
        <div className="flex items-center gap-2 text-primary font-bold text-lg md:text-xl cursor-pointer" onClick={() => navigate('/')}>
          <div className="bg-primary p-1.5 rounded-lg">
            <HeartPulse className="w-4 h-4 md:w-5 md:h-5 text-white" />
          </div>
          <span>StepUp</span>
        </div>
        
        <div className="flex items-center gap-2 md:gap-3">
          <Button variant="ghost" onClick={() => navigate('/auth')} className="text-slate-600 text-sm md:text-base px-3 md:px-4">
            כניסה
          </Button>
          <Button onClick={() => navigate('/auth')} className="rounded-full px-4 md:px-6 text-sm md:text-base">
            הרשמה חינם
          </Button>
        </div>
      </nav>

      {/* Hero Section */}
      <header className="bg-slate-50 border-b border-slate-100 py-12 md:py-16 px-4">
        <div className="max-w-4xl mx-auto text-center space-y-4 md:space-y-6">
          <div className="inline-flex items-center justify-center p-2 bg-primary/10 rounded-full mb-2 md:mb-4">
            <HeartPulse className="w-5 h-5 md:w-6 md:h-6 text-primary ml-2" />
            <span className="text-primary font-medium px-2 text-xs md:text-sm">StepUp - פלטפורמה חכמה לצוות פרא-רפואי וחינוכי</span>
          </div>
          <h1 className="text-3xl sm:text-4xl md:text-6xl font-extrabold text-slate-900 leading-tight px-4">
            ניהול טיפולים <br />
            <span className="text-primary">חכם, פשוט ומהיר</span>
          </h1>
          <p className="text-base md:text-xl text-slate-600 max-w-2xl mx-auto px-4">
            הכלי המושלם למרפאות בעיסוק, פיזיותרפיסטים וצוותים חינוכיים לניהול המעקב הטיפולי והחינוכי, הפקת תל"א חכמה ודיווחים להורים.
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-3 md:gap-4 pt-2 md:pt-4 px-4">
            <Button size="lg" className="text-base md:text-lg px-6 md:px-8 h-12 md:h-14 rounded-2xl shadow-lg shadow-primary/20 w-full sm:w-auto" onClick={() => navigate('/auth')}>
              התחל עכשיו בחינם
            </Button>
            <Button size="lg" variant="outline" className="text-base md:text-lg px-6 md:px-8 h-12 md:h-14 rounded-2xl w-full sm:w-auto" onClick={scrollToPricing}>
              צפה בחבילות
            </Button>
          </div>
        </div>
      </header>

      {/* Pricing Section */}
      <section id="pricing" className="py-12 md:py-20 px-4 bg-white">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-8 md:mb-16 space-y-3 md:space-y-4">
            <h2 className="text-2xl md:text-3xl lg:text-4xl font-bold text-slate-900 px-4">בחר את החבילה המתאימה לך</h2>
            <p className="text-sm md:text-base text-slate-500 px-4">כל החבילות כוללות את העוזר החכם והפקת הדוחות</p>
            <div className="inline-block bg-primary/5 text-primary text-xs font-bold px-3 md:px-4 py-1.5 md:py-2 rounded-full border border-primary/10">
              🎁 חודשיים מתנה בתשלום שנתי!
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
            {/* Free Tier */}
            <div className="p-6 md:p-8 rounded-3xl border border-slate-100 bg-slate-50 flex flex-col">
              <h3 className="text-lg md:text-xl font-bold mb-2">חינם</h3>
              <div className="text-2xl md:text-3xl font-black mb-4 md:mb-6">₪0 <span className="text-xs md:text-sm font-normal text-slate-400">/חודש</span></div>
              <ul className="space-y-3 md:space-y-4 mb-6 md:mb-8 flex-1">
                <li className="flex items-center gap-2 text-xs md:text-sm"><Check className="w-4 h-4 text-green-500 shrink-0" /> מטופל 1 פעיל</li>
                <li className="flex items-center gap-2 text-xs md:text-sm"><Check className="w-4 h-4 text-green-500 shrink-0" /> תיעוד מפגשים</li>
                <li className="flex items-center gap-2 text-xs md:text-sm"><Check className="w-4 h-4 text-green-500 shrink-0" /> הפקת תל"א ודוחות</li>
              </ul>
              <Button variant="outline" className="w-full rounded-xl h-11 md:h-12 text-sm md:text-base" onClick={() => navigate('/auth')}>התחל עכשיו</Button>
            </div>

            {/* Small Tier */}
            <div className="p-6 md:p-8 rounded-3xl border border-slate-100 bg-white shadow-sm flex flex-col">
              <h3 className="text-lg md:text-xl font-bold mb-2">Small</h3>
              <div className="text-2xl md:text-3xl font-black mb-4 md:mb-6">₪59 <span className="text-xs md:text-sm font-normal text-slate-400">/חודש</span></div>
              <ul className="space-y-3 md:space-y-4 mb-6 md:mb-8 flex-1">
                <li className="flex items-center gap-2 text-xs md:text-sm"><Check className="w-4 h-4 text-green-500 shrink-0" /> עד 10 מטופלים</li>
                <li className="flex items-center gap-2 text-xs md:text-sm"><Check className="w-4 h-4 text-green-500 shrink-0" /> יכולות ניתוח חכמות</li>
                <li className="flex items-center gap-2 text-xs md:text-sm"><Check className="w-4 h-4 text-green-500 shrink-0" /> יומן פגישות מלא</li>
              </ul>
              <Button className="w-full rounded-xl h-11 md:h-12 text-sm md:text-base" onClick={() => navigate('/auth')}>בחר חבילה</Button>
            </div>

            {/* Pro Tier */}
            <div className="p-6 md:p-8 rounded-3xl border-2 border-primary bg-white shadow-xl relative flex flex-col sm:scale-105 z-10">
              <div className="absolute -top-3 md:-top-4 left-1/2 -translate-x-1/2 bg-primary text-white text-[9px] md:text-[10px] font-bold px-2 md:px-3 py-1 rounded-full uppercase tracking-wider">הכי פופולרי</div>
              <h3 className="text-lg md:text-xl font-bold mb-2">Pro</h3>
              <div className="text-2xl md:text-3xl font-black mb-4 md:mb-6">₪99 <span className="text-xs md:text-sm font-normal text-slate-400">/חודש</span></div>
              <ul className="space-y-3 md:space-y-4 mb-6 md:mb-8 flex-1">
                <li className="flex items-center gap-2 text-xs md:text-sm font-bold"><Check className="w-4 h-4 text-green-500 shrink-0" /> עד 20 מטופלים</li>
                <li className="flex items-center gap-2 text-xs md:text-sm"><Check className="w-4 h-4 text-green-500 shrink-0" /> יכולות ניתוח חכמות</li>
                <li className="flex items-center gap-2 text-xs md:text-sm"><Check className="w-4 h-4 text-green-500 shrink-0" /> תמיכה בעבודת צוות</li>
              </ul>
              <Button className="w-full rounded-xl shadow-lg shadow-primary/20 h-11 md:h-12 text-sm md:text-base" onClick={() => navigate('/auth')}>בחר חבילה</Button>
            </div>

            {/* Clinic Tier */}
            <div className="p-6 md:p-8 rounded-3xl border border-slate-100 bg-slate-900 text-white flex flex-col">
              <h3 className="text-lg md:text-xl font-bold mb-2">קליניקה</h3>
              <div className="text-xl md:text-2xl font-bold mb-4 md:mb-6">צור קשר</div>
              <ul className="space-y-3 md:space-y-4 mb-6 md:mb-8 flex-1">
                <li className="flex items-center gap-2 text-xs md:text-sm text-slate-300"><Check className="w-4 h-4 text-primary shrink-0" /> ללא הגבלת מטופלים</li>
                <li className="flex items-center gap-2 text-xs md:text-sm text-slate-300"><Check className="w-4 h-4 text-primary shrink-0" /> ניהול צוות מטפלים</li>
                <li className="flex items-center gap-2 text-xs md:text-sm text-slate-300"><Check className="w-4 h-4 text-primary shrink-0" /> התאמות אישיות</li>
              </ul>
              <Button variant="secondary" className="w-full rounded-xl h-11 md:h-12 text-sm md:text-base" onClick={() => window.location.href = 'mailto:support@stepupapp.co'}>דבר איתנו</Button>
            </div>
          </div>
        </div>
      </section>

      <footer className="py-8 md:py-10 border-t border-slate-100 text-center text-slate-400 text-xs md:text-sm px-4">
        © {new Date().getFullYear()} StepUp - כל הזכויות שמורות
      </footer>
    </div>
  );
};

export default Index;