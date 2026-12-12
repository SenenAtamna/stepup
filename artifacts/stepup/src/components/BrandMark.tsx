import React, { useId } from "react";

type BrandMarkProps = {
  className?: string;
  animated?: boolean;
};

export const STEPUP_LOGO_SRC = `${import.meta.env.BASE_URL}favicon-512.png?v=stepup-heart-v5`;

// Pixel-sampled from artifacts/stepup/public/favicon-512.png (512x512).
export const STEPUP_BRAND_COLORS = {
  backgroundNavy: "#101729",
  heartWhite: "#F9FAFC",
  pulseBlue: "#60A3F4",
  pulseHeadLight: "#F0F8FF",
  wordmarkBlue: "#2563EB",
} as const;

// Symmetric heart centerline in 0..100 viewBox, fitted to the sampled contour of favicon-512.png.
const HEART_PATH =
  "M 50 22.7 C 46.2 16.5 40.5 14 34.2 14 C 21.8 14 12.4 23 12.4 35.9 C 12.4 51 25.6 66.8 50 83.7 C 74.4 66.8 87.6 51 87.6 35.9 C 87.6 23 78.2 14 65.8 14 C 59.5 14 53.8 16.5 50 22.7 Z";

// Left-to-right ECG path (x: 10 -> 90) so stroke-dashoffset animation always sweeps LTR even in RTL UI.
const ECG_PATH = "M 10 49.9 H 31.8 L 37.8 37.1 L 48.3 62.7 L 55.4 49.9 H 90";

/**
 * The vector StepUp heart mark shared by navigation and loading states.
 * Keep STEPUP_LOGO_SRC for document exports that need an image URL.
 */
export function BrandMark({ className = "h-8 w-8", animated = false }: BrandMarkProps) {
  const uid = useId().replace(/:/g, "");
  const upperWhiteClipId = `stepup-upper-white-${uid}`;
  const lowerLeftWhiteClipId = `stepup-lower-left-white-${uid}`;
  const lowerRightBlueClipId = `stepup-lower-right-blue-${uid}`;
  const heartOuterMaskId = `stepup-heart-outer-mask-${uid}`;
  const pulseHeadGradientId = `stepup-pulse-head-${uid}`;

  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-hidden="true"
      className={className}
      data-brand-mark="stepup-heart"
      data-animated={animated ? "true" : undefined}
    >
      <defs>
        <linearGradient id={pulseHeadGradientId} x1="10" y1="50" x2="90" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#B8E1FF" />
          <stop offset="0.5" stopColor="#F0F8FF" />
          <stop offset="1" stopColor="#B8E1FF" />
        </linearGradient>
        {/* Upper white arc: meets blue bar seamlessly on left (y=47.66), leaves a 5-unit gap on right. */}
        <clipPath id={upperWhiteClipId}>
          <path d="M 0 0 H 50 V 47.66 H 0 Z M 50 0 H 100 V 42.6 H 50 Z" />
        </clipPath>
        {/* Lower-left white wall: starts after a 5-unit dark gap (y=57.2), split sharply at x=50. */}
        <clipPath id={lowerLeftWhiteClipId}>
          <rect x="0" y="57.2" width="50" height="42.8" />
        </clipPath>
        {/* Lower-right blue wall: starts flush with top of blue bar (y=47.66), sharp vertical split at x=50. */}
        <clipPath id={lowerRightBlueClipId}>
          <rect x="50" y="47.66" width="50" height="52.34" />
        </clipPath>
        {/* Outer silhouette mask keeps ECG ends sliced flush with the heart contour without protruding caps. */}
        <mask id={heartOuterMaskId} maskUnits="userSpaceOnUse">
          <path
            d={HEART_PATH}
            fill="#FFFFFF"
            stroke="#FFFFFF"
            strokeWidth="4.3"
            strokeLinejoin="round"
          />
        </mask>
      </defs>

      <rect width="100" height="100" rx="8" fill={STEPUP_BRAND_COLORS.backgroundNavy} />

      <path
        d={HEART_PATH}
        stroke={STEPUP_BRAND_COLORS.heartWhite}
        strokeWidth="4.3"
        strokeLinejoin="round"
        clipPath={`url(#${upperWhiteClipId})`}
        data-heart-segment="upper-white"
      />
      <path
        d={HEART_PATH}
        stroke={STEPUP_BRAND_COLORS.heartWhite}
        strokeWidth="4.3"
        strokeLinejoin="round"
        clipPath={`url(#${lowerLeftWhiteClipId})`}
        data-heart-segment="lower-left-white"
      />
      <path
        d={HEART_PATH}
        stroke={STEPUP_BRAND_COLORS.pulseBlue}
        strokeWidth="4.3"
        strokeLinejoin="round"
        clipPath={`url(#${lowerRightBlueClipId})`}
        data-heart-segment="lower-right-blue"
      />

      <g mask={`url(#${heartOuterMaskId})`}>
        <path
          className={animated ? "stepup-loader-pulse-track" : undefined}
          d={ECG_PATH}
          pathLength="1000"
          stroke={STEPUP_BRAND_COLORS.pulseBlue}
        strokeWidth="4.69"
          strokeLinecap="round"
          strokeLinejoin="round"
          data-heart-segment="ecg-track"
        />
        {animated && (
          <>
            <path
              className="stepup-loader-pulse-line"
              d={ECG_PATH}
              pathLength="1000"
              stroke={STEPUP_BRAND_COLORS.pulseBlue}
              strokeWidth="4.69"
              strokeLinecap="round"
              strokeLinejoin="round"
              data-heart-segment="ecg-wave"
            />
            <path
              className="stepup-loader-pulse-head"
              d={ECG_PATH}
              pathLength="1000"
              stroke={`url(#${pulseHeadGradientId})`}
              strokeWidth="4.69"
              strokeLinecap="round"
              strokeLinejoin="round"
              data-heart-segment="ecg-head"
            />
          </>
        )}
      </g>
    </svg>
  );
}

type StepUpWordmarkProps = {
  className?: string;
  tone?: "light" | "dark";
};

/** Two-tone wordmark for light UI headers and the dark loading screen. */
export function StepUpWordmark({ className = "", tone = "light" }: StepUpWordmarkProps) {
  const stepColor = tone === "dark" ? "text-white" : "text-[#101729]";
  const upColor = tone === "dark" ? "text-[#60A3F4]" : "text-[#2563EB]";

  return (
    <span
      className={`inline-flex items-baseline font-bold tracking-[-0.02em] ${className}`.trim()}
      data-stepup-wordmark="true"
      dir="ltr"
    >
      <span className="sr-only">StepUp</span>
      <span aria-hidden="true" className={stepColor}>Step</span>
      <span aria-hidden="true" className={upColor}>Up</span>
    </span>
  );
}
