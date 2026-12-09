"use client";

import React from 'react';
import { 
  LineChart, 
  Line as RechartsLine,
  XAxis as RechartsXAxis,
  YAxis as RechartsYAxis,
  CartesianGrid, 
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  Legend as RechartsLegend,
} from 'recharts';
import { formatAppDate } from '@/lib/utils';
import { getMetricValue } from '@/utils/metrics';

// Recharts 2's class component declarations use a React 18 type identity.
// Keep the runtime components and props unchanged while making them usable
// from this React 19 application.
const Line = RechartsLine as unknown as React.ComponentType<any>;
const XAxis = RechartsXAxis as unknown as React.ComponentType<any>;
const YAxis = RechartsYAxis as unknown as React.ComponentType<any>;
const Tooltip = RechartsTooltip as unknown as React.ComponentType<any>;
const Legend = RechartsLegend as unknown as React.ComponentType<any>;

interface SessionProgressChartProps {
  sessions: any[];
  isLoading?: boolean;
  error?: unknown;
}

const metricKeys = ['שיתוף פעולה', 'מיקוד', 'התקדמות'] as const;
type MetricKey = (typeof metricKeys)[number];
type SessionProgressPoint = Record<MetricKey, number | null> & { date: string };

export function buildSessionProgressData(sessions: any[]) {
  return [...(sessions || [])]
    .filter((session) => session?.date && !Number.isNaN(new Date(session.date).getTime()))
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    .map(session => {
      const obs = session.observations || "";
      return {
        date: formatAppDate(session.date),
        'שיתוף פעולה': getMetricValue(obs, 'שיתוף פעולה'),
        'מיקוד': getMetricValue(obs, 'מיקוד וריכוז'),
        'התקדמות': getMetricValue(obs, 'התקדמות במפגש'),
      };
    });
}

export function getRenderableProgressMetrics(data: readonly SessionProgressPoint[]): MetricKey[] {
  return metricKeys.filter((key) => data.filter((point) => point[key] !== null).length >= 2);
}

const SessionProgressChart = ({ sessions, isLoading = false, error }: SessionProgressChartProps) => {
  if (isLoading) {
    return (
      <div role="status" className="h-[250px] md:h-[300px] flex items-center justify-center bg-slate-50 rounded-3xl text-slate-400 text-xs md:text-sm">
        טוען נתוני התקדמות...
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="h-[250px] md:h-[300px] flex items-center justify-center bg-red-50 rounded-3xl border border-red-100 text-red-700 text-xs md:text-sm text-center px-6">
        לא ניתן לטעון את נתוני ההתקדמות. נסה שוב מאוחר יותר.
      </div>
    );
  }

  const data = buildSessionProgressData(sessions) as SessionProgressPoint[];
  const visibleMetrics = getRenderableProgressMetrics(data);
  if (visibleMetrics.length === 0) {
    return (
      <div className="min-h-28 flex items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-5 py-6 text-center text-xs text-slate-500 md:text-sm" data-testid="session-progress-chart-empty">
        יש לתעד לפחות שני ערכים באותו מדד כדי להציג מגמה.
      </div>
    );
  }

  const observationCount = visibleMetrics.reduce(
    (count, key) => count + data.filter((point) => point[key] !== null).length,
    0,
  );
  const dateRange = data.length > 1
    ? `${data[0].date}–${data[data.length - 1].date}`
    : data[0]?.date || "לא זמין";

  return (
    <div className="w-full pt-2 md:pt-4" data-testid="session-progress-chart">
      <div className="mb-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-[11px] text-slate-500" data-testid="session-progress-chart-data-range">
        <span>התצפיות המוצגות: {observationCount}</span>
        <span>טווח תאריכים: {dateRange}</span>
      </div>
      <div className="h-[250px] md:h-[320px]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 5, right: 5, left: -20, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
          <XAxis 
            dataKey="date" 
            axisLine={false} 
            tickLine={false} 
            tick={{ fontSize: 9, fill: '#94a3b8' }}
            dy={10}
          />
          <YAxis 
            domain={[1, 4]}
            ticks={[1, 2, 3, 4]} 
            axisLine={false} 
            tickLine={false}
            tick={{ fontSize: 9, fill: '#94a3b8' }}
          />
          <Tooltip 
            contentStyle={{ 
              borderRadius: '16px', 
              border: 'none', 
              boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)',
              direction: 'rtl',
              textAlign: 'right',
              fontSize: '12px'
            }} 
          />
          <Legend verticalAlign="top" height={36} iconType="circle" wrapperStyle={{ fontSize: '12px' }} />
          {visibleMetrics.includes("שיתוף פעולה") && (
            <Line type="monotone" dataKey="שיתוף פעולה" stroke="#3b82f6" strokeWidth={2.5} dot={{ r: 3, fill: '#3b82f6', strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 5 }} />
          )}
          {visibleMetrics.includes("מיקוד") && (
            <Line type="monotone" dataKey="מיקוד" stroke="#a855f7" strokeWidth={2.5} dot={{ r: 3, fill: '#a855f7', strokeWidth: 2, stroke: '#fff' }} />
          )}
          {visibleMetrics.includes("התקדמות") && (
            <Line type="monotone" dataKey="התקדמות" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3, fill: '#10b981', strokeWidth: 2, stroke: '#fff' }} />
          )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default SessionProgressChart;