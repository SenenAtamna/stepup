import colors from "@/constants/colors";

/**
 * Returns the dark navy design tokens for StepUp.
 * The app always uses the dark palette to match StepUp's brand identity.
 */
export function useColors() {
  const palette = "dark" in colors
    ? (colors as Record<string, typeof colors.light>).dark
    : colors.light;
  return { ...palette, radius: colors.radius };
}
