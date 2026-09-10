"use client";

import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ArrowRight, Check, HeartPulse, Sparkles, Users } from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import { useTherapist } from '@/hooks/use-therapist';
import { supabase } from '@/lib/supabase';
import {
  DEFAULT_FREE_CHILD_LIMIT,
} from '@/lib/admin-catalog';

const PricingPage = () => {
  const navigate = useNavigate();
  const { therapist, refetch: refetchTherapist } = useTherapist();
  const freeChildLimit = DEFAULT_FREE_CHILD_LIMIT;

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
             <h1 className="text-3xl md:text-4xl font-black">גישה חינמית קבועה</h1>
            <p className="text-white/80 text-sm md:text-base max-w-xl mx-auto">
               כל מטפל/ת יכול/ה להשתמש ב‑StepUp ללא הגבלת זמן ולנהל מטופל פעיל אחד.
            </p>
          </div>

          <CardContent className="p-6 md:p-8 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-primary/5 p-5 border border-primary/10">
                <Users className="w-6 h-6 text-primary mb-3" />
                 <p className="font-bold text-slate-900">מטופל פעיל אחד</p>
                 <p className="text-sm text-slate-500 mt-1">הגישה החינמית אינה מוגבלת בזמן.</p>
              </div>
              <div className="rounded-2xl bg-emerald-50 p-5 border border-emerald-100">
                <HeartPulse className="w-6 h-6 text-emerald-600 mb-3" />
                <p className="font-bold text-slate-900">כל הכלים פתוחים</p>
                 <p className="text-sm text-slate-500 mt-1">תיעוד, דוחות, יומן, AI ותיק מטופל זמינים ללא תשלום.</p>
              </div>
            </div>

            <div className="rounded-2xl bg-slate-50 p-5 space-y-3">
              {[
                 `אפשר לנהל עד ${freeChildLimit} מטופל פעיל`,
                 'אין תאריך תפוגה לחשבון',
                 'אין צורך בכרטיס אשראי או באמצעי תשלום',
                 'הגישה כוללת תיעוד, דוחות, יומן, AI ותיק מטופל',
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
