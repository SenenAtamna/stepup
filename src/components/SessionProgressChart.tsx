"use client";

import React from 'react';
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  Legend
} from 'recharts';
import { formatAppDate } from '@/lib/utils';

interface SessionProgressChartProps {
  sessions: any[];
}

const metricWeights: Record<string, number> = {
  'מצוין': 4, 'גבוה': 4, 'חיונית': 4, 'משמעותית': 4,
  'טוב': 3, 'בינוני': 3, 'רגועה': 3, 'מתונה': 3,
  'חלקי': 2, 'נמוך': 2, 'חסרת שקט': 2, 'מינימלית': 2,
  'מוסח': 1, 'עייפות': 1, 'ללא שינוי': 1
};

const SessionProgressChart = ({ sessions }: SessionProgressChartProps) => {
  if (!sessions || sessions.length < 2) {
    return (
      <div className="h-[250px] md:h-[300px] flex items-center justify-center bg-slate-50 rounded-3xl border-2 border-dashed border-slate-200 text-slate-400 text-xs md:text-sm">
        יש לתעד לפחות שני מפגשים כדי להציג גרף התקדמות
      </div>
    );
  }

  const data = [...sessions]
    .reverse()
    .map(session => {
      const obs = session.observations || "";
      
      const getValue = (label: string) => {
        const match = obs.match(new RegExp(`\\*\\*${label}:\\*\\*\\s*([^\\n]+)`));
        const val = match ? match[1].trim() : null;
        return val ? metricWeights[val] || 0 : 0;
      };

      return {
        date: formatAppDate(session.date),
        'שיתוף פעולה': getValue('שיתוף פעולה'),
        'מיקוד': getValue('מיקוד וריכוז'),
        'התקדמות': getValue('התקדמות במפגש'),
      };
    });

  return (
    <div className="h-[280px] md:h-[350px] w-full pt-2 md:pt-4">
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
            domain={[0, 4]} 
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
          <Line 
            type="monotone" 
            dataKey="שיתוף פעולה" 
            stroke="#3b82f6" 
            strokeWidth={2.5} 
            dot={{ r: 3, fill: '#3b82f6', strokeWidth: 2, stroke: '#fff' }}
            activeDot={{ r: 5 }}
          />
          <Line 
            type="monotone" 
            dataKey="מיקוד" 
            stroke="#a855f7" 
            strokeWidth={2.5} 
            dot={{ r: 3, fill: '#a855f7', strokeWidth: 2, stroke: '#fff' }}
          />
          <Line 
            type="monotone" 
            dataKey="התקדמות" 
            stroke="#10b981" 
            strokeWidth={2.5} 
            dot={{ r: 3, fill: '#10b981', strokeWidth: 2, stroke: '#fff' }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

export default SessionProgressChart;