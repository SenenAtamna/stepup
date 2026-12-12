import React from "react";
import { BrandMark, STEPUP_BRAND_COLORS, StepUpWordmark } from "@/components/BrandMark";

type PageLoaderProps = {
  variant?: "fullscreen" | "contained";
};

const LOADER_CYCLE_MS = 1750;

function LoadingProgressRing() {
  const uid = React.useId().replace(/:/g, "");
  const gradientId = `stepup-loader-ring-gradient-${uid}`;
  const glowId = `stepup-loader-ring-glow-${uid}`;

  return (
    <svg
      className="stepup-loader-progress-ring absolute inset-0 h-full w-full"
      viewBox="0 0 112 112"
      aria-hidden="true"
      data-testid="stepup-loader-progress-ring"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="112" y2="112" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={STEPUP_BRAND_COLORS.pulseBlue} />
          <stop offset="1" stopColor="#A8DCFF" />
        </linearGradient>
        <filter id={glowId} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <circle
        cx="56"
        cy="56"
        r="49"
        fill="none"
        stroke="rgba(96, 163, 244, 0.16)"
        strokeWidth="1.5"
        data-ring-track="true"
      />
      <circle
        className="stepup-loader-progress-arc"
        cx="56"
        cy="56"
        r="49"
        fill="none"
        stroke={`url(#${gradientId})`}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray="1000"
        strokeDashoffset="880"
        pathLength="1000"
        transform="rotate(-90 56 56)"
        filter={`url(#${glowId})`}
        data-ring-arc="true"
      />
    </svg>
  );
}

function LivingPulseLogo({ variant }: { variant: "fullscreen" | "contained" }) {
  const dark = variant === "fullscreen";

  return (
    <div className="stepup-loader-brand flex flex-col items-center" aria-hidden="true">
      <div className="stepup-loader-mark-wrap relative flex items-center justify-center">
        <LoadingProgressRing />
        <div className={dark ? "stepup-loader-medallion stepup-loader-medallion--dark" : "stepup-loader-medallion stepup-loader-medallion--contained"}>
          <BrandMark animated className="stepup-loader-mark relative z-10 h-[76px] w-[76px]" />
        </div>
      </div>
      <StepUpWordmark
        className={`stepup-loader-wordmark mt-6 text-2xl font-extrabold sm:text-[1.7rem] ${dark ? "" : "mt-6"}`}
        tone={dark ? "dark" : "light"}
      />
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
        <LivingPulseLogo variant="contained" />
        <p className="stepup-loader-status mt-2.5 text-sm">מכינים את המסך הבא...</p>
      </div>
    );
  }

  return (
    <div
      className="stepup-loader stepup-loader--fullscreen fixed inset-0 z-[100] flex min-h-[100dvh] items-center justify-center overflow-hidden px-6"
      dir="rtl"
      role="status"
      aria-live="polite"
      aria-label="טוען את StepUp"
      style={style}
    >
      <div className="relative z-10 flex flex-col items-center text-center">
        <LivingPulseLogo variant="fullscreen" />
        <p className="stepup-loader-status mt-2.5 text-sm font-medium sm:text-base">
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
