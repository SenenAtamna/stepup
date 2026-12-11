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
import {
  getMetricSeriesSummary,
  getMetricValueDetails,
  type MetricValueDetails,
} from '@/utils/metrics';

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
  onEditSession?: (sessionId: string) => void;
}

const metricKeys = ['שיתוף פעולה', 'מיקוד', 'התקדמות'] as const;
type MetricKey = (typeof metricKeys)[number];
type MetricSourceLabel = 'שיתוף פעולה' | 'מיקוד וריכוז' | 'התקדמות במפגש';
type SessionProgressPoint = Record<MetricKey, number | null> & {
  date: string;
  sessionId: string | null;
  isLocked: boolean;
  metricDetails: Record<MetricKey, MetricValueDetails>;
};
type UnknownMetricEntry = {
  date: string;
  sessionId: string | null;
  isLocked: boolean;
  value: string;
};
type InsufficientMetricSummary = {
  key: MetricKey;
  validCount: number;
  totalCount: number;
  missingDates: string[];
  unknownDates: string[];
  unknownValues: UnknownMetricEntry[];
};

const metricSourceLabels: Record<MetricKey, MetricSourceLabel> = {
  'שיתוף פעולה': 'שיתוף פעולה',
  'מיקוד': 'מיקוד וריכוז',
  'התקדמות': 'התקדמות במפגש',
};

export function buildSessionProgressData(sessions: any[]) {
  return [...(sessions || [])]
    .filter((session) => session?.date && !Number.isNaN(new Date(session.date).getTime()))
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    .map(session => {
      const obs = session.observations || "";
      const metricDetails = Object.fromEntries(
        metricKeys.map((key) => [key, getMetricValueDetails(obs, metricSourceLabels[key])]),
      ) as Record<MetricKey, MetricValueDetails>;
      return {
        date: formatAppDate(session.date),
        sessionId: typeof session.id === "string" ? session.id : null,
        isLocked: Boolean(session.is_locked),
        'שיתוף פעולה': metricDetails['שיתוף פעולה'].value,
        'מיקוד': metricDetails['מיקוד'].value,
        'התקדמות': metricDetails['התקדמות'].value,
        metricDetails,
      };
    });
}

export function getRenderableProgressMetrics(data: readonly SessionProgressPoint[]): MetricKey[] {
  return metricKeys.filter((key) => data.filter((point) => point[key] !== null).length >= 2);
}

export function getInsufficientProgressMetrics(
  data: readonly SessionProgressPoint[],
): InsufficientMetricSummary[] {
  return metricKeys.flatMap((key) => {
    const validCount = data.filter((point) => point.metricDetails[key].status === 'valid').length;
    const unknownValues = data
      .filter((point) => point.metricDetails[key].status === "unknown")
      .map((point) => ({
        date: point.date,
        sessionId: point.sessionId,
        isLocked: point.isLocked,
        value: point.metricDetails[key].unknownValue || "",
      }));
    if (validCount >= 2 && unknownValues.length === 0) return [];

    return [{
      key,
      validCount,
      totalCount: data.length,
      missingDates: data
        .filter((point) => point.metricDetails[key].status === 'missing')
        .map((point) => point.date),
      unknownDates: data
        .filter((point) => point.metricDetails[key].status === 'unknown')
        .map((point) => point.date),
      unknownValues,
    }];
  });
}

function MetricAvailabilityNotice({
  summaries,
  onEditSession,
}: {
  summaries: InsufficientMetricSummary[];
  onEditSession?: (sessionId: string) => void;
}) {
  if (summaries.length === 0) return null;

  return (
    <section
      className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 md:text-sm"
      data-testid="session-progress-chart-unavailable-metrics"
      aria-label="פרטי מדדים וערכים לא מזוהים"
    >
      <p className="font-medium">
        ערכים לא מזוהים אינם מוצגים כציונים. אפשר לבדוק אותם ברישום המקורי ולתקן ערך שגוי.
      </p>
      <ul className="mt-2 space-y-2">
        {summaries.map((summary) => (
          <li key={summary.key} data-testid={`unavailable-metric-${summary.key}`}>
            <p className="font-semibold text-slate-700">
              {summary.key}: {summary.validCount} מתוך {summary.totalCount} מפגשים עם ערך תקין.
              {summary.validCount < 2 ? " המדד עדיין לא מוצג בגרף." : ""}
            </p>
            {summary.missingDates.length > 0 && (
              <p className="mt-0.5">
                לא תועד ערך ב-{summary.missingDates.length} מפגשים: {summary.missingDates.join(', ')}.
              </p>
            )}
            {summary.unknownValues.map((entry, index) => (
              <div
                key={`${entry.sessionId || entry.date}-${index}`}
                className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1"
                data-testid={`unknown-metric-value-${summary.key}-${index}`}
              >
                <span>
                  {entry.date}: הערך השמור „{entry.value}” אינו מזוהה.
                </span>
                {entry.sessionId && !entry.isLocked && onEditSession && (
                  <button
                    type="button"
                    onClick={() => onEditSession(entry.sessionId!)}
                    aria-label={`פתיחת רישום ${summary.key} מתאריך ${entry.date}`}
                    className="min-h-8 rounded-lg px-2 font-semibold text-blue-700 underline underline-offset-2 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    data-testid={`button-edit-unknown-metric-${summary.key}-${index}`}
                  >
                    פתיחת הרישום לתיקון
                  </button>
                )}
                {entry.isLocked && (
                  <span className="text-slate-500">המפגש נעול ולא ניתן לעריכה.</span>
                )}
              </div>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}

const SessionProgressChart = ({
  sessions,
  isLoading = false,
  error,
  onEditSession,
}: SessionProgressChartProps) => {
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
  if (data.length === 0) {
    return (
      <div className="min-h-28 flex items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-5 py-6 text-center text-xs text-slate-500 md:text-sm">
        אין מפגשים עם תאריך תקין להצגה בגרף.
      </div>
    );
  }

  const visibleMetrics = getRenderableProgressMetrics(data);
  const insufficientMetrics = getInsufficientProgressMetrics(data);
  if (visibleMetrics.length === 0) {
    return (
      <div className="space-y-3" data-testid="session-progress-chart-empty">
        <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-5 py-6 text-center text-xs text-slate-500 md:text-sm">
          עדיין אין מספיק נקודות תקינות להצגת מדד בגרף.
        </p>
        <MetricAvailabilityNotice summaries={insufficientMetrics} onEditSession={onEditSession} />
      </div>
    );
  }

  return (
    <div className="w-full pt-2 md:pt-4" data-testid="session-progress-chart">
      <ul
        className="mb-2 flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500"
        data-testid="session-progress-chart-data-range"
        aria-label="ספירת נקודות וטווח תאריכים לכל מדד"
      >
        {visibleMetrics.map((key) => {
          const summary = getMetricSeriesSummary(data, key);
          const dateRange = summary.startDate && summary.endDate
            ? `${summary.startDate}–${summary.endDate}`
            : "לא זמין";

          return (
            <li
              key={key}
              className="min-w-0 max-w-full leading-5 [overflow-wrap:anywhere]"
              data-testid={`session-progress-chart-metric-summary-${key}`}
            >
              {key}: {summary.validCount} נקודות תקינות · טווח תאריכים: {dateRange}
            </li>
          );
        })}
      </ul>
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
      <MetricAvailabilityNotice summaries={insufficientMetrics} onEditSession={onEditSession} />
    </div>
  );
};

export default SessionProgressChart;
