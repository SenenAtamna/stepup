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
    <img
      src="/favicon.png?v=stepup-heart-v2"
      alt=""
      aria-hidden="true"
      className={className}
      draggable={false}
    />
  );
}
