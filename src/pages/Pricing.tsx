"use client";

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Check, ArrowRight, Sparkles, ShieldCheck, Zap, Users, HeartPulse } from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import { Therapist, SubscriptionTier } from '@/lib/models';
import { supabase } from '@/lib/supabase';
import { showSuccess, showError } from '@/utils/toast';

const PricingPage = () => {
  const navigate = useNavigate();
  const [therapist, setTherapist] = useState<Therapist | null>(null);
  const [childCount, setChildCount] = useState(0);
  const [isUpgrading, setIsUpgrading] = useState(false);
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');

  const fetchData = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { navigate('/auth'); return; }

    const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single();
    if (profile) {
      setTherapist(new Therapist({
        id: profile.id, name: profile.full_name, email: user.email, id_number: profile.id_number,
        subscription_status: profile.subscription_status
      }));
    }

    const { count } = await supabase.from('children').select('*', { count: 'exact', head: true });
    setChildCount(count || 0);
  };

  React.useEffect(() => { fetchData(); }, []);

  const handleUpgrade = async (tier: SubscriptionTier) => {
    if (!therapist) return;
    setIsUpgrading(true);
    
    const { error } = await supabase
      .from('profiles')
      .update({ subscription_status: tier })
      .eq('id', therapist.id);

    if (error) {
      showError("שגיאה בשדרוג המנוי");
    } else {
      showSuccess(`המנוי שודרג בהצלחה לחבילת ${tier}!`);
      fetchData();
    }
    setIsUpgrading(false);
  };

  const tiers = [
    {
      id: 'free',
      name: 'חינם',
      price: 0,
      limit: 1,
      features: ['מטופל 1 פעיל', 'תיעוד מפגשים בסיסי', 'הפקת תל"א ודוחות', 'גישה מהנייד'],
      icon: Users,
      color: 'bg-slate-100 text-slate-600'
    },
    {
      id: 'small',
      name: 'Small',
      price: 59,
      limit: 20,
      features: ['עד 20 מטופלים', 'ניתוח תובנות חכם', 'יומן פגישות מלא', 'תמיכה במטפלים שותפים', 'גיבוי ענן מאובטח'],
      icon: Zap,
      color: 'bg-blue-50 text-blue-600',
      popular: false
    },
    {
      id: 'pro',
      name: 'Pro',
      price: 99,
      limit: 50,
      features: ['עד 50 מטופלים', 'כל יכולות הניתוח החכמות', 'עוזר קליני אישי (צ\'אט)', 'הפקת דוחות ללא הגבלה', 'תמיכה טכנית מועדפת'],
      icon: Sparkles,
      color: 'bg-primary/10 text-primary',
      popular: true
    }
  ];

  return (
    <DashboardLayout therapist={therapist} childCount={childCount} trialDaysLeft={null} onProfileUpdate={fetchData}>
      <div className="max-w-5xl mx-auto space-y-12 pb-20">
        <header className="text-center space-y-4">
          <Button variant="ghost" onClick={() => navigate('/dashboard')} className="gap-2 mb-4">
            <ArrowRight className="w-4 h-4" /> חזרה לדאשבורד
          </Button>
          <h1 className="text-3xl md:text-5xl font-black text-slate-900">שדרג את הקליניקה שלך</h1>
          <p className="text-slate-500 text-lg max-w-2xl mx-auto">
            בחר את החבילה שמתאימה לקצב העבודה שלך ותהנה מכל הכלים החכמים של StepUp.
          </p>

          <div className="flex items-center justify-center gap-4 pt-6">
            <span className={`text-sm font-bold ${billingCycle === 'monthly' ? 'text-primary' : 'text-slate-400'}`}>תשלום חודשי</span>
            <button 
              onClick={() => setBillingCycle(billingCycle === 'monthly' ? 'yearly' : 'monthly')}
              className="w-14 h-7 bg-slate-200 rounded-full relative transition-colors p-1"
            >
              <div className={`w-5 h-5 bg-white rounded-full shadow-sm transition-transform ${billingCycle === 'yearly' ? '-translate-x-7' : 'translate-x-0'}`} />
            </button>
            <div className="flex items-center gap-2">
              <span className={`text-sm font-bold ${billingCycle === 'yearly' ? 'text-primary' : 'text-slate-400'}`}>תשלום שנתי</span>
              <span className="bg-green-100 text-green-700 text-[10px] font-black px-2 py-1 rounded-full">חודשיים מתנה! 🎁</span>
            </div>
          </div>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {tiers.map((tier) => {
            const isCurrent = therapist?.subscriptionStatus === tier.id;
            const yearlyPrice = Math.round((tier.price * 10) / 12);
            const displayPrice = billingCycle === 'yearly' ? yearlyPrice : tier.price;

            return (
              <Card 
                key={tier.id} 
                className={`border-none shadow-xl relative overflow-hidden flex flex-col transition-all hover:scale-[1.02] ${
                  tier.popular ? 'ring-2 ring-primary' : ''
                }`}
              >
                {tier.popular && (
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 bg-primary text-white text-[10px] font-bold px-4 py-1 rounded-b-xl uppercase tracking-wider">
                    הכי פופולרי
                  </div>
                )}
                
                <CardHeader className="pt-10 pb-6 text-center space-y-2">
                  <div className={`w-14 h-14 ${tier.color} rounded-2xl flex items-center justify-center mx-auto mb-2`}>
                    <tier.icon className="w-7 h-7" />
                  </div>
                  <CardTitle className="text-2xl font-bold">{tier.name}</CardTitle>
                  <div className="flex items-baseline justify-center gap-1">
                    <span className="text-4xl font-black">₪{displayPrice}</span>
                    <span className="text-slate-400 text-sm">/חודש</span>
                  </div>
                  {billingCycle === 'yearly' && tier.price > 0 && (
                    <p className="text-[10px] text-green-600 font-bold">₪{displayPrice * 12} לשנה (חיסכון של ₪{tier.price * 2})</p>
                  )}
                </CardHeader>

                <CardContent className="flex-1 flex flex-col px-8 pb-8">
                  <ul className="space-y-4 mb-8 flex-1">
                    {tier.features.map((feature, i) => (
                      <li key={i} className="flex items-start gap-3 text-sm text-slate-600">
                        <Check className="w-4 h-4 text-green-500 mt-0.5 shrink-0" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>

                  <Button 
                    className={`w-full h-12 rounded-xl text-lg font-bold ${
                      isCurrent ? 'bg-slate-100 text-slate-400 cursor-default hover:bg-slate-100' : ''
                    }`}
                    disabled={isCurrent || isUpgrading || tier.id === 'free'}
                    onClick={() => handleUpgrade(tier.id as SubscriptionTier)}
                  >
                    {isCurrent ? 'החבילה הנוכחית שלך' : tier.id === 'free' ? 'כלול במנוי' : 'שדרג עכשיו'}
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <section className="bg-white rounded-3xl p-8 md:p-12 shadow-sm border border-slate-100">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-12 items-center">
            <div className="space-y-6">
              <h2 className="text-2xl md:text-3xl font-bold text-slate-900">למה לשדרג ל-StepUp Pro?</h2>
              <div className="space-y-4">
                <div className="flex gap-4">
                  <div className="w-10 h-10 bg-primary/5 rounded-xl flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5 text-primary" />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-800">אבטחה ברמה קלינית</h4>
                    <p className="text-sm text-slate-500">כל הנתונים מוצפנים ומגובים בשרתים מאובטחים העומדים בתקני פרטיות מחמירים.</p>
                  </div>
                </div>
                <div className="flex gap-4">
                  <div className="w-10 h-10 bg-primary/5 rounded-xl flex items-center justify-center shrink-0">
                    <Sparkles className="w-5 h-5 text-primary" />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-800">ניתוח נתונים מתקדם</h4>
                    <p className="text-sm text-slate-500">המערכת מזהה מגמות התקדמות ומציעה תובנות קליניות שיעזרו לך לדייק את הטיפול.</p>
                  </div>
                </div>
                <div className="flex gap-4">
                  <div className="w-10 h-10 bg-primary/5 rounded-xl flex items-center justify-center shrink-0">
                    <HeartPulse className="w-5 h-5 text-primary" />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-800">חיסכון של שעות בשבוע</h4>
                    <p className="text-sm text-slate-500">הפקת תל"א ודוחות בלחיצת כפתור חוסכת לך זמן יקר שתוכל להקדיש למטופלים שלך.</p>
                  </div>
                </div>
              </div>
            </div>
            <div className="bg-slate-50 rounded-2xl p-8 space-y-6">
              <h3 className="text-xl font-bold text-slate-900">צריך פתרון לקליניקה גדולה?</h3>
              <p className="text-slate-600 text-sm leading-relaxed">
                אם אתם צוות של מעל 5 מטפלים, אנחנו מציעים חבילות מותאמות אישית הכוללות ניהול צוות, סנכרון יומנים מתקדם ודוחות ניהוליים.
              </p>
              <Button variant="outline" className="w-full h-12 rounded-xl border-primary text-primary hover:bg-primary/5" onClick={() => window.location.href = 'mailto:support@stepup.com'}>
                דבר איתנו על חבילת קליניקה
              </Button>
            </div>
          </div>
        </section>
      </div>
    </DashboardLayout>
  );
};

export default PricingPage;