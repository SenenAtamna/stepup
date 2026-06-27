import colors from "@/constants/colors";

/**
 * Returns the dark navy design tokens for StepUp.
 * The app always uses the dark palette to match StepUp's brand identity.
 */
export function useColors() {
  return { ...colors.dark, radius: colors.radius };
}
