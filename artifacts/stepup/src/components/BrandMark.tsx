import React from "react";

type BrandMarkProps = {
  className?: string;
  animated?: boolean;
};

export const STEPUP_LOGO_SRC = `${import.meta.env.BASE_URL}favicon-512.png?v=stepup-heart-v5`;

/**
 * The vector StepUp heart mark shared by navigation and loading states.
 * Keep STEPUP_LOGO_SRC for document exports that need an image URL.
 */
export function BrandMark({ className = "h-8 w-8", animated = false }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 512 512"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-hidden="true"
      className={className}
      data-brand-mark="stepup-heart"
      data-animated={animated ? "true" : undefined}
    >
      <rect width="512" height="512" rx="40" fill="#101729" />
      <path
        d="M65 244C57 224 54 202 57 179C64 113 114 63 177 63C213 63 241 84 256 124C271 84 299 63 336 63C399 63 449 113 455 178C457 198 454 222 448 244"
        stroke="#F9FAFC"
        strokeWidth="22"
        strokeLinecap="butt"
        strokeLinejoin="round"
      />
      <path
        d="M84 282C121 345 184 403 256 441"
        stroke="#F9FAFC"
        strokeWidth="22"
        strokeLinecap="butt"
        strokeLinejoin="round"
      />
      <path
        d="M425 270C390 343 326 402 256 441"
        stroke="#60A3F4"
        strokeWidth="22"
        strokeLinecap="butt"
        strokeLinejoin="round"
      />
      <path
        className={animated ? "stepup-loader-pulse-track" : undefined}
        d="M64 256H169L193 169L242 339L272 256H440"
        pathLength="1000"
        stroke="#60A3F4"
        strokeWidth="24"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {animated && (
        <path
          className="stepup-loader-pulse-line"
          d="M64 256H169L193 169L242 339L272 256H440"
          pathLength="1000"
          stroke="#60A3F4"
          strokeWidth="24"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
