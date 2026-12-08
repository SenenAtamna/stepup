import React from "react";

type BrandMarkProps = {
  className?: string;
};

/**
 * The single StepUp brand mark used across navigation and loading states.
 * The SVG is also the source used by the app favicon and social preview.
 */
export function BrandMark({ className = "h-8 w-8" }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 512 512"
      fill="none"
      aria-hidden="true"
      className={className}
      focusable="false"
    >
      <rect
        width="512"
        height="512"
        rx="122"
        ry="122"
        fill="#0F172A"
      />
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
        d="M74 257H169L193 169L242 339L272 258H438"
        stroke="#60A5FA"
        strokeWidth="24"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
