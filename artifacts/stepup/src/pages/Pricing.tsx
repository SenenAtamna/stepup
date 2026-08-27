"use client";

import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ArrowRight, Check, HeartPulse, Sparkles, Users } from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import { useTherapist } from '@/hooks/use-therapist';
import { supabase } from '@/lib/supabase';
import { useSystemSettings } from '@/hooks/use-system-settings';
import {
  DEFAULT_MONTHLY_PRICE_PER_THERAPIST,
  DEFAULT_TRIAL_CHILD_LIMIT,
  DEFAULT_TRIAL_DAYS,
  DEFAULT_YEARLY_PRICE_PER_THERAPIST,
  SETTING_KEYS,
} from '@/lib/admin-catalog';

const PricingPage = () => {
  const navigate = useNavigate();
  const { therapist, refetch: refetchTherapist } = useTherapist();
  const { getNumeric } = useSystemSettings();
  const trialDays = getNumeric(SETTING_KEYS.trialDays, DEFAULT_TRIAL_DAYS);
  const trialChildLimit = getNumeric(SETTING_KEYS.trialChildLimit, DEFAULT_TRIAL_CHILD_LIMIT);
  const monthlyPrice = getNumeric(
    SETTING_KEYS.monthlyPricePerTherapist,
    DEFAULT_MONTHLY_PRICE_PER_THERAPIST,
  );
  const yearlyPrice = getNumeric(
    SETTING_KEYS.yearlyPricePerTherapist,
    DEFAULT_YEARLY_PRICE_PER_THERAPIST,
  );

  useEffect(() => {
    const ensureSignedIn = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) navigate('/auth');
    };
    void ensureSignedIn();
  }, [navigate]);

  return (
    <DashboardLayout therapist={therapist} onProfileUpdate={refetchTherapist}>
      <div className="max-w-3xl mx-auto space-y-6 pb-16" dir="rtl">
        <Button variant="ghost" onClick={() => navigate('/dashboard')} className="gap-2 text-sm">
          <ArrowRight className="w-4 h-4" />
          חזרה לדאשבורד
        </Button>

        <Card className="border-none shadow-xl overflow-hidden bg-white">
          <div className="bg-primary text-white p-8 text-center space-y-3">
            <div className="mx-auto w-16 h-16 rounded-3xl bg-white/15 flex items-center justify-center">
              <Sparkles className="w-8 h-8" />
            </div>
            <h1 className="text-3xl md:text-4xl font-black">תקופת ניסיון</h1>
            <p className="text-white/80 text-sm md:text-base max-w-xl mx-auto">
              כל מטפל/ת מקבל/ת {trialDays} ימי ניסיון מלאים, ולאחר מכן ניתן לבחור במסלול חודשי או שנתי.
            </p>
          </div>

          <CardContent className="p-6 md:p-8 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-primary/5 p-5 border border-primary/10">
                <Users className="w-6 h-6 text-primary mb-3" />
                <p className="font-bold text-slate-900">עד {trialChildLimit} מטופלים</p>
                <p className="text-sm text-slate-500 mt-1">כל מטפל יכול לנהל עד {trialChildLimit} מטופלים פעילים בחינם.</p>
              </div>
              <div className="rounded-2xl bg-emerald-50 p-5 border border-emerald-100">
                <HeartPulse className="w-6 h-6 text-emerald-600 mb-3" />
                <p className="font-bold text-slate-900">כל הכלים פתוחים</p>
                <p className="text-sm text-slate-500 mt-1">תיעוד, דוחות, יומן, AI ותיקי מטופלים זמינים בתקופת הניסיון.</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-slate-50 p-5 border border-slate-200">
                <p className="text-sm text-slate-500">מסלול חודשי</p>
                <p className="text-2xl font-black text-slate-900 mt-1">
                  ₪{monthlyPrice}<span className="text-sm font-normal text-slate-500"> / חודש</span>
                </p>
                <p className="text-sm text-slate-500 mt-1">לכל מטפל/ת</p>
              </div>
              <div className="rounded-2xl bg-blue-50 p-5 border border-blue-100">
                <p className="text-sm text-slate-500">מסלול שנתי</p>
                <p className="text-2xl font-black text-slate-900 mt-1">
                  ₪{yearlyPrice}<span className="text-sm font-normal text-slate-500"> / שנה</span>
                </p>
                <p className="text-sm text-slate-500 mt-1">לכל מטפל/ת</p>
              </div>
            </div>

            <div className="rounded-2xl bg-slate-50 p-5 space-y-3">
              {[
                `לאחר ${trialDays} ימי ניסיון יש לבחור במסלול חודשי או שנתי`,
                'אין חיוב אוטומטי — התשלום מתבצע מול מנהל המערכת',
                `מגבלת הניסיון היא ${trialChildLimit} מטופלים פעילים לכל מטפל`,
                'התשלום מתבצע מול מנהל המערכת באמצעות BIT או העברה בנקאית',
              ].map((item) => (
                <div key={item} className="flex items-center gap-2 text-sm text-slate-700">
                  <Check className="w-4 h-4 text-emerald-500" />
                  {item}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default PricingPage;
