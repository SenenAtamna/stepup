import React from "react";

type BrandMarkProps = {
  className?: string;
};

export const STEPUP_LOGO_SRC = `${import.meta.env.BASE_URL}favicon-512.png?v=stepup-heart-v5`;

/**
 * The single StepUp brand mark used across application screens.
 * Keep this asset aligned with the browser and PWA icon set.
 */
export function BrandMark({ className = "h-8 w-8" }: BrandMarkProps) {
  return (
    <img
      src={STEPUP_LOGO_SRC}
      alt=""
      aria-hidden="true"
      className={className}
    />
  );
}
