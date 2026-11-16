/**
 * Default active-child limit for free accounts.
 */
export const DEFAULT_FREE_CHILD_LIMIT = 3;

/**
 * Shared copy used by the API and dashboard when a free account reaches its
 * active-child limit.
 */
export function getFreeChildLimitMessage(limit = DEFAULT_FREE_CHILD_LIMIT): string {
  return `החשבון החינמי מוגבל לעד ${limit} מטופלים פעילים. לשימוש ביותר מטופלים, פנו למנהל המערכת.`;
}
