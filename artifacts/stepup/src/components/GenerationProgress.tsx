"use client";

import React from 'react';
import { Loader2, CheckCircle2, Circle } from 'lucide-react';
import { STAGE_LABELS, STAGE_ORDER, type GenerationStage } from '@/lib/smartContent';

interface GenerationProgressProps {
  stage: GenerationStage;
  /** Extra hint shown under the stages (e.g. "אפשר לסגור — הדוח יישמר"). */
  hint?: string;
}

/**
 * Staged Hebrew progress indicator for long document generations:
 * אוסף נתונים → מנתח את נתוני הילד → שומר
 */
const GenerationProgress = ({ stage, hint }: GenerationProgressProps) => {
  const activeIndex = STAGE_ORDER.indexOf(stage as (typeof STAGE_ORDER)[number]);

  return (
    <div className="bg-primary/5 border border-primary/10 rounded-2xl p-4 space-y-3" dir="rtl">
      <div className="flex items-center justify-center gap-3 md:gap-6 flex-wrap">
        {STAGE_ORDER.map((s, i) => {
          const isDone = activeIndex > i;
          const isActive = activeIndex === i || (activeIndex === -1 && i === 0);
          return (
            <React.Fragment key={s}>
              {i > 0 && <div className={`h-px w-4 md:w-8 ${isDone || isActive ? 'bg-primary/40' : 'bg-slate-200'}`} />}
              <div className="flex items-center gap-1.5">
                {isDone ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                ) : isActive ? (
                  <Loader2 className="w-4 h-4 text-primary animate-spin" />
                ) : (
                  <Circle className="w-4 h-4 text-slate-300" />
                )}
                <span className={`text-xs md:text-sm font-medium ${isDone ? 'text-emerald-600' : isActive ? 'text-primary' : 'text-slate-400'}`}>
                  {STAGE_LABELS[s]}
                </span>
              </div>
            </React.Fragment>
          );
        })}
      </div>
      <p className="text-[10px] md:text-xs text-slate-500 text-center leading-relaxed">
        {stage === 'ai'
           ? 'עיבוד חכם של נתוני הילד עשוי להימשך עד 2–3 דקות. '
          : ''}
        {hint || 'אפשר לרענן או לסגור את החלון — היצירה ממשיכה בשרת והתוצאה תופיע בפרופיל המטופל.'}
      </p>
    </div>
  );
};

export default GenerationProgress;
