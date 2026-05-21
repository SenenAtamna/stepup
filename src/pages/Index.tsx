"use client";

import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { HeartPulse, ClipboardCheck, BrainCircuit, FileText, LogIn } from "lucide-react";

const Index = () => {
  const navigate = useNavigate();

  const scrollToFeatures = () => {
    const element = document.getElementById('features');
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
            <span className="text-primary font-medium px-2">StepUp - פתרון חכם לצוות פרא-רפואי</span>
          </div>
          <h1 className="text-4xl md:text-6xl font-extrabold text-slate-900 leading-tight">
            ניתוח ומעקב התקדמות <br />
            <span className="text-primary">בצורה חכמה ופשוטה</span>
          </h1>
          <p className="text-xl text-slate-600 max-w-2xl mx-auto">
            הכלי המושלם למרפאות בעיסוק ופיזיותרפיסטים לניהול טיפולים בילדים (גילאי 4-10), הפקת דוחות AI ובניית תוכניות לימוד אישיות.
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-4 pt-4">
            <Button size="lg" className="text-lg px-8 h-14 rounded-2xl shadow-lg shadow-primary/20" onClick={() => navigate('/auth')}>
              התחל עכשיו - 70 ש״ח לחודש
            </Button>
            <Button size="lg" variant="outline" className="text-lg px-8 h-14 rounded-2xl" onClick={scrollToFeatures}>
              למד עוד
            </Button>
          </div>
        </div>
      </header>

      {/* Features Section */}
      <section id="features" className="py-20 px-4 max-w-6xl mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="p-8 rounded-3xl bg-slate-50 space-y-4 border border-slate-100 hover:shadow-md transition-shadow">
            <div className="bg-blue-100 w-12 h-12 rounded-2xl flex items-center justify-center">
              <ClipboardCheck className="text-blue-600 w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold">איסוף נתונים קל</h3>
            <p className="text-slate-600">טפסים מותאמים אישית לכל מפגש, אבחונים מקצועיים ומעקב רציף.</p>
          </div>
          
          <div className="p-8 rounded-3xl bg-slate-50 space-y-4 border border-slate-100 hover:shadow-md transition-shadow">
            <div className="bg-purple-100 w-12 h-12 rounded-2xl flex items-center justify-center">
              <BrainCircuit className="text-purple-600 w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold">ניתוח AI מתקדם</h3>
            <p className="text-slate-600">סוכן AI שמנתח את התקדמות הילד ומפיק תוכנית לימודים אישית (תל״א).</p>
          </div>

          <div className="p-8 rounded-3xl bg-slate-50 space-y-4 border border-slate-100 hover:shadow-md transition-shadow">
            <div className="bg-green-100 w-12 h-12 rounded-2xl flex items-center justify-center">
              <FileText className="text-green-600 w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold">דוחות ו-PDF</h3>
            <p className="text-slate-600">הפקה אוטומטית של סיכומים ודיווחים מוכנים להדפסה או שליחה להורים.</p>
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