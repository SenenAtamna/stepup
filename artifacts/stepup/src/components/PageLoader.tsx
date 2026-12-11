import React from "react";
import { BrandMark } from "@/components/BrandMark";

type PageLoaderProps = {
  variant?: "fullscreen" | "contained";
};

const LOADER_CYCLE_MS = 2600;

function LivingPulseLogo() {
  return (
    <div className="stepup-loader-brand flex flex-col items-center" aria-hidden="true">
      <div className="stepup-loader-mark-wrap relative flex items-center justify-center">
        <span className="stepup-loader-aura stepup-loader-aura--outer" />
        <span className="stepup-loader-aura stepup-loader-aura--inner" />
        <BrandMark
          animated
          className="stepup-loader-mark relative z-10 h-20 w-20 rounded-[1.35rem] shadow-lg shadow-blue-950/15 sm:h-24 sm:w-24"
        />
      </div>
      <span className="stepup-loader-wordmark mt-3 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[1.7rem]">
        StepUp
      </span>
    </div>
  );
}

export default function PageLoader({ variant = "fullscreen" }: PageLoaderProps) {
  const [phase] = React.useState(() =>
    Math.floor((typeof performance === "undefined" ? 0 : performance.now()) % LOADER_CYCLE_MS),
  );
  const style = {
    "--stepup-loader-phase": `-${phase}ms`,
  } as React.CSSProperties;

  if (variant === "contained") {
    return (
      <div
        className="stepup-loader stepup-loader--contained flex flex-col items-center justify-center py-12 md:py-16"
        dir="rtl"
        role="status"
        aria-live="polite"
        aria-label="טוען את StepUp"
        style={style}
      >
        <LivingPulseLogo />
        <p className="mt-3 text-sm text-slate-500">מכינים את המסך הבא...</p>
      </div>
    );
  }

  return (
    <div
      className="stepup-loader stepup-loader--fullscreen fixed inset-0 z-[100] flex min-h-[100dvh] items-center justify-center overflow-hidden bg-white px-6"
      dir="rtl"
      role="status"
      aria-live="polite"
      aria-label="טוען את StepUp"
      style={style}
    >
      <div className="relative z-10 flex flex-col items-center text-center">
        <LivingPulseLogo />
        <p className="mt-5 text-sm font-medium text-slate-500 sm:text-base">
          מכינים את מרחב הטיפול שלך...
        </p>
      </div>
    </div>
  );
}

/** In-layout loader keeps the sidebar mounted during a route change. */
export function ContentLoader() {
  return <PageLoader variant="contained" />;
}
