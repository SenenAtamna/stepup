import { useState } from "react";
import VideoTemplate from "@/components/video/VideoTemplate";

export default function App() {
  const [animationStopped, setAnimationStopped] = useState(false);

  return (
    <main className="relative min-h-screen bg-[#0F172A]">
      {!animationStopped && <VideoTemplate />}
      <button
        type="button"
        className="fixed left-4 top-4 z-[100] rounded-full border border-white/30 bg-slate-950/80 px-4 py-2 text-sm font-bold text-white shadow-lg backdrop-blur transition hover:bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
        aria-pressed={animationStopped}
        aria-label={animationStopped ? "הפעלת האנימציה" : "עצירת האנימציה"}
        onClick={() => setAnimationStopped((stopped) => !stopped)}
      >
        {animationStopped ? "הפעלת האנימציה" : "עצירת האנימציה"}
      </button>
      {animationStopped && (
        <div
          className="flex min-h-screen items-center justify-center px-6 text-center text-white"
          role="status"
        >
          <p className="text-lg font-semibold">האנימציה נעצרה</p>
        </div>
      )}
    </main>
  );
}
