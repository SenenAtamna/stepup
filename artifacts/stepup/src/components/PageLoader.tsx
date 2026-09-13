import React from "react";
import { HeartPulse, Sparkles } from "lucide-react";

/** In-layout loader: keeps the sidebar mounted during a route change. */
export function ContentLoader() {
  return (
    <div className="flex flex-col items-center justify-center py-16 md:py-24" dir="rtl">
      <div className="relative flex items-center justify-center w-16 h-16 mb-4">
        <div className="absolute inset-0 rounded-full border-4 border-slate-100 border-t-primary animate-spin" />
        <Sparkles className="w-6 h-6 text-primary animate-pulse" />
      </div>
      <p className="text-sm text-slate-500">טוען את המסך...</p>
    </div>
  );
}

export default function PageLoader() {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-white/95 px-6 backdrop-blur-sm transition-all duration-300"
      dir="rtl"
      role="status"
      aria-live="polite"
      aria-label="טוען את StepUp"
    >
      <div className="flex w-full max-w-sm flex-col items-center rounded-3xl border border-slate-100 bg-white p-8 text-center shadow-xl shadow-slate-200/60">
        <div className="relative mb-5 flex h-16 w-16 items-center justify-center">
          <div className="absolute inset-0 animate-spin rounded-full border-4 border-slate-100 border-t-primary" />
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary">
            <HeartPulse className="h-6 w-6 text-white" />
          </div>
        </div>
        <h3 className="text-lg font-bold text-slate-900">טוען את StepUp</h3>
        <p className="mt-1 text-sm text-slate-500">מכין את מרחב הטיפול שלך...</p>
        <div className="mt-5 h-1.5 w-48 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full w-1/2 animate-pulse rounded-full bg-primary" />
        </div>
      </div>
    </div>
  );
}
