import React from "react";
import { occurrenceDateKey } from "@/lib/calendar-occurrences";

const HOURS = Array.from({ length: 10 }, (_, index) => index + 8);

export function CalendarTimeGridSkeleton({ dates }: { dates: Date[] }) {
  return (
    <section
      dir="rtl"
      aria-label="טוען את מערכת השעות"
      role="status"
      data-testid="calendar-time-grid-skeleton"
      className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
    >
      <div
        className="grid border-b border-slate-200 bg-slate-50"
        style={{ gridTemplateColumns: `4.5rem repeat(${dates.length}, minmax(0, 1fr))` }}
      >
        <div className="h-12" aria-hidden="true" />
        {dates.map((date) => (
          <div
            key={occurrenceDateKey(date)}
            className="flex h-12 items-center justify-center border-r border-slate-100"
            aria-hidden="true"
          >
            <span className="h-3 w-12 animate-pulse rounded bg-slate-200" />
          </div>
        ))}
      </div>
      {HOURS.map((hour) => (
        <div
          key={hour}
          className="grid min-h-[64px] border-b border-slate-100 last:border-b-0"
          style={{ gridTemplateColumns: `4.5rem repeat(${dates.length}, minmax(0, 1fr))` }}
          data-testid="calendar-skeleton-hour-row"
        >
          <span className="pt-2 text-center text-[11px] font-medium tabular-nums text-slate-400">
            {`${String(hour).padStart(2, "0")}:00`}
          </span>
          {dates.map((date, index) => (
            <div
              key={`${occurrenceDateKey(date)}-${hour}`}
              className="relative border-r border-slate-100 px-1.5 py-2"
              aria-hidden="true"
            >
              {(hour + index) % 3 === 0 && (
                <span className="block h-8 w-full animate-pulse rounded-lg border border-sky-100 bg-sky-50/80" />
              )}
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}
