/**
 * Authoritative entitlement defaults shared by the API and web dashboard.
 *
 * Keep this package dependency-free so both server and browser code can use
 * the same value without coupling either application to the other.
 */
export const DEFAULT_FREE_CHILD_LIMIT = 3;