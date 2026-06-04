"use client";

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Sparkles, TrendingUp, TrendingDown, AlertCircle, CheckCircle2, Info } from 'lucide-react';

interface ClinicalInsightsProps {
  sessions: any[];
}

const ClinicalInsights = ({ sessions }: ClinicalInsightsProps) => {
  if (!sessions || sessions.length < 4) return null;

  // Simple trend analysis logic
  const getMetricValue = (obs: string, label: string) => {
    const weights: Record<string, number> = {
      'מצוין': 4, 'גבוה': 4, 'חיונית': 4, 'משמעותית': 4,
      'טוב': 3, 'בינוני': 3, 'רגועה': 3, 'מתונה': 3,
      'חלקי': 2, 'נמוך': 2, 'חסרת שקט': 2, 'מינימלית': 2,
      'מוסח': 1, 'עייפות': 1, 'ללא שינוי': 1
    };
    const match = obs.match(new RegExp(`\\*\\*${label}:\\*\\*\\s*([^\\n]+)`));
    const val = match ? match[1].trim() : null;
    return val ? weights[val] || 0 : 0;
  };

  const analyzeTrend = (label: string) => {
    const values = sessions.slice(0, 6).map(s => getMetricValue(s.observations || "", label));
    const recentAvg = (values[0] + values[1]) / 2;
    const previousAvg = (values[2] + values[3]) / 2;
    
    if (recentAvg > previousAvg + 0.5) return { type: 'improvement', text: `שיפור משמעותי ב${label}` };
    if (recentAvg < previousAvg - 0.5) return { type: 'regression', text: `נסיגה ב${label} - כדאי לבדוק גורמים משפיעים` };
    return null;
  };

  const insights = [
    analyzeTrend('שיתוף פעולה'),
    analyzeTrend('מיקוד וריכוז'),
    analyzeTrend('התקדמות במפגש')
  ].filter(Boolean);

  if (insights.length === 0) return null;

  return (
    <Card className="border-none shadow-sm bg-gradient-to-br from-slate-50 to-white overflow-hidden">
      <CardHeader className="pb-2 p-4 md:p-6">
        <CardTitle className="text-xs md:text-sm font-bold flex items-center gap-2 text-slate-700">
          <Sparkles className="w-3 h-3 md:w-4 md:h-4 text-primary" />
          תובנות קליניות חכמות
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 md:space-y-3 p-4 md:p-6 pt-0">
        {insights.map((insight: any, idx) => (
          <div 
            key={idx} 
            className={`p-2.5 md:p-3 rounded-xl border flex items-center gap-2 md:gap-3 ${
              insight.type === 'improvement' 
              ? 'bg-green-50 border-green-100 text-green-700' 
              : 'bg-amber-50 border-amber-100 text-amber-700'
            }`}
          >
            {insight.type === 'improvement' ? <TrendingUp className="w-3 h-3 md:w-4 md:h-4" /> : <AlertCircle className="w-3 h-3 md:w-4 md:h-4" />}
            <p className="text-[10px] md:text-xs font-bold leading-tight">{insight.text}</p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
};

export default ClinicalInsights;