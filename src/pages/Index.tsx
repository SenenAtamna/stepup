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
      <nav className="border-b border-slate-100 py-4 px-6 flex items-center justify-between sticky top-0 bg-white/80 backdrop-blur-md z-50">
        <div className="flex items-center gap-2 text-primary font-bold text-xl cursor-pointer" onClick={() => navigate('/')}>
          <div className="bg-primary p-1.5 rounded-lg">
            <HeartPulse className="w-5 h-5 text-white" />
          </div>
          <span>StepUp</span>
        </div>
        
        <div className="flex items-center gap-3">
          <Button variant="ghost" onClick={() => navigate('/auth')} className="text-slate-600">
            כניסה
          </Button>
          <Button onClick={() => navigate('/auth')} className="rounded-full px-6">
            הרשמה חינם
          </Button>
        </div>
      </nav>

      {/* Hero Section */}
      <header className="bg-slate-50 border-b border-slate-100 py-16 px-4">
        <div className="max-w-4xl mx-auto text-center space-y-6">
          <div className="inline-flex items-center justify-center p-2 bg-primary/10 rounded-full mb-4">
            <HeartPulse className="w-6 h-6 text-primary ml-2" />
            <span className="text-primary font-medium px-2">StepUp - פלטפורמה חכמה לצוות פרא-רפואי</span>
          </div>
          <h1 className="text-4xl md:text-6xl font-extrabold text-slate-900 leading-tight">
            ניהול טיפולים <br />
            <span className="text-primary">חכם, פשוט ומהיר</span>
          </h1>
          <p className="text-xl text-slate-600 max-w-2xl mx-auto">
            הכלי המושלם למרפאות בעיסוק ופיזיותרפיסטים לניהול המעקב הטיפולי, הפקת תל"א חכמה ודיווחים להורים.
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-4 pt-4">
            <Button size="lg" className="text-lg px-8 h-14 rounded-2xl shadow-lg shadow-primary/20" onClick={() => navigate('/auth')}>
              התחל עכשיו בחינם
            </Button>
            <Button size="lg" variant="outline" className="text-lg px-8 h-14 rounded-2xl" onClick={scrollToPricing}>
              צפה בחבילות
            </Button>
          </div>
        </div>
      </header>

      {/* Pricing Section */}
      <section id="pricing" className="py-20 px-4 bg-white">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-16 space-y-4">
            <h2 className="text-3xl md:text-4xl font-bold text-slate-900">בחר את החבילה המתאימה לך</h2>
            <p className="text-slate-500">כל החבילות כוללות את העוזר החכם והפקת הדוחות</p>
            <div className="inline-block bg-primary/5 text-primary text-xs font-bold px-4 py-2 rounded-full border border-primary/10">
              🎁 חודשיים מתנה בתשלום שנתי!
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            {/* Free Tier */}
            <div className="p-8 rounded-3xl border border-slate-100 bg-slate-50 flex flex-col">
              <h3 className="text-xl font-bold mb-2">חינם</h3>
              <div className="text-3xl font-black mb-6">₪0 <span className="text-sm font-normal text-slate-400">/חודש</span></div>
              <ul className="space-y-4 mb-8 flex-1">
                <li className="flex items-center gap-2 text-sm"><Check className="w-4 h-4 text-green-500" /> מטופל 1 פעיל</li>
                <li className="flex items-center gap-2 text-sm"><Check className="w-4 h-4 text-green-500" /> תיעוד מפגשים</li>
                <li className="flex items-center gap-2 text-sm"><Check className="w-4 h-4 text-green-500" /> הפקת תל"א ודוחות</li>
              </ul>
              <Button variant="outline" className="w-full rounded-xl" onClick={() => navigate('/auth')}>התחל עכשיו</Button>
            </div>

            {/* Small Tier */}
            <div className="p-8 rounded-3xl border border-slate-100 bg-white shadow-sm flex flex-col">
              <h3 className="text-xl font-bold mb-2">Small</h3>
              <div className="text-3xl font-black mb-6">₪59 <span className="text-sm font-normal text-slate-400">/חודש</span></div>
              <ul className="space-y-4 mb-8 flex-1">
                <li className="flex items-center gap-2 text-sm"><Check className="w-4 h-4 text-green-500" /> עד 20 מטופלים</li>
                <li className="flex items-center gap-2 text-sm"><Check className="w-4 h-4 text-green-500" /> יכולות ניתוח חכמות</li>
                <li className="flex items-center gap-2 text-sm"><Check className="w-4 h-4 text-green-500" /> יומן פגישות מלא</li>
              </ul>
              <Button className="w-full rounded-xl" onClick={() => navigate('/auth')}>בחר חבילה</Button>
            </div>

            {/* Pro Tier */}
            <div className="p-8 rounded-3xl border-2 border-primary bg-white shadow-xl relative flex flex-col scale-105 z-10">
              <div className="absolute -top-4 left-1/2 -translate-x-1/2 bg-primary text-white text-[10px] font-bold px-3 py-1 rounded-full uppercase tracking-wider">הכי פופולרי</div>
              <h3 className="text-xl font-bold mb-2">Pro</h3>
              <div className="text-3xl font-black mb-6">₪99 <span className="text-sm font-normal text-slate-400">/חודש</span></div>
              <ul className="space-y-4 mb-8 flex-1">
                <li className="flex items-center gap-2 text-sm font-bold"><Check className="w-4 h-4 text-green-500" /> עד 50 מטופלים</li>
                <li className="flex items-center gap-2 text-sm"><Check className="w-4 h-4 text-green-500" /> יכולות ניתוח חכמות</li>
                <li className="flex items-center gap-2 text-sm"><Check className="w-4 h-4 text-green-500" /> תמיכה בעבודת צוות</li>
              </ul>
              <Button className="w-full rounded-xl shadow-lg shadow-primary/20" onClick={() => navigate('/auth')}>בחר חבילה</Button>
            </div>

            {/* Clinic Tier */}
            <div className="p-8 rounded-3xl border border-slate-100 bg-slate-900 text-white flex flex-col">
              <h3 className="text-xl font-bold mb-2">קליניקה</h3>
              <div className="text-2xl font-bold mb-6">צור קשר</div>
              <ul className="space-y-4 mb-8 flex-1">
                <li className="flex items-center gap-2 text-sm text-slate-300"><Check className="w-4 h-4 text-primary" /> ללא הגבלת מטופלים</li>
                <li className="flex items-center gap-2 text-sm text-slate-300"><Check className="w-4 h-4 text-primary" /> ניהול צוות מטפלים</li>
                <li className="flex items-center gap-2 text-sm text-slate-300"><Check className="w-4 h-4 text-primary" /> התאמות אישיות</li>
              </ul>
              <Button variant="secondary" className="w-full rounded-xl" onClick={() => window.location.href = 'mailto:support@stepup.com'}>דבר איתנו</Button>
            </div>
          </div>
        </div>
      </section>

      <footer className="py-10 border-t border-slate-100 text-center text-slate-400 text-sm">
        © {new Date().getFullYear()} StepUp - כל הזכויות שמורות
      </footer>
    </div>
  );
};

export default Index;