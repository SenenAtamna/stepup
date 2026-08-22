"use client";

import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { HeartPulse, BrainCircuit, FileText, Check, Sparkles, Users, School } from "lucide-react";

const Index = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-white font-sans" dir="rtl">
      <nav className="border-b border-slate-100 py-3 md:py-4 px-4 md:px-6 flex items-center justify-between sticky top-0 bg-white/80 backdrop-blur-md z-50">
        <div className="flex items-center gap-2 text-primary font-bold text-lg md:text-xl cursor-pointer" onClick={() => navigate('/')}>
          <div className="bg-primary p-1.5 rounded-lg">
            <HeartPulse className="w-4 h-4 md:w-5 md:h-5 text-white" />
          </div>
          <span>StepUp</span>
        </div>
        <Button onClick={() => navigate('/auth')} className="rounded-full px-4 md:px-6 text-sm md:text-base">
          כניסה למערכת
        </Button>
      </nav>

      <header className="bg-slate-50 border-b border-slate-100 py-14 md:py-20 px-4">
        <div className="max-w-4xl mx-auto text-center space-y-5 md:space-y-7">
          <div className="inline-flex items-center justify-center p-2 bg-primary/10 rounded-full mb-2 md:mb-4">
            <Sparkles className="w-5 h-5 md:w-6 md:h-6 text-primary ml-2" />
            <span className="text-primary font-medium px-2 text-xs md:text-sm">מערכת חכמה למטפלים ואנשי חינוך</span>
          </div>
          <h1 className="text-3xl sm:text-4xl md:text-6xl font-extrabold text-slate-900 leading-tight px-4">
            ניהול טיפולים <br />
            <span className="text-primary">חכם, פשוט ומהיר</span>
          </h1>
          <p className="text-base md:text-xl text-slate-600 max-w-2xl mx-auto px-4">
            StepUp עוזרת לאנשי מקצוע פרא-רפואיים — במרפאות ובבתי ספר — לנהל מטופלים ותלמידים, לתעד מפגשים, להפיק דוחות ולהשתמש בעוזר מקצועי חכם.
          </p>
          <div className="flex flex-wrap justify-center gap-3 text-sm text-slate-500 px-4">
            <span className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-full px-4 py-1.5">
              <HeartPulse className="w-4 h-4 text-primary" /> מרפאות וקליניקות
            </span>
            <span className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-full px-4 py-1.5">
              <School className="w-4 h-4 text-primary" /> צוותי חינוך ובתי ספר
            </span>
          </div>
          <Button size="lg" className="text-base md:text-lg px-8 h-12 md:h-14 rounded-2xl shadow-lg shadow-primary/20" onClick={() => navigate('/auth')}>
            התחבר והתחל
          </Button>
        </div>
      </header>

      <section className="py-12 md:py-20 px-4 bg-white">
        <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-5 md:gap-6">
          {[
            { icon: Users, title: 'ניהול מטופלים', text: 'תיק אישי לכל מטופל — פרופיל, מטרות, מסמכים ומעקב התקדמות.' },
            { icon: BrainCircuit, title: 'עוזר מקצועי חכם', text: 'ניתוח התקדמות, תובנות קליניות ודוחות חכמים בלחיצת כפתור.' },
            { icon: FileText, title: 'תיעוד ודוחות', text: 'תיק מטופל, תיעוד מפגשים, תל״א ועדכונים להורים במקום אחד.' },
          ].map((item) => (
            <div key={item.title} className="rounded-3xl bg-slate-50 border border-slate-100 p-6 md:p-8">
              <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mb-4">
                <item.icon className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-lg text-slate-900">{item.title}</h3>
              <p className="text-sm text-slate-500 mt-2 leading-relaxed">{item.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="py-12 px-4 bg-primary/5">
        <div className="max-w-3xl mx-auto bg-white rounded-3xl p-6 md:p-8 shadow-sm border border-primary/10">
          <h2 className="text-2xl md:text-3xl font-bold text-slate-900 mb-4">הצטרפות למערכת</h2>
          <div className="space-y-3">
            {['שלחו בקשת הצטרפות עם המקצוע והאימייל שלכם', 'לאחר תשלום ב-BIT או בהעברה בנקאית המנהל יפתח גישה', 'תקבלו מייל עם קישור מאובטח להגדרת סיסמה — בלי סיסמה גלויה'].map((text) => (
              <div key={text} className="flex items-center gap-2 text-sm md:text-base text-slate-700">
                <Check className="w-4 h-4 text-emerald-500" />
                {text}
              </div>
            ))}
          </div>
          <Button className="mt-6" onClick={() => navigate('/join')}>
            שליחת בקשת הצטרפות
          </Button>
        </div>
      </section>

      <footer className="py-8 md:py-10 border-t border-slate-100 text-center text-slate-400 text-xs md:text-sm px-4">
        © 2026 StepUp - כל הזכויות שמורות
      </footer>
    </div>
  );
};

export default Index;