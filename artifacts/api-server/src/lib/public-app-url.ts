export function publicAppOrigin(): string {
  const raw = (process.env.APP_PUBLIC_URL || process.env.APP_URL || "").trim();
  const developmentFallback = process.env.REPLIT_DEV_DOMAIN
    ? `https://${process.env.REPLIT_DEV_DOMAIN}`
    : "";
  let base = process.env.NODE_ENV === "development" ? developmentFallback : "";
  if (raw) {
    try {
      const url = new URL(raw.includes("://") ? raw : `https://${raw}`);
      const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
      // Never bake localhost into a live invite — therapists then land on 127.0.0.1.
      if (!local || process.env.NODE_ENV === "development") {
        const pathname = url.pathname.replace(/\/+$/, "");
        base = `${url.protocol}//${url.host}${pathname === "/" ? "" : pathname}`;
      }
    } catch {
      base = process.env.NODE_ENV === "development" ? developmentFallback : "";
    }
  }
  if (!base) {
    throw new Error("APP_PUBLIC_URL is required outside development");
  }
  return base.replace(/\/$/, "");
}
