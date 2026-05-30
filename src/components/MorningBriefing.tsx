"use client";

import React, { useState, useEffect } from 'react';
import { Card, CardContent } from "@/components/ui/card";
import { Sparkles, Loader2, Coffee, AlertCircle, ChevronLeft } from 'lucide-react';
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

  useEffect(() => {
    const fetchBriefing = async () => {
      try {
        const { data, error } = await supabase.functions.invoke('generate-ai-content', {
          body: { 
            type: 'briefing', 
            clinicalData: { therapistName: therapistName?.split(' ')[0] } 
          }
        });
        if (!error) setBriefing(data);
      } catch (err) {
        console.error("Briefing error", err);
      } finally {
        setLoading(false);
      }
    };
    fetchBriefing();
  }, [therapistName]);

  if (loading) {
    return (
      <Card className="border-none shadow-sm bg-gradient-to-r from-primary/5 to-transparent">
        <CardContent className="p-6 flex items-center gap-4">
          <Loader2 className="w-5 h-5 animate-spin text-primary" />
          <p className="text-sm text-slate-500">מכין לך את תקציר הבוקר...</p>
        </CardContent>
      </Card>
    );
  }

  if (!briefing) return null;

  return (
    <Card className="border-none shadow-md bg-gradient-to-r from-primary/10 via-primary/5 to-transparent overflow-hidden relative group cursor-pointer">
      <div className="absolute top-0 right-0 p-2 opacity-10 group-hover:opacity-20 transition-opacity">
        <Coffee className="w-20 h-20 text-primary" />
      </div>
      <CardContent className="p-6 relative z-10">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-primary font-bold">
              <Sparkles className="w-4 h-4" />
              <span>{briefing.greeting}</span>
            </div>
            <p className="text-slate-600 text-sm leading-relaxed max-w-2xl">
              {briefing.insight}
            </p>
          </div>
          <div className="bg-white/50 p-2 rounded-full self-center">
            <ChevronLeft className="w-5 h-5 text-primary" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default MorningBriefing;