"use client";

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Sparkles, TrendingUp, AlertCircle } from 'lucide-react';
import { getMetricValue } from '@/utils/metrics';

type SessionMetricInput = {
  date?: string;
  session_date?: string;
  created_at?: string;
  observations?: string;
};

type TrendInsight = {
  type: "improvement" | "regression";
  text: string;
  sampleCount: number;
  dateRange: string;
};

const MAX_TREND_GAP_MS = 90 * 24 * 60 * 60 * 1000;

interface ClinicalInsightsProps {
  sessions: SessionMetricInput[];
}

export function analyzeClinicalTrend(
  sessions: readonly SessionMetricInput[],
  label: string,
): TrendInsight | null {
  const values = sessions
    .map((session) => {
      const dateValue = session.date || session.session_date || session.created_at || "";
      const timestamp = new Date(dateValue).getTime();
      const value = getMetricValue(session.observations || "", label);
      return Number.isNaN(timestamp) || value === null ? null : { timestamp, value };
    })
    .filter((value): value is { timestamp: number; value: number } => value !== null)
    .sort((left, right) => left.timestamp - right.timestamp)
    .slice(-6);

  if (values.length < 4) return null;
  if (values.some((item, index) =>
    index > 0 && item.timestamp - values[index - 1].timestamp > MAX_TREND_GAP_MS,
  )) return null;

  const comparisonSize = Math.floor(values.length / 2);
  const priorValues = values.slice(0, comparisonSize);
  const recentValues = values.slice(-comparisonSize);
  const average = (items: readonly { value: number }[]) =>
    items.reduce((sum, item) => sum + item.value, 0) / items.length;
  const recentAvg = average(recentValues);
  const previousAvg = average(priorValues);
  const dateRange = `${new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "short" }).format(values[0].timestamp)}–${new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "short" }).format(values[values.length - 1].timestamp)}`;

  if (recentAvg > previousAvg + 0.5) {
    return { type: "improvement", text: `שיפור במדד ${label}`, sampleCount: values.length, dateRange };
  }
  if (recentAvg < previousAvg - 0.5) {
    return { type: "regression", text: `ירידה במדד ${label} — כדאי לבדוק גורמים משפיעים`, sampleCount: values.length, dateRange };
  }
  return null;
}

const ClinicalInsights = ({ sessions }: ClinicalInsightsProps) => {
  if (!sessions?.length) return null;

  const insights = [
    analyzeClinicalTrend(sessions, 'שיתוף פעולה'),
    analyzeClinicalTrend(sessions, 'מיקוד וריכוז'),
    analyzeClinicalTrend(sessions, 'התקדמות במפגש')
  ].filter((insight): insight is TrendInsight => insight !== null);

  if (insights.length === 0) return null;

  return (
    <Card className="border-none shadow-sm bg-gradient-to-br from-slate-50 to-white overflow-hidden">
      <CardHeader className="pb-2 p-4 md:p-6">
        <CardTitle className="text-xs md:text-sm font-bold flex items-center gap-2 text-slate-700">
          <Sparkles className="w-3 h-3 md:w-4 md:h-4 text-primary" />
          תובנות קליניות מבוססות מדדים
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 md:space-y-3 p-4 md:p-6 pt-0">
        {insights.map((insight) => (
          <div
            key={insight.text}
            className={`p-2.5 md:p-3 rounded-xl border flex items-start gap-2 md:gap-3 ${
              insight.type === 'improvement'
                ? 'bg-green-50 border-green-100 text-green-700'
                : 'bg-amber-50 border-amber-100 text-amber-700'
            }`}
          >
            {insight.type === 'improvement' ? <TrendingUp className="mt-0.5 w-3 h-3 md:w-4 md:h-4" /> : <AlertCircle className="mt-0.5 w-3 h-3 md:w-4 md:h-4" />}
            <div>
              <p className="text-[10px] md:text-xs font-bold leading-tight">{insight.text}</p>
              <p className="mt-1 text-[10px] font-medium opacity-80">
                {insight.sampleCount} מפגשים · {insight.dateRange}
              </p>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
};

export default ClinicalInsights;