export function publicAppOrigin(): string {
  const raw = (process.env.APP_PUBLIC_URL || process.env.APP_URL || "").trim();
  const developmentFallback = process.env.REPLIT_DEV_DOMAIN
    ? `https://${process.env.REPLIT_DEV_DOMAIN}`
    : "";
  const isDevelopment = process.env.NODE_ENV === "development";

  // Preview workflows share some environment variables with production. The
  // preview domain must win in development, otherwise emailed auth links send
  // the tester to the live app instead of the current preview.
  if (isDevelopment && developmentFallback) {
    return developmentFallback.replace(/\/$/, "");
  }

  let base = "";
  if (raw) {
    try {
      const url = new URL(raw.includes("://") ? raw : `https://${raw}`);
      const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
      // Never bake localhost into a live invite — therapists then land on 127.0.0.1.
      if (!local || isDevelopment) {
        const pathname = url.pathname.replace(/\/+$/, "");
        base = `${url.protocol}//${url.host}${pathname === "/" ? "" : pathname}`;
      }
    } catch {
      base = isDevelopment ? developmentFallback : "";
    }
  }
  if (!base) {
    throw new Error("APP_PUBLIC_URL is required outside development");
  }
  return base.replace(/\/$/, "");
}

/**
 * Email links must point at the real StepUp site, not at the Replit preview
 * that happened to be running when a therapist generated the document.
 */
export function documentDeliveryAppOrigin(): string {
  const configured = (process.env.APP_PUBLIC_URL || process.env.APP_URL || "").trim();
  if (!configured) return publicAppOrigin();

  try {
    const url = new URL(configured.includes("://") ? configured : `https://${configured}`);
    const pathname = url.pathname.replace(/\/+$/, "");
    return `${url.protocol}//${url.host}${pathname === "/" ? "" : pathname}`;
  } catch {
    return publicAppOrigin();
  }
}
