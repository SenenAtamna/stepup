/**
 * React Router basename derived from Vite's BASE_URL so a saved child URL
 * (and a refresh on that URL) resolve inside the SPA even when the app is
 * hosted under a subpath.
 */
export function getRouterBasename(): string | undefined {
  const base = import.meta.env.BASE_URL || "/";
  if (base === "/") return undefined;
  return base.replace(/\/$/, "") || undefined;
}
