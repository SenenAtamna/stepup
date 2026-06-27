import React from "react";
import { Sparkles } from "lucide-react";

export default function PageLoader() {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-50/80 backdrop-blur-md transition-all duration-300" dir="rtl">
      <div className="relative flex flex-col items-center p-8 max-w-sm rounded-3xl bg-white/40 border border-white/50 shadow-2xl backdrop-blur-xl">
        {/* Animated Background Glow */}
        <div className="absolute -inset-1 rounded-3xl bg-gradient-to-r from-primary/30 to-purple-600/30 blur-2xl opacity-75 animate-pulse -z-10" />

        {/* Glow spinner container */}
        <div className="relative flex items-center justify-center w-24 h-24 mb-6">
          {/* External Spinning Ring */}
          <div className="absolute inset-0 rounded-full border-4 border-slate-100 border-t-primary border-b-primary/40 animate-spin" />
          
          {/* Inner Pulsing Circle */}
          <div className="flex items-center justify-center w-16 h-16 rounded-full bg-gradient-to-br from-primary/10 to-purple-600/10 shadow-inner">
            <Sparkles className="w-8 h-8 text-primary animate-pulse" />
          </div>
        </div>

        {/* Text Area */}
        <div className="text-center space-y-2">
          <h3 className="text-lg md:text-xl font-bold bg-gradient-to-r from-slate-900 to-slate-800 bg-clip-text text-transparent">
            מכין את מרחב הטיפול שלך...
          </h3>
          <p className="text-sm text-slate-500 font-medium animate-pulse">
            טוען את StepUp, אנא המתן רגע
          </p>
        </div>
      </div>
    </div>
  );
}
