"use client";

import React, { useState, useEffect } from 'react';
import { Card, CardContent } from "@/components/ui/card";
import { Sparkles, Loader2, Coffee, ChevronLeft } from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface BriefingData {
  greeting: string;
  insight: string;
}

interface MorningBriefingProps {
  therapistName?: string;
}

const MorningBriefing = ({ therapistName }: MorningBriefingProps) => {
  const [briefing, setBriefing] = useState<BriefingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    const fetchBriefing = async () => {
      try {
        setLoading(true);
        setError(false);
        
        const { data: response, error: invokeError } = await supabase.functions.invoke('generate-smart-content', {
          body: { 
            type: 'briefing', 
            clinicalData: { therapistName: therapistName?.split(' ')[0] } 
          }
        });
        
        if (invokeError) throw invokeError;
        
        // Edge function returns { success: true, data: result, ... }
        const resultData = response?.data || response;
        
        if (resultData && resultData.greeting && resultData.insight) {
          setBriefing(resultData);
        } else {
          // Fallback briefing if AI is unavailable
          setBriefing({
            greeting: `בוקר טוב${therapistName ? ', ' + therapistName.split(' ')[0] : ''}!`,
            insight: "מוכן ליום טיפולים מקצועי ומוצלח. אל תשכח לעדכן תיעודים בסוף כל מפגש."
          });
        }
      } catch (err) {
        console.error("Briefing error:", err);
        setError(true);
        // Fallback briefing on error
        setBriefing({
          greeting: `בוקר טוב${therapistName ? ', ' + therapistName.split(' ')[0] : ''}!`,
          insight: "מוכן ליום טיפולים מקצועי ומוצלח. אל תשכח לעדכן תיעודים בסוף כל מפגש."
        });
      } finally {
        setLoading(false);
      }
    };
    fetchBriefing();
  }, [therapistName]);

  if (loading) {
    return (
      <Card className="border-none shadow-sm bg-gradient-to-r from-primary/5 to-transparent">
        <CardContent className="p-4 md:p-6 flex items-center gap-3 md:gap-4">
          <Loader2 className="w-4 h-4 md:w-5 md:h-5 animate-spin text-primary" />
          <p className="text-xs md:text-sm text-slate-500">מכין לך את תקציר הבוקר...</p>
        </CardContent>
      </Card>
    );
  }

  if (!briefing) return null;

  return (
    <Card className="border-none shadow-md bg-gradient-to-r from-primary/10 via-primary/5 to-transparent overflow-hidden relative group cursor-pointer">
      <div className="absolute top-0 right-0 p-2 opacity-10 group-hover:opacity-20 transition-opacity">
        <Coffee className="w-16 h-16 md:w-20 md:h-20 text-primary" />
      </div>
      <CardContent className="p-4 md:p-6 relative z-10">
        <div className="flex items-start justify-between gap-3 md:gap-4">
          <div className="space-y-1.5 md:space-y-2">
            <div className="flex items-center gap-2 text-primary font-bold text-sm md:text-base">
              <Sparkles className="w-3 h-3 md:w-4 md:h-4" />
              <span>{briefing.greeting}</span>
            </div>
            <p className="text-slate-600 text-xs md:text-sm leading-relaxed max-w-2xl">
              {briefing.insight}
            </p>
          </div>
          <div className="bg-white/50 p-1.5 md:p-2 rounded-full self-center shrink-0">
            <ChevronLeft className="w-4 h-4 md:w-5 md:h-5 text-primary" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default MorningBriefing;