/** Live app host for invite / login links. Swap this when the custom domain is ready. */
export const DEFAULT_PUBLIC_APP_URL =
  "https://096aa04f-67db-42ef-8314-3f36b5505adf-00-1fbdhuazpivjn.pike.replit.dev";

export function publicAppOrigin(): string {
  const raw = (process.env.APP_PUBLIC_URL || process.env.APP_URL || "").trim();
  let base = DEFAULT_PUBLIC_APP_URL;
  if (raw) {
    try {
      const url = new URL(raw.includes("://") ? raw : `https://${raw}`);
      const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
      // Never bake localhost into a live invite — therapists then land on 127.0.0.1.
      if (!local || process.env.NODE_ENV === "development") {
        base = `${url.protocol}//${url.host}`;
      }
    } catch {
      base = DEFAULT_PUBLIC_APP_URL;
    }
  }
  return base.replace(/\/$/, "");
}
