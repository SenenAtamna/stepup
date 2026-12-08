import React from "react";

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
        <svg
          className="stepup-loader-mark relative z-10 h-20 w-20 overflow-hidden rounded-[1.35rem] shadow-lg shadow-blue-950/15 sm:h-24 sm:w-24"
          viewBox="0 0 512 512"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <rect width="512" height="512" fill="#0F172A" />
          <path
            d="M65 244C56 224 53 201 57 178C66 113 116 63 177 63C213 63 240 84 256 124C272 84 300 63 336 63C400 63 449 113 455 178C457 195 454 213 449 230"
            stroke="#F8FAFC"
            strokeWidth="20"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M84 284C121 345 183 402 256 441C326 402 390 345 425 270"
            stroke="#F8FAFC"
            strokeWidth="20"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            className="stepup-loader-pulse-track"
            d="M74 257H169L193 169L242 339L272 258H438"
            stroke="#60A5FA"
            strokeWidth="24"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength="1000"
          />
          <path
            className="stepup-loader-pulse-line"
            d="M74 257H169L193 169L242 339L272 258H438"
            stroke="#60A5FA"
            strokeWidth="24"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength="1000"
          />
        </svg>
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
